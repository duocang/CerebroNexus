// The Clonal UMAP without a screen (IMR-007 to IMR-013, CLN-C-01 to CLN-C-07): the cells of a projection, those that
// carry a clone coloured by the size of the clone, the others a grey background. With a grouping column to split
// by, two panels of all cells (coloured by the group, coloured by expansion) come first and one panel of
// expansion for each group after them. The clone sizes are counted here from the clone numbers of the file, so
// changing the clone definition reads one small file and asks R for nothing.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { ProbeColorBy, ProbePanel, ProbeSummary } from "@cnx/bridge";
import { capPanels } from "@cnx/layout";
import { selectedRows } from "@cnx/state";
import type { SpaceRef } from "@cnx/state";
import type { Tokens } from "@cnx/ui";
import { shownNumber } from "../projection/columnreader";
import { loadSpace } from "../projection/data";
import type { Projection, SpaceData } from "../projection/data";
import type { PickerPort } from "../projection/session";
import { extraKey } from "../projection/table";
import type { TableExtra } from "../projection/table";
import { ScatterSession } from "../scatter/session";
import type { ScatterRenderer } from "../scatter/session";
import { pointIndex } from "../scatter/types";
import type { Paint, Panel, PointSet } from "../scatter/types";
import { COLORS, LEVELS, OTHER_CODE } from "./bins";
import { cellsOf, cloneSizes, DEFAULT_DEFINITION, loadReceptor, receptorsOf } from "./data";
import type { ClonalCells, Definition, LoadedReceptor, Receptor } from "./data";

export const CLONE_KEY = "@clone";
export const CLONE_TITLE = "Clone expansion";
const GROUP_KEY = "@group";
/** The clones the selection readout names, most cells first (CLN-C-07). */
export const READOUT_ROWS = 8;

type Kind = { type: "group" } | { type: "clone"; group: number };

export interface ClonotypeRow {
  rank: number;
  clone: string;
  /** Cells of this clone in the selection. */
  selected: number;
  /** Cells of this clone in all. */
  size: number;
}

export class ClonalSession extends ScatterSession {
  readonly receptors: readonly Receptor[];
  readonly projections: readonly Projection[];
  readonly empty: boolean;
  readonly receptor = signal<string | null>(null);
  readonly projection = signal<string | null>(null);
  /** The grouping column the panels are split by, or `null`. */
  readonly split = signal<string | null>(null);
  readonly definition = signal<Definition>(DEFAULT_DEFINITION);
  /** The cells without a clone are drawn in grey (IMR-007). */
  readonly background = signal(true);
  /** Draw every panel, even where there is no graphics hardware. */
  readonly everyPanel = signal(false);
  readonly readout = signal<ClonotypeRow[]>([]);
  private readonly spaces = new Map<string, Promise<SpaceData>>();
  private readonly receptorFiles = new Map<string, Promise<LoadedReceptor>>();
  private cells: ClonalCells | null = null;
  private sizes: Uint32Array | null = null;
  private readonly paints = new Map<string, Paint>();
  private readonly kinds = new Map<string, Kind>();
  private withReceptor = new Map<string, number>();
  private tableExtended = false;

  constructor(dataset: Dataset, manifest: Manifest, renderer: ScatterRenderer, picker: PickerPort | null, tokens: Tokens) {
    super(dataset, manifest, renderer, picker, tokens, "immune_repertoire");
    this.receptors = receptorsOf(manifest);
    this.projections = manifest.projections.filter((p) => p.dims === 2);
    this.empty = this.receptors.length === 0 || this.projections.length === 0;
  }

  /** Opens on the first receptor (TCR first) and the author's projection, as one panel with the default clone definition (IMR-007). */
  async open(): Promise<void> {
    const first = this.receptors[0];
    const projection = this.projections.find((p) => p.name === this.manifest.defaults?.projection) ?? this.projections[0];
    if (first === undefined || projection === undefined) {
      this.status.value = "ready";
      return;
    }
    this.receptor.value = first.id;
    this.projection.value = projection.id;
    const display = this.manifest.defaults?.display;
    this.setAppearance({
      opacity: display?.ir_scatter_opacity ?? this.manifest.defaults?.point_opacity ?? 0.8,
      pointSize: display?.ir_scatter_point_size ?? 1,
    });
    await this.rebuild();
  }

  async setReceptor(id: string): Promise<void> {
    if (!this.receptors.some((r) => r.id === id) || id === this.receptor.value) return;
    this.receptor.value = id;
    await this.rebuild();
  }

  async setProjection(id: string): Promise<void> {
    if (!this.projections.some((p) => p.id === id) || id === this.projection.value) return;
    this.projection.value = id;
    await this.rebuild();
  }

  /** Splits by a grouping column, or by none (`null`). */
  async setSplit(column: string | null): Promise<void> {
    if (column === this.split.value || (column !== null && !this.groups.includes(column))) return;
    this.split.value = column;
    await this.rebuild();
  }

  async setDefinition(definition: Definition): Promise<void> {
    if (definition === this.definition.value) return;
    this.definition.value = definition;
    await this.rebuild();
  }

  async setBackground(on: boolean): Promise<void> {
    if (on === this.background.value) return;
    this.background.value = on;
    await this.rebuild();
  }

  async setEveryPanel(on: boolean): Promise<void> {
    if (on === this.everyPanel.value) return;
    this.everyPanel.value = on;
    await this.rebuild();
  }

  /** The receptor on show. */
  current(): Receptor | undefined {
    return this.receptors.find((r) => r.id === this.receptor.value);
  }

  private hasGpu(): boolean {
    return !(this.renderer.device?.software ?? false);
  }

  private async rebuild(): Promise<void> {
    const r = this.current();
    const projection = this.projection.value;
    if (r === undefined || projection === null) return;
    const definition = this.definition.value;
    const column = this.split.value;
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      const fileKey = `${r.id}:${definition}`;
      let file = this.receptorFiles.get(fileKey);
      if (file === undefined) {
        file = loadReceptor(this.dataset, r, definition);
        this.receptorFiles.set(fileKey, file);
        file.catch(() => this.receptorFiles.delete(fileKey));
      }
      let space = this.spaces.get(projection);
      if (space === undefined) {
        space = loadSpace(this.dataset, this.manifest, projection);
        this.spaces.set(projection, space);
        space.catch(() => this.spaces.delete(projection));
      }
      const [loaded, data] = await Promise.all([file, space, column === null ? Promise.resolve(null) : this.loadedGroup(column)]);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.cells = cellsOf(this.n, loaded.rows, loaded.ids, r.n_clones[definition]);
      this.sizes = cloneSizes(loaded.ids, r.n_clones[definition]);
      this.build(r, projection, data);
      this.status.value = "ready";
      this.error.value = null;
      this.push();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  /** The panels, their colourings and the notices for the receptor, projection, split and clone definition on show. */
  private build(r: Receptor, projection: string, data: SpaceData): void {
    const cells = this.cells as ClonalCells;
    const column = this.split.value;
    const group = column === null ? undefined : this.groupData.get(column);
    const set = (id: string): PointSet => ({
      key: `clonal:${r.id}:${projection}:${id}`,
      n: this.n,
      rows: null,
      xy: data.xy,
      bounds: data.bounds,
      yDown: false,
      rank: this.rank,
    });
    this.paints.clear();
    this.kinds.clear();
    this.withReceptor = new Map();
    const hideBackground = !this.background.value;
    const background = new Uint8Array(this.n);
    for (let i = 0; i < this.n; i++) if (cells.level[i] === OTHER_CODE) background[i] = 1;
    // the cells that carry a clone are drawn on top of the grey ones
    const order = new Uint32Array(this.n);
    let at = 0;
    for (let i = 0; i < this.n; i++) if (background[i] === 1) order[at++] = i;
    for (let i = 0; i < this.n; i++) if (background[i] === 0) order[at++] = i;
    const clone = (skip: Uint8Array | null): Paint => ({
      cat: { key: CLONE_KEY, title: CLONE_TITLE, codes: cells.level, levels: LEVELS, colors: COLORS },
      order,
      skip,
      unpickable: background,
    });
    const panels: Panel[] = [];
    let notice: string | null = null;
    if (group === undefined || column === null) {
      panels.push({ id: "all", set: set("all"), label: null });
      this.kinds.set("all", { type: "clone", group: -1 });
      this.paints.set("all", clone(hideBackground ? background : null));
    } else {
      // a grouping column has at most 65,535 levels to be a panel each
      const codes = group.column.codes as Uint8Array | Uint16Array;
      const perGroup = new Uint32Array(group.levels.length);
      const withClone = new Uint32Array(group.levels.length);
      let missing = 0;
      for (let i = 0; i < this.n; i++) {
        const c = codes[i] as number;
        if (c === group.naLevel) {
          missing++;
          continue;
        }
        perGroup[c] = (perGroup[c] as number) + 1;
        if (cells.level[i] !== OTHER_CODE) withClone[c] = (withClone[c] as number) + 1;
      }
      const used = group.levels.map((_, k) => k).filter((k) => k !== group.naLevel && (perGroup[k] as number) > 0);
      if (used.length === 0) {
        notice = `Every cell has no value in ${column}: the panels are not split.`;
        panels.push({ id: "all", set: set("all"), label: null });
        this.kinds.set("all", { type: "clone", group: -1 });
        this.paints.set("all", clone(hideBackground ? background : null));
      } else {
        if (missing > 0) notice = `${missing.toLocaleString("en-US")} cells have no value in ${column} and are not drawn.`;
        const total = cells.withClone;
        const title = `All cells · ${total.toLocaleString("en-US")} cells with receptor`;
        panels.push({ id: "all-group", set: set("all-group"), label: title }, { id: "all-clone", set: set("all-clone"), label: title });
        this.kinds.set("all-group", { type: "group" });
        this.kinds.set("all-clone", { type: "clone", group: -1 });
        this.paints.set("all-group", {
          cat: { key: GROUP_KEY, title: column, codes, levels: group.levels, colors: group.colors },
          order,
          skip: hideBackground ? background : null,
          unpickable: background,
        });
        this.paints.set("all-clone", clone(hideBackground ? background : null));
        for (const k of used) {
          const id = `group-${k}`;
          const skip = new Uint8Array(this.n);
          for (let i = 0; i < this.n; i++) if (codes[i] !== k || (hideBackground && background[i] === 1)) skip[i] = 1;
          const label = `${group.levels[k]} · ${(withClone[k] as number).toLocaleString("en-US")} cells with receptor`;
          panels.push({ id, set: set(id), label });
          this.kinds.set(id, { type: "clone", group: k });
          this.paints.set(id, clone(skip));
          this.withReceptor.set(id, withClone[k] as number);
        }
      }
    }
    const cap = capPanels(panels.length, this.hasGpu(), this.everyPanel.value);
    const shown = panels.slice(0, cap.shown);
    this.notice.value = [notice, cap.notice].filter((x): x is string => x !== null).join(" ") || null;
    const spaceOf = (_p: Panel): SpaceRef => ({ kind: "clonal", id: r.id });
    this.setPanels(
      shown,
      shown.map((p) => ({ kind: "meta" as const, column: this.kinds.get(p.id)?.type === "group" ? GROUP_KEY : CLONE_KEY })),
      spaceOf,
    );
    if (!this.tableExtended) {
      this.tableExtended = true;
      this.table.addExtras();
    }
  }

  protected override leader(): number {
    return this.panels.value.length > 1 ? 1 : 0;
  }

  /** Moving or zooming one panel moves all of them, so that the groups can be compared in place. */
  protected override targets(_id: string): string[] {
    return this.panels.value.map((p) => p.id);
  }

  override paintOf(panel: Panel): Paint {
    return this.paints.get(panel.id) ?? { cat: null };
  }

  protected override colorColumn(): string | null {
    return null;
  }

  override colorByOf(panel: Panel): ProbeColorBy {
    return { kind: "category", column: this.kinds.get(panel.id)?.type === "group" ? (this.split.value ?? "group") : "expansion" };
  }

  override probeOf(_panel: Panel): Partial<ProbePanel> {
    const r = this.current();
    return { space: `clonal:${r === undefined ? "" : r.receptor}` };
  }

  // ---- the card, the table and the readout of the selection ----

  /** A cell's hover card says its name and how expanded its clone is, nothing else (IMR-013). */
  protected override async cardSummary(row: number): Promise<Array<[string, string]>> {
    const c = this.cells;
    return c === null ? [] : [["Expansion", LEVELS[c.level[row] as number] ?? ""]];
  }

  protected override cardExtra(row: number): Array<[string, string]> {
    const c = this.cells;
    const id = c === null ? -1 : (c.clone[row] as number);
    return id < 0 || this.sizes === null ? [] : [["Clone size", String(this.sizes[id])]];
  }

  protected override cardPosition(row: number): number[] | null {
    const panel = this.panels.value[0];
    if (panel === undefined) return null;
    const i = pointIndex(panel.set, row);
    return i < 0 ? null : [panel.set.xy[i * 2] as number, panel.set.xy[i * 2 + 1] as number];
  }

  protected override tableExtras(): readonly TableExtra[] {
    const c = this.cells;
    if (c === null) return [];
    return [
      { key: extraKey("expansion"), label: "expansion", text: (row) => LEVELS[c.level[row] as number] ?? "" },
      {
        key: extraKey("clone_size"),
        label: "clone_size",
        text: (row) => (c.clone[row] === -1 || this.sizes === null ? "" : shownNumber(this.sizes[c.clone[row] as number] as number)),
      },
    ];
  }

  protected override tableStem(): string {
    return "clonal_umap_selected_cells";
  }

  /** The clones of the selected cells, the ones with most selected cells first (CLN-C-07). */
  protected override after(): void {
    const sel = this.effective.peek();
    const c = this.cells;
    const sizes = this.sizes;
    let rows: ClonotypeRow[] = [];
    if (sel !== null && c !== null && sizes !== null) {
      const count = new Map<number, number>();
      for (const r of selectedRows(sel)) {
        const id = c.clone[r] as number;
        if (id >= 0) count.set(id, (count.get(id) ?? 0) + 1);
      }
      rows = [...count.entries()]
        .sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .slice(0, READOUT_ROWS)
        .map(([id, n], k) => ({ rank: k + 1, clone: `Clone ${id + 1}`, selected: n, size: sizes[id] as number }));
    }
    const before = this.readout.peek();
    if (
      before.length !== rows.length ||
      before.some((b, i) => b.clone !== (rows[i] as ClonotypeRow).clone || b.selected !== (rows[i] as ClonotypeRow).selected)
    )
      this.readout.value = rows;
    const shown = this.panels.value[this.leader()];
    this.boxes.value = {
      ...this.boxes.value,
      clonal: {
        receptor: this.current()?.receptor ?? null,
        definition: this.definition.value,
        cellsWithReceptor: c === null ? 0 : c.withClone,
        levels: c === null ? [] : LEVELS.map((level, k) => ({ level, count: c.counts[k] as number })),
        shownPanels: this.panels.value.length,
        withReceptor: Object.fromEntries(this.withReceptor),
        lead: shown === undefined ? null : shown.id,
      },
    };
  }

  override summaryExtra(): Partial<ProbeSummary> {
    return { clonotypes: this.readout.value.map((r) => ({ ...r })) };
  }

  override controls(): Record<string, unknown> {
    return {
      ...super.controls(),
      receptor: this.current()?.receptor ?? null,
      receptors: this.receptors.map((r) => r.receptor),
      projection: this.projections.find((p) => p.id === this.projection.value)?.name ?? null,
      projections: this.projections.map((p) => p.name),
      splitBy: this.split.value,
      splitChoices: this.groups,
      definition: this.definition.value,
      showBackground: this.background.value,
      notice: this.notice.value,
      groupLabels: this.groupLabels.value,
      pointBorder: this.border.value,
      keepSquare: this.squarePanels.value,
    };
  }
}
