// The Trajectory page without a screen (TRJ-001 to TRJ-009, TRJ-016, TRJ-017): one panel with the cells of
// one trajectory, their edges drawn under them, coloured by state, pseudotime or a grouping column. The
// pictures under the panel (distribution, states by group, metrics) read the same session.
import { usedLevels } from "../projection/split";
import { capPanels } from "@cnx/layout";
import type { LayoutSpec } from "@cnx/layout";
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { ProbePanel } from "@cnx/bridge";
import type { PanelSpec } from "@cnx/render";
import { levelColors } from "@cnx/derive";
import type { CategoricalColumn } from "@cnx/derive";
import type { Tokens } from "@cnx/ui";
import { shownNumber } from "../projection/columnreader";
import type { PickerPort } from "../projection/session";
import { extraKey } from "../projection/table";
import type { TableExtra } from "../projection/table";
import { gatherCodes } from "../spatial/data";
import { ScatterSession } from "../scatter/session";
import type { ScatterRenderer } from "../scatter/session";
import { lookupOf, pointIndex, subsetRank } from "../scatter/types";
import type { Decoration, Paint, Panel, PointSet } from "../scatter/types";
import { defaultTrajectory, EDGE_COLOR, edgeLines, loadTrajectory, methodChoices } from "./data";
import { loadVariable } from "./variables";
import type { Variable } from "./variables";
import type { MethodChoice, TrajectoryData } from "./data";

export const STATE_COLOR = "@state";
export const PSEUDOTIME_COLOR = "@pseudotime";
export const RAMP = "viridis";
const PANEL = "main";

/** The states of a trajectory as a column over the whole data set, with the cells of the trajectory as a mask. */
export interface StateColumn {
  column: CategoricalColumn;
  levels: string[];
  colors: string[];
  mask: Uint8Array;
}

export class TrajectorySession extends ScatterSession {
  readonly choices: readonly MethodChoice[];
  readonly method = signal<string | null>(null);
  readonly name = signal<string | null>(null);
  /** What the points are coloured by: `@state`, `@pseudotime` or a grouping column. */
  readonly color = signal<string>(STATE_COLOR);
  /** The trajectory on show, once it is read. */
  readonly current = signal<TrajectoryData | null>(null);
  /** There is nothing to show (TRJ-003). */
  readonly empty: boolean;
  private readonly cache = new Map<string, Promise<TrajectoryData>>();
  private readonly gathered = new Map<string, Uint8Array | Uint16Array>();
  private stateColors: string[] = [];
  private set: PointSet | null = null;
  private edgeLines: { xy: Float32Array; segments: Uint32Array } | null = null;
  private states: StateColumn | null = null;
  private tableExtended = false;

  constructor(dataset: Dataset, manifest: Manifest, renderer: ScatterRenderer, picker: PickerPort | null, tokens: Tokens) {
    super(dataset, manifest, renderer, picker, tokens, "trajectory");
    this.choices = methodChoices(manifest);
    this.empty = this.choices.length === 0;
  }

  /** Opens on the first method and trajectory, coloured by the data set's default group, else by state (TRJ-002, TRJ-005). */
  async open(): Promise<void> {
    const first = defaultTrajectory(this.choices);
    if (first === null) {
      this.status.value = "ready";
      return;
    }
    const wanted = this.manifest.defaults?.color_by;
    const group = typeof wanted === "string" && this.groups.includes(wanted) ? wanted : null;
    this.color.value = group ?? STATE_COLOR;
    await this.choose(first.method, first.name);
  }

  /** Shows a trajectory (TRJ-002): the method, then the name; a name that the method does not have gives its first. */
  async choose(method: string, name: string | null): Promise<void> {
    const choice = this.choices.find((c) => c.method === method);
    if (choice === undefined) return;
    const one = choice.trajectories.find((t) => t.name === name) ?? choice.trajectories[0];
    if (one === undefined) return;
    this.method.value = method;
    this.name.value = one.name;
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      let p = this.cache.get(one.id);
      if (p === undefined) {
        p = loadTrajectory(this.dataset, this.manifest, one.id);
        this.cache.set(one.id, p);
        p.catch(() => this.cache.delete(one.id));
      }
      const [data] = await Promise.all([p, this.colorColumnLoaded()]);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.show(data);
      this.status.value = "ready";
      this.error.value = null;
      this.push();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  /** The colour column, if it is a grouping column, read. */
  private async colorColumnLoaded(): Promise<void> {
    const c = this.color.value;
    if (!c.startsWith("@")) await this.loadedGroup(c);
  }

  readonly columns = signal<number | "auto">("auto");
  readonly syncZoom = signal(true);

  protected override layoutSpec(count: number): LayoutSpec {
    return { ...super.layoutSpec(count), columns: this.columns.value };
  }

  protected override targets(id: string): string[] {
    return this.syncZoom.value ? this.panels.value.map((panel) => panel.id) : [id];
  }

  readonly splitColumn = signal<string | null>(null);
  private readonly exclusions = new Map<string, Uint8Array>();
  protected override readonly pooledCounts = true;
  private splitRequest = 0;
  private allSplits = false;

  async splitBy(column: string | null, all: boolean): Promise<void> {
    const ticket = ++this.splitRequest;
    try {
      if (column !== null) await this.loadedGroup(column);
      if (ticket !== this.splitRequest || this.disposed) return;
      this.splitColumn.value = column;
      this.allSplits = all;
      const data = this.current.value;
      if (data && this.set) this.panelsFor(data, this.set);
    } catch (e) {
      if (ticket === this.splitRequest && !this.disposed) this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  private show(data: TrajectoryData): void {
    this.current.value = data;
    this.gathered.clear();
    this.states = null;
    this.stateColors = levelColors(data.state.levels.length, null, undefined);
    const key = `${this.dataset.fingerprint}:traj:${data.id}`;
    const old = this.set;
    const set: PointSet =
      old !== null && old.key === key
        ? old
        : (() => {
            const inverse = lookupOf(data.rows, this.n);
            return {
              key,
              n: data.n,
              rows: data.rows,
              ...(inverse === undefined ? {} : { inverse }),
              xy: data.xy,
              bounds: data.bounds,
              yDown: false,
              rank: subsetRank(this.rank, data.rows, data.n),
            };
          })();
    this.set = set;
    this.edgeLines = edgeLines(data);
    if (!this.tableExtended) {
      this.tableExtended = true;
      this.table.addExtras();
    }
    this.panelsFor(data, set);
  }

  private panelsFor(data: TrajectoryData, set: PointSet): void {
    const column = this.splitColumn.value;
    const group = column === null ? undefined : this.groupData.get(column);
    this.exclusions.clear();
    this.notice.value = null;
    const panels: Panel[] = [];
    if (!group) panels.push({ id: PANEL, set, label: null });
    else {
      const codes = gatherCodes(group.column.codes, data.rows);
      const used = usedLevels(codes, group.levels.length);
      const cap = capPanels(used.length, !(this.renderer.device?.software ?? false), this.allSplits);
      this.notice.value = cap.notice;
      for (const level of used.slice(0, cap.shown)) {
        const id = PANEL + ":" + level;
        const skip = Uint8Array.from(codes, (c) => Number(c !== level));
        this.exclusions.set(id, skip);
        panels.push({ id, label: group.levels[level] as string, set: { ...set, key: JSON.stringify([set.key, column, level]) } });
      }
    }
    this.setPanels(panels, this.colorBy(), () => ({ kind: "trajectory", id: data.id }));
    this.push();
  }

  private colorBy(): { kind: "meta"; column: string } {
    return { kind: "meta", column: this.color.value };
  }

  /** Colours the points by state, pseudotime or a grouping column (TRJ-005). */
  async setColor(what: string): Promise<void> {
    this.color.value = what;
    const ticket = ++this.latest;
    try {
      await this.colorColumnLoaded();
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.state.value = { ...this.state.value, panels: this.state.value.panels.map((p) => ({ ...p, colorBy: this.colorBy() })) };
      this.push();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  /** The values the colour choice offers, with the names it is shown under. */
  colorChoices(): Array<{ value: string; label: string }> {
    return [{ value: STATE_COLOR, label: "State" }, { value: PSEUDOTIME_COLOR, label: "Pseudotime" }, ...this.groups.map((g) => ({ value: g, label: g }))];
  }

  protected override colorColumn(): string | null {
    const c = this.color.value;
    return c.startsWith("@") ? null : c;
  }

  protected override paletteChanged(): void {
    this.gathered.clear();
  }

  override paintOf(panel: Panel): Paint {
    const paint = this.basePaint(panel);
    const skip = this.exclusions.get(panel.id);
    return skip ? { ...paint, skip } : paint;
  }

  private basePaint(panel: Panel): Paint {
    const data = this.current.value;
    const c = this.color.value;
    if (data === null) return { cat: null };
    if (c === PSEUDOTIME_COLOR) {
      return { cat: null, coloring: { kind: "num", values: data.pseudotime, ramp: RAMP, min: data.ptMin, max: data.ptMax } };
    }
    if (c === STATE_COLOR) {
      return {
        cat: { key: STATE_COLOR, title: "State", codes: data.state.codes as Uint8Array | Uint16Array, levels: data.state.levels, colors: this.stateColors },
      };
    }
    const g = this.groupData.get(c);
    if (g === undefined) return { cat: null };
    const key = `${data.id}|${c}`;
    let codes = this.gathered.get(key);
    if (codes === undefined) {
      codes = gatherCodes(g.column.codes, panel.set.rows as Uint32Array);
      this.gathered.set(key, codes);
    }
    return { cat: { key: c, title: c, codes, levels: g.levels, colors: g.colors } };
  }

  protected override decorate(_panel: Panel, _spec: PanelSpec, _scale: number): Decoration | undefined {
    const e = this.edgeLines;
    if (e === null) return undefined;
    return { overlay: { lines: { xy: e.xy, segments: e.segments, color: EDGE_COLOR, opacity: 1 } } };
  }

  override probeOf(_panel: Panel): Partial<ProbePanel> {
    const data = this.current.value;
    const c = this.color.value;
    return {
      space: `traj:${data?.method ?? ""}/${data?.name ?? ""}`,
      ...(c === PSEUDOTIME_COLOR && data !== null ? { color: { ramp: RAMP, range: [data.ptMin, data.ptMax] as [number, number] } } : {}),
      lines: { segments: this.edgeLines === null ? 0 : this.edgeLines.segments.length / 2 },
    };
  }

  override colorByOf(): ProbePanel["colorBy"] {
    const c = this.color.value;
    if (c === PSEUDOTIME_COLOR) return { kind: "number", column: "pseudotime" };
    if (c === STATE_COLOR) return { kind: "category", column: "state" };
    return { kind: "category", column: c };
  }

  // ---- the card and the table: the position, state and pseudotime of a cell (TRJ-006, TRJ-009) ----

  protected override async cardSummary(row: number): Promise<Array<[string, string]>> {
    const column = this.colorColumn();
    const own: Array<[string, string]> = column === null ? [] : [[column, await this.reader.value(column, row)]];
    return [...own, ...this.cardExtra(row)];
  }

  protected override cardExtra(row: number): Array<[string, string]> {
    const data = this.current.value;
    const i = this.set === null ? -1 : pointIndex(this.set, row);
    if (data === null || i < 0) return [];
    return [
      ["State", data.state.levels[data.state.codes[i] as number] ?? ""],
      ["Pseudotime", (data.pseudotime[i] as number).toFixed(2)],
    ];
  }

  protected override axisNames(): readonly string[] {
    return ["DR_1", "DR_2"];
  }

  protected override tableExtras(): readonly TableExtra[] {
    const data = this.current.value;
    const set = this.set;
    if (data === null || set === null) return [];
    const at = (row: number): number => pointIndex(set, row);
    const text = (f: (i: number) => string) => (row: number) => {
      const i = at(row);
      return i < 0 ? "" : f(i);
    };
    return [
      { key: extraKey("DR_1"), label: "DR_1", text: text((i) => shownNumber(data.xy[i * 2] as number)) },
      { key: extraKey("DR_2"), label: "DR_2", text: text((i) => shownNumber(data.xy[i * 2 + 1] as number)) },
      { key: extraKey("pseudotime"), label: "pseudotime", text: text((i) => shownNumber(data.pseudotime[i] as number)) },
      { key: extraKey("state"), label: "state", text: text((i) => data.state.levels[data.state.codes[i] as number] ?? "") },
    ];
  }

  protected override tableStem(): string {
    return "trajectory_details_of_selected_cells";
  }

  // ---- what the boxes under the picture need ----

  /** The states of the trajectory on show: the level names, their colours and the state of every point. */
  stateInfo(): { codes: TrajectoryData["state"]["codes"]; levels: readonly string[]; colors: readonly string[] } | null {
    const data = this.current.value;
    return data === null ? null : { codes: data.state.codes, levels: data.state.levels, colors: this.stateColors };
  }

  /** The variable `name` for the cells of the trajectory on show. */
  async variable(name: string, palette: Readonly<Record<string, readonly string[]>>): Promise<Variable | null> {
    const data = this.current.value;
    return data === null ? null : loadVariable(this.reader, data, this.stateColors, palette, name);
  }

  /** The names of the cells of the trajectory on show. */
  async cellNames(): Promise<string[]> {
    const data = this.current.value;
    if (data === null) return [];
    const all = await this.dataset.cellNames();
    return Array.from(data.rows, (r) => all[r] ?? "");
  }

  /** The columns that hold the number of transcripts and of expressed genes, where the data set says which they are. */
  metricColumns(): { nUMI: string | null; nGene: string | null } {
    const m = this.manifest.defaults?.metrics;
    return { nUMI: typeof m?.nUMI === "string" ? m.nUMI : null, nGene: typeof m?.nGene === "string" ? m.nGene : null };
  }

  /** What the author preset for the boxes (TRJ-019). */
  display(): { densityOpacity: number; trendLine: boolean; trendWidth: number } {
    const d = this.manifest.defaults?.display;
    return {
      densityOpacity: d?.trajectory_density_opacity ?? 0.6,
      trendLine: d?.trajectory_show_trend_line ?? true,
      trendWidth: d?.trajectory_trend_line_width ?? 2,
    };
  }

  /** The cells of the trajectory as a mask over the data set, and its states as a column over the data set (TRJ-013). */
  stateColumn(): StateColumn | null {
    const data = this.current.value;
    if (data === null) return null;
    if (this.states !== null) return this.states;
    const levels = [...data.state.levels, "(not on the trajectory)"];
    const na = levels.length - 1;
    const codes = new Uint16Array(this.n).fill(na);
    const mask = new Uint8Array(this.n);
    for (let i = 0; i < data.n; i++) {
      const r = data.rows[i] as number;
      codes[r] = data.state.codes[i] as number;
      mask[r] = 1;
    }
    this.states = { column: { kind: "categorical", codes, nLevels: levels.length }, levels, colors: [...this.stateColors, "#bdbdbd"], mask };
    return this.states;
  }

  /** The variable the distribution box starts on: the author's `variable_to_compare` when the box offers it, else the state. */
  defaultVariable(): string {
    const v = this.manifest.defaults?.variable_to_compare;
    return typeof v === "string" && this.variableChoices().includes(v) ? v : "state";
  }

  /** The names the distribution box offers as its variable (TRJ-011, TRJ-020): when the author names a variable to compare, only grouping columns and the state; else every column but the barcode. */
  variableChoices(): string[] {
    const m = this.manifest;
    const fixed = m.defaults?.variable_to_compare;
    const grouping = this.groups;
    const all = m.meta.map((c) => c.name).filter((n) => n !== "cell_barcode");
    return ["state", ...(typeof fixed === "string" && fixed !== "" ? grouping : all)];
  }

  override controls(): Record<string, unknown> {
    return {
      ...super.controls(),
      splitBy: this.splitColumn.value,
      columns: this.columns.value,
      syncZoom: this.syncZoom.value,
      method: this.method.value,
      name: this.name.value,
      colorBy: this.color.value === STATE_COLOR ? "state" : this.color.value === PSEUDOTIME_COLOR ? "pseudotime" : this.color.value,
      methods: this.choices.map((c) => c.method),
      names: (this.choices.find((c) => c.method === this.method.value)?.trajectories ?? []).map((t) => t.name),
      variableChoices: this.variableChoices(),
      groupLabels: this.groupLabels.value,
      pointBorder: this.border.value,
      keepSquare: this.squarePanels.value,
    };
  }
}
