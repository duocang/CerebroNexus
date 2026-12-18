// The Projection page without a screen: the view state, what has been loaded for
// it, and what is told to the renderer. Changing the projection, the colour
// column, the point size, the opacity or the share of cells shown is a change
// of the state and of the renderer's small inputs; nothing goes to R, and the
// coordinates of a projection go to the GPU once (spec 8.4, P-01).
import { computed, signal } from "@preact/signals";
import type { ReadonlySignal, Signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { computeMask, countShown, legendCounts, levelColors, randomRank, selectionLevelCounts } from "@cnx/derive";
import type { Column, Columns, NumericColumn } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { PageReport, ProbeExport, ProbePanel } from "@cnx/bridge";
import { SUPERSEDED } from "@cnx/interact";
import type { Box, Picker } from "@cnx/interact";
import type { Renderer } from "@cnx/render";
import { FLAG_HIDDEN, FLAG_SELECTED, gpuReport } from "@cnx/render";
import {
  clearSelection,
  countSelected,
  dataToPanel,
  defaultCamera3dFor,
  fitCamera,
  fitScale,
  initialState,
  newPanel,
  orbit,
  pan3,
  panBy,
  panelToData,
  selectedRows,
  setAppearance,
  setCamera,
  setColorBy,
  removeFilter,
  setFilter,
  setHidden,
  setSelection,
  setSpace,
  sphereOf,
  toggleHidden,
  zoomAt,
  zoomAt3,
} from "@cnx/state";
import type { Appearance, Camera, Camera2D, Filter, Selection, ViewState } from "@cnx/state";
import { DEFAULT_TOKENS, OTHER_COLOR } from "@cnx/ui";
import type { LegendItem, Tokens } from "@cnx/ui";
import { CellCard } from "./card";
import { ColumnReader } from "./columnreader";
import { groupAnchors } from "./labels";
import { SelectionTable } from "./table";
import { filterColumns, groupNames, initialChoice, loadGroup, loadNumeric } from "./data";
import type { FilterColumn, GroupData, SpaceData } from "./data";
import { loadAnySpace, onlyOnSpace, probeLines, probeSpace, spaceChoices, trajectoryCard } from "./trajectoryspace";
import type { SpaceChoice } from "./trajectoryspace";

/** The label of a group on the picture, where it goes in the pixels of the panel (Group labels). */
export interface LabelPlace {
  label: string;
  x: number;
  y: number;
}

export const PANEL_ID = "main";
/** How far from a point a pointer still means that point, in pixels. */
const HOVER_RADIUS = 8;
/** The most grouping columns the card of a cell tells. */
const HOVER_MAX_GROUPS = 6;

export type RendererPort = Pick<Renderer, "addSpace" | "removeSpace" | "setFlags" | "setOrder" | "setPanel" | "invalidate"> & Partial<Pick<Renderer, "stats" | "device">>;

/** What the session uses of the picker; the page gives the real one, a test its own. */
export type PickerPort = Pick<Picker, "setSpace" | "dropSpace" | "setSkip" | "lasso" | "box"> & Partial<Pick<Picker, "hover">>;

export type Tool = "lasso" | "box" | "pan" | "rotate";

/** A row of the selection's composition card (PRJ-124). */
export interface CompositionRow {
  label: string;
  color: string;
  count: number;
  percent: number;
}

export interface Size {
  width: number;
  height: number;
}

export class ProjectionSession {
  readonly state = signal<ViewState>(initialState("", "projection"));
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly error = signal<string | null>(null);
  readonly projections: { id: string; name: string; dims: number }[];
  /** What the Projection drop-down lists: the projections, then the trajectories (FP-13). */
  readonly choices: SpaceChoice[];
  readonly groups: string[];
  /** Cells in the data set. */
  readonly n: number;
  /** The point size the data set asks for, and the share and opacity. */
  readonly base: { pointSize: number; opacity: number };
  readonly pointSize: ReadonlySignal<number>;
  /** The levels of the colour column with their colours and the cells shown in each (PRJ-101). */
  readonly legend = signal<LegendItem[]>([]);
  /** Cells drawn, after hidden levels, filters and the share shown (PRJ-127). */
  readonly shown = signal(0);
  readonly tool = signal<Tool>("lasso");
  /** The selected cells that are drawn: a hidden level is not counted (PRJ-102). */
  readonly selected = signal(0);
  /** The selection's make-up by the cell-type column, the biggest five and the rest (PRJ-124). */
  readonly composition = signal<CompositionRow[]>([]);
  /** The column the composition is over. */
  readonly compositionColumn: string | null;
  /** Coordinates uploaded so far (by projection id): a count, for tests and the probe. */
  readonly uploads: string[] = [];

  private readonly spaces = new Map<string, SpaceData>();
  private readonly groupData = new Map<string, GroupData>();
  /** The numeric columns a filter is on. */
  private readonly numbers = new Map<string, NumericColumn>();
  /** The columns a filter may be put on (PRJ-126). */
  readonly filterable: readonly FilterColumn[];
  /** What hovering and clicking a point shows (PRJ-111 to PRJ-113). */
  readonly card: CellCard;
  /** The last file the page made. */
  readonly lastExport = signal<ProbeExport | null>(null);
  /** The selection restricted to the cells that are drawn; what the table lists and R writes. */
  readonly effective = signal<Selection | null>(null);
  /** The table of the selected cells (PRJ-006, PRJ-007). */
  readonly table: SelectionTable;
  /** What the Settings drawer sets about the look of the picture (PJ-07); the data set's author gives the start. */
  readonly look: { border: Signal<boolean>; labels: Signal<boolean>; square: Signal<boolean> };
  private anchors: { key: string; list: ReturnType<typeof groupAnchors> } | null = null;
  /** The reader of the columns of the data set (the table and the plot of the selected cells read through it). */
  readonly reader: ColumnReader;
  private rank: Uint32Array | undefined;
  private readonly samplingRank = (): Uint32Array =>
    this.rank ??= randomRank(this.n, this.dataset.fingerprint);
  private drawnNow: Uint8Array | null = null;
  readonly viewport = signal<Size>({ width: 600, height: 400 });
  private get size(): Size {
    return this.viewport.peek();
  }
  private latest = 0;
  private disposed = false;

  constructor(
    private readonly dataset: Dataset,
    readonly manifest: Manifest,
    private readonly renderer: RendererPort,
    private readonly picker: PickerPort | null = null,
    private tokens: Tokens = DEFAULT_TOKENS,
  ) {
    this.projections = manifest.projections.map((p) => ({ id: p.id, name: p.name, dims: p.dims }));
    this.choices = spaceChoices(manifest);
    this.groups = groupNames(manifest);
    this.filterable = filterColumns(manifest);
    const reader = new ColumnReader(dataset, manifest);
    this.reader = reader;
    const display = manifest.defaults?.display;
    this.look = {
      border: signal(display?.projection_draw_border ?? display?.draw_border ?? false),
      labels: signal(display?.projection_group_labels ?? display?.group_labels ?? false),
      square: signal(display?.projection_keep_square ?? display?.keep_square ?? false),
    };
    this.table = new SelectionTable({ dataset, manifest, reader, selection: () => this.effective.value, exported: (e) => (this.lastExport.value = e) });
    this.card = new CellCard({
      dataset,
      manifest,
      reader,
      colorColumn: () => this.colorColumn(),
      titleLead: "Cell: ",
      summary: (row) => this.hoverRows(row),
      position: (row) => {
        const sp = this.space();
        if (sp === undefined) return null;
        return sp.z === null ? [sp.xy[row * 2] as number, sp.xy[row * 2 + 1] as number] : [sp.xy[row * 2] as number, sp.xy[row * 2 + 1] as number, sp.z[row] as number];
      },
      axes: () => this.space()?.axes ?? [],
      extra: (row) => trajectoryCard(this.space(), row),
    });
    this.n = manifest.n_cells;
    this.compositionColumn = this.groups.includes("cell_type") ? "cell_type" : null;
    this.compositionColumn = this.groups.includes("cell_type") ? "cell_type" : null;
    this.base = {
      pointSize: manifest.defaults?.point_size ?? tokens.pointSize,
      opacity: manifest.defaults?.point_opacity ?? tokens.pointOpacity,
    };
    this.pointSize = computed(() => this.base.pointSize * this.state.value.appearance.pointSize);
  }

  /** What the card of a cell tells: the colour column and the other grouping columns, six at most (the old Viewer's hover card). */
  private async hoverRows(row: number): Promise<Array<[string, string]>> {
    const first = this.colorColumn();
    const names = [...(first === null ? [] : [first]), ...this.groups.filter((g) => g !== first)].slice(0, HOVER_MAX_GROUPS);
    const values = await Promise.all(names.map((name) => this.reader.value(name, row)));
    return names.map((name, i): [string, string] => [name, values[i] as string]);
  }

  /** Changes how the picture looks: a ring around the points, the labels of the groups, a square picture. */
  setLook(patch: Partial<{ border: boolean; labels: boolean; square: boolean }>): void {
    if (patch.border !== undefined) this.look.border.value = patch.border;
    if (patch.labels !== undefined) this.look.labels.value = patch.labels;
    if (patch.square !== undefined) this.look.square.value = patch.square;
    if (patch.border !== undefined) this.push();
  }

  /** The labels of the groups of the colour column: the middle of the cells that are drawn, in pixels of the panel; none for a 3D view. */
  labelPlaces(): LabelPlace[] {
    const view = this.view();
    const space = this.space();
    const name = this.colorColumn();
    const group = name === null ? undefined : this.groupData.get(name);
    if (view === null || view.camera.kind !== "2d" || space === undefined || group === undefined || name === null || this.drawnNow === null) return [];
    const s = this.state.value;
    const key = [space.id, name, this.shown.value, JSON.stringify(s.hidden[name] ?? []), JSON.stringify(s.filters), s.appearance.pct].join("|");
    if (this.anchors === null || this.anchors.key !== key) this.anchors = { key, list: groupAnchors(space.xy, group.column.codes, group.levels.length, this.drawnNow, space.bounds) };
    const camera = view.camera;
    return this.anchors.list.map((a) => {
      const [x, y] = dataToPanel(camera, space.bounds, view.size, false, a.x, a.y);
      return { label: group.levels[a.level] as string, x, y };
    });
  }

  /** Takes over what the split panels showed when the split is taken away: the colour, the appearance, the hidden levels, the filters and the selection. */
  async adopt(back: { column: string | null; state: ViewState }): Promise<void> {
    if (back.column !== null && back.column !== this.colorColumn()) await this.setColumn(back.column);
    const s = back.state;
    this.state.value = { ...this.state.value, appearance: s.appearance, hidden: s.hidden, selection: s.selection, filters: [] };
    for (const f of s.filters) await this.keep(f);
    this.push();
  }

  /** The cells that are drawn (one byte each, 1 drawn), from the last picture; `null` before the first. */
  drawn(): Uint8Array | null {
    return this.drawnNow;
  }

  /** The loaded data of the colour column, if it is loaded. */
  group(name: string): GroupData | undefined {
    return this.groupData.get(name);
  }

  /** Opens on the author's projection and colour column. */
  async open(): Promise<void> {
    const choice = initialChoice(this.manifest);
    const ds = this.dataset.fingerprint;
    const s0 = initialState(ds, "projection", [newPanel({ kind: "projection", id: choice.projection }, choice.group === null ? { kind: "none" } : { kind: "meta", column: choice.group })]);
    // the colours the user chose are kept: they belong to the data set, not to this opening
    this.state.value = { ...setAppearance(s0, { opacity: this.base.opacity, pct: this.manifest.defaults?.display?.cell_percent ?? 100 }), palette: this.state.value.palette };
    await this.refresh();
  }

  /** The theme changed: what the canvas takes from the variables is read again. */
  setTokens(tokens: Tokens): void {
    this.tokens = tokens;
    this.push();
  }

  resize(size: Size): void {
    this.viewport.value = size;
    this.push();
  }

  async setProjection(id: string): Promise<void> {
    this.state.value = setSpace(this.state.value, 0, { kind: "projection", id });
    await this.refresh();
  }

  async setColumn(name: string): Promise<void> {
    this.state.value = setColorBy(this.state.value, 0, { kind: "meta", column: name });
    await this.refresh();
  }

  /** Hides the level at `index` of the colour column, or shows it again (PRJ-102). */
  toggleLevel(index: number): void {
    const column = this.colorColumn();
    if (column === null) return;
    this.state.value = toggleHidden(this.state.value, column, index);
    this.push();
  }

  /** Keeps only this level; when it already is the only one shown, shows them all. */
  isolateLevel(index: number): void {
    const column = this.colorColumn();
    const g = column === null ? undefined : this.groupData.get(column);
    if (column === null || g === undefined) return;
    const others = g.levels.map((_, i) => i).filter((i) => i !== index);
    const hidden = this.state.value.hidden[column] ?? [];
    const alone = others.every((i) => hidden.includes(i)) && !hidden.includes(index);
    this.state.value = setHidden(this.state.value, column, alone ? [] : others);
    this.push();
  }

  /** Every loaded column a mask may read. */
  private columns(): Columns {
    const all = new Map<string, Column>(this.numbers);
    for (const [k, g] of this.groupData) all.set(k, g.column);
    return all;
  }

  /** The levels of a categorical column once it is loaded (a filter on it is shown with them). */
  levelsOf(column: string): readonly string[] {
    return this.groupData.get(column)?.levels ?? [];
  }

  /**
   * Puts a filter on a column that has none: a categorical one lists every level
   * (nothing is left out yet), a numeric one has no bound. The column is read
   * first, so the filter is never in force before its values are here.
   */
  async addFilter(column: string): Promise<void> {
    const info = this.filterable.find((c) => c.name === column);
    if (info === undefined || this.state.value.filters.some((f) => f.column === column)) return;
    const filter: Filter = info.kind === "categorical" ? { kind: "categorical", column, levels: info.levels.map((_, i) => i) } : { kind: "numeric", column, min: null, max: null };
    await this.keep(filter);
  }

  /** Changes a filter that is in force: the levels kept, or the bounds. */
  async changeFilter(filter: Filter): Promise<void> {
    if (!this.state.value.filters.some((f) => f.column === filter.column)) return;
    await this.keep(filter);
  }

  removeFilterOn(column: string): void {
    this.state.value = removeFilter(this.state.value, column);
    this.push();
  }

  private async keep(filter: Filter): Promise<void> {
    const column = filter.column;
    if (filter.kind === "categorical" && !this.groupData.has(column)) {
      const loaded = await loadGroup(this.dataset, this.manifest, column, this.state.value.palette[column]);
      if (this.disposed || this.dataset.closed) return;
      this.groupData.set(column, loaded);
    } else if (filter.kind === "numeric" && !this.numbers.has(column)) {
      const loaded = await loadNumeric(this.dataset, this.manifest, column);
      if (this.disposed || this.dataset.closed) return;
      this.numbers.set(column, loaded);
    }
    this.state.value = setFilter(this.state.value, filter);
    this.push();
  }

  /** Takes the colours the user chose for the levels (SHL-601): the groups already loaded are coloured again, nothing is read. */
  usePalette(palette: Readonly<Record<string, readonly string[]>>): void {
    const mine = this.state.value.palette;
    const same = Object.keys(palette).length === Object.keys(mine).length && Object.entries(palette).every(([k, v]) => mine[k]?.length === v.length && v.every((c, i) => mine[k]?.[i] === c));
    if (same) return;
    this.state.value = { ...this.state.value, palette: Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, [...v]])) };
    for (const [name, g] of this.groupData) {
      const meta = this.manifest.meta.find((m) => m.name === name);
      const given = meta?.kind === "categorical" ? (meta.colors ?? null) : null;
      g.colors = levelColors(g.levels.length, given, this.state.value.palette[name]);
    }
    if (this.status.value === "ready") this.push();
  }

  colorColumn(): string | null {
    const by = this.state.value.panels[0]?.colorBy;
    return by !== undefined && by.kind === "meta" ? by.column : null;
  }

  setAppearance(patch: Partial<Appearance>): void {
    this.state.value = setAppearance(this.state.value, patch);
    this.push();
  }

  dispose(): void {
    this.disposed = true;
    this.latest++;
  }

  // ---- the view: moving, zooming (PRJ-131, PRJ-132) ----

  private camera(): Camera | undefined {
    return this.state.value.panels[0]?.camera;
  }

  /** The coordinates of a projection that has been read. */
  spaceOf(id: string): SpaceData | undefined {
    return this.spaces.get(id);
  }

  private space(): SpaceData | undefined {
    const id = this.state.value.panels[0]?.space.id;
    return id === undefined ? undefined : this.spaces.get(id);
  }

  recenter(camera: Camera2D): void {
    if (this.camera()?.kind === "2d") this.move(camera);
  }

  private move(camera: Camera): void {
    this.state.value = setCamera(this.state.value, 0, camera);
    this.drawPanel();
  }

  /** Drag the picture by screen pixels. */
  panPixels(dx: number, dy: number): void {
    const cam = this.camera();
    const sp = this.space();
    if (cam === undefined || sp === undefined) return;
    if (cam.kind === "2d") this.move(panBy(cam, sp.bounds, this.size, false, dx, dy));
    else if (sp.z !== null) this.move(pan3(cam, sphereOf(sp.xy, sp.z), this.size, dx, dy));
  }

  /** Turn a 3D picture (a 2D one is not turned). */
  rotatePixels(dx: number, dy: number): void {
    const cam = this.camera();
    if (cam !== undefined && cam.kind === "3d") this.move(orbit(cam, dx, dy));
  }

  /** Zoom by `factor` about a panel pixel (the centre when none is given). */
  zoom(factor: number, px = this.size.width / 2, py = this.size.height / 2): void {
    const cam = this.camera();
    const sp = this.space();
    if (cam === undefined || sp === undefined) return;
    if (cam.kind === "2d") this.move(zoomAt(cam, sp.bounds, this.size, false, px, py, factor));
    else if (sp.z !== null) this.move(zoomAt3(cam, sphereOf(sp.xy, sp.z), this.size, px, py, factor));
  }

  /** Back to the whole picture. */
  resetView(): void {
    const sp = this.space();
    if (sp === undefined) return;
    this.move(sp.z === null ? fitCamera(sp.bounds) : defaultCamera3dFor(sphereOf(sp.xy, sp.z)));
  }

  /** Zoom to the selected cells (PRJ-122); a 3D view is left as it is. */
  focusSelection(): void {
    const sel = this.state.value.selection;
    const cam = this.camera();
    const sp = this.space();
    if (sel === null || cam === undefined || cam.kind !== "2d" || sp === undefined) return;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const r of selectedRows(sel)) {
      const x = sp.xy[r * 2] as number;
      const y = sp.xy[r * 2 + 1] as number;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x0 === Infinity) return;
    const w = Math.max(x1 - x0, 1e-9);
    const h = Math.max(y1 - y0, 1e-9);
    const zoom = (Math.min(this.size.width / w, this.size.height / h) * 0.9) / fitScale(sp.bounds, this.size);
    this.move({ ...cam, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: Math.min(Math.max(zoom, 0.1), 1e5) });
  }

  // ---- what the probe may ask (spec 11, docs/rebuild/contracts.md 0.2) ----

  /** The page as the end-to-end tests see it: numbers and labels, never the objects behind them. */
  report(): PageReport {
    const s = () => this.state.value;
    return {
      page: "projection",
      panels: () => this.probePanels(),
      legend: () => (this.legend.value.length === 0 ? [] : [{ panel: 0, items: this.legend.value.map((i) => ({ label: i.label, color: i.color, count: i.count, hidden: i.hidden })) }]),
      selection: () => {
        const sel = s().selection;
        return sel === null ? { n: 0, rows: [], visibleN: 0 } : { n: countSelected(sel), rows: selectedRows(sel), visibleN: this.selected.value };
      },
      filters: () => ({
        hidden: Object.fromEntries(
          Object.entries(s().hidden).map(([column, levels]) => [column, levels.map((l) => this.groupData.get(column)?.levels[l] ?? String(l))]),
        ),
        active: s().filters.map((f) =>
          f.kind === "categorical" ? { kind: "categorical" as const, column: f.column, levels: f.levels.map((l) => this.groupData.get(f.column)?.levels[l] ?? String(l)) } : { ...f },
        ),
        pct: s().appearance.pct,
      }),
      statusLine: () => (this.status.value === "ready" ? { shown: this.shown.value, total: this.n } : null),
      errors: () => (this.error.value === null ? [] : [this.error.value]),
      gpu: () => gpuReport(this.renderer),
      drawnRows: () => {
        const columns = this.columns();
        const mask = onlyOnSpace(computeMask(this.n, this.activeHidden(s()), s().filters, s().appearance, columns, s().appearance.pct === 100 ? undefined : this.samplingRank()), this.space());
        return Array.from(mask.keys()).filter((i) => mask[i] === 1);
      },
      card: () => this.card.report(),
      lastExport: () => this.lastExport.value,
      table: () => this.table.report(),
      tableCells: (rows) => this.table.cells(rows),
      colorOf: (_panel, rows) => {
        const column = this.colorColumn();
        const g = column === null ? undefined : this.groupData.get(column);
        return rows.map((r) => (g === undefined ? this.tokens.pointNone : (g.colors[g.column.codes[r] as number] ?? OTHER_COLOR)));
      },
      // the points are drawn in the order of the cells
      drawOrder: (_panel, k) => Array.from({ length: Math.min(k, this.n) }, (_, i) => i),
      controls: () => ({
        projection: this.state.value.panels[0]?.space.id ?? null,
        colorBy: this.colorColumn(),
        pointSize: this.state.value.appearance.pointSize,
        opacity: this.state.value.appearance.opacity,
        pct: this.state.value.appearance.pct,
      }),
      summary: () => ({ total: this.selected.value, composition: this.composition.value.map((r) => ({ level: r.label, count: r.count })) }),
      coords: (_panel, rows) => {
        const sp = this.space();
        if (sp === undefined) return [];
        return rows.map((r) => (sp.z === null ? [sp.xy[r * 2] as number, sp.xy[r * 2 + 1] as number] : [sp.xy[r * 2] as number, sp.xy[r * 2 + 1] as number, sp.z[r] as number]));
      },
    };
  }

  private probePanels(): ProbePanel[] {
    const panel = this.state.value.panels[0];
    if (panel === undefined) return [];
    const sp = this.space();
    const cam = panel.camera;
    let camera: ProbePanel["camera"] = { x0: 0, x1: 0, y0: 0, y1: 0 };
    if (sp !== undefined && cam.kind === "2d") {
      const a = panelToData(cam, sp.bounds, this.size, false, 0, this.size.height);
      const b = panelToData(cam, sp.bounds, this.size, false, this.size.width, 0);
      camera = { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) };
    } else if (sp !== undefined && sp.z !== null && cam.kind === "3d") {
      const sph = sphereOf(sp.xy, sp.z);
      camera = { x0: sph.center[0] - sph.radius, x1: sph.center[0] + sph.radius, y0: sph.center[1] - sph.radius, y1: sph.center[1] + sph.radius, rot: [cam.yaw, cam.pitch] };
    }
    const ready = this.status.value === "ready";
    const empty = ready && this.shown.value === 0;
    return [
      {
        index: 0,
        id: PANEL_ID,
        space: probeSpace(sp, panel.space.id),
        loaded: ready,
        state: this.status.value === "error" ? "error" : empty ? "empty" : ready ? "ready" : "loading",
        ...(this.status.value === "error" ? { reason: this.error.value ?? "" } : empty ? { reason: "No cells match these filters" } : {}),
        ...probeLines(sp),
        nPoints: this.n,
        nVisible: this.shown.value,
        nSelected: this.selected.value,
        drawCount: this.renderer.stats?.panelDraws ?? 0,
        colorBy: panel.colorBy.kind === "meta" ? { kind: "category", column: panel.colorBy.column } : { kind: "none" },
        camera,
      },
    ];
  }

  // ---- the selection (PRJ-121 to PRJ-124) ----

  private view(): { camera: Camera; size: Size } | null {
    const camera = this.camera();
    return camera === undefined ? null : { camera, size: this.size };
  }

  private take(result: Selection): void {
    this.state.value = setSelection(this.state.value, { n: result.n, words: result.words });
    this.push("selection");
  }

  private currentKey(): string | null {
    const id = this.state.value.panels[0]?.space.id;
    return id === undefined ? null : this.spaceKey(id);
  }

  /** Where a pick can be made: the coordinates have arrived and the view is a flat one (PRJ-121, CT-06); `null` when it cannot. */
  private pickContext(): { picker: PickerPort; key: string; view: { camera: Camera; size: Size } } | null {
    const view = this.view();
    const id = this.state.value.panels[0]?.space.id;
    if (this.picker === null || view === null || id === undefined || view.camera.kind !== "2d") return null;
    if (this.status.value !== "ready" || !this.spaces.has(id)) return null;
    return { picker: this.picker, key: this.spaceKey(id), view };
  }

  /** The cells inside a polygon of panel pixels (`x0, y0, x1, y1, ...`) become the selection. */
  async lasso(polygon: Float32Array): Promise<void> {
    const at = this.pickContext();
    if (at !== null) this.take(await at.picker.lasso(at.key, at.view, polygon));
  }

  async box(box: Box): Promise<void> {
    const at = this.pickContext();
    if (at !== null) this.take(await at.picker.box(at.key, at.view, box));
  }

  /** The cell under a panel pixel, or `-1` (none within a few pixels, or no flat view yet). */
  private async cellAt(x: number, y: number): Promise<number> {
    const at = this.pickContext();
    if (at === null || at.picker.hover === undefined) return -1;
    const row = await at.picker.hover(at.key, at.view, x, y, HOVER_RADIUS);
    return row === SUPERSEDED ? Number.NaN : row;
  }

  /** The pointer moved over the canvas: the card of the cell under it, if any (PRJ-111). */
  async hoverAt(x: number, y: number): Promise<void> {
    const row = await this.cellAt(x, y);
    if (!Number.isNaN(row)) await this.card.hover(row, x, y);
  }

  /** A click: the cell under it becomes the selection and its card stays; a click on nothing closes the card (PRJ-112). */
  async clickAt(x: number, y: number): Promise<void> {
    const row = await this.cellAt(x, y);
    if (Number.isNaN(row)) return;
    if (row < 0) {
      this.card.close();
      return;
    }
    const words = new Uint32Array(Math.ceil(this.n / 32));
    words[row >>> 5] = (1 << (row & 31)) >>> 0;
    this.take({ n: this.n, words });
    await this.card.pin(row, x, y);
  }

  clearSelection(): void {
    this.state.value = clearSelection(this.state.value);
    this.push("selection");
  }

  /** Loads what the state asks for (a newer ask makes an older one give up), then draws. */
  private async refresh(): Promise<void> {
    const ticket = ++this.latest;
    const panel = this.state.value.panels[0];
    if (panel === undefined) return;
    this.status.value = "loading";
    try {
      const spaceId = panel.space.id;
      const column = panel.colorBy.kind === "meta" ? panel.colorBy.column : null;
      const [space, group] = await Promise.all([
        this.spaces.get(spaceId) ?? loadAnySpace(this.dataset, this.manifest, spaceId),
        column === null ? null : (this.groupData.get(column) ?? loadGroup(this.dataset, this.manifest, column, this.state.value.palette[column])),
      ]);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      if (!this.spaces.has(spaceId)) {
        this.spaces.set(spaceId, space);
        this.renderer.addSpace(this.spaceKey(spaceId), { xy: space.xy, rank: this.samplingRank, bounds: space.bounds, yDown: false, ...(space.z === null ? {} : { z: space.z }) });
        this.uploads.push(spaceId);
        this.picker?.setSpace({ id: this.spaceKey(spaceId), xy: space.xy, z: space.z, rows: null, total: this.n, bounds: space.bounds, yDown: false });
      }
      if (group !== null) this.groupData.set(group.name, group);
      // a new space starts at the full view
      const cam = this.state.value.panels[0]?.camera;
      const wanted = space.dims === 3 ? "3d" : "2d";
      if (cam === undefined || cam.kind !== wanted || this.viewedSpace !== spaceId) {
        const camera = space.z === null ? fitCamera(space.bounds) : defaultCamera3dFor(sphereOf(space.xy, space.z));
        this.state.value = setCamera(this.state.value, 0, camera);
      }
      this.viewedSpace = spaceId;
      this.status.value = "ready";
      this.error.value = null;
      this.push();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  private viewedSpace: string | null = null;

  /** The selection restricted to the cells that are drawn, counted, and its make-up by the cell-type column. */
  private summarise(selection: Selection | null, shown: Uint8Array, columns: Columns): void {
    if (selection === null) {
      this.selected.value = 0;
      this.composition.value = [];
      this.effective.value = null;
      return;
    }
    const words = new Uint32Array(selection.words.length);
    for (let i = 0; i < selection.n; i++) {
      if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1 && shown[i] === 1) words[i >>> 5] = ((words[i >>> 5] as number) | (1 << (i & 31))) >>> 0;
    }
    const before = this.effective.peek();
    const same = before !== null && before.n === selection.n && before.words.every((w, i) => w === words[i]);
    const effective: Selection = same ? before : { n: selection.n, words };
    if (!same) this.effective.value = effective;
    const count = countSelected(effective);
    this.selected.value = count;
    const name = this.compositionColumn ?? this.colorColumn();
    const g = name === null ? undefined : this.groupData.get(name);
    if (g === undefined) {
      this.composition.value = [];
      // the column is loaded once, then the card fills in
      if (name !== null && count > 0) void loadGroup(this.dataset, this.manifest, name, this.state.value.palette[name]).then((loaded) => {
        if (this.disposed || this.dataset.closed) return;
        this.groupData.set(name, loaded);
        this.push();
      }, () => undefined);
      return;
    }
    void columns;
    const per = selectionLevelCounts(g.column, effective);
    const rows = Array.from(per, (c, i) => ({ label: g.levels[i] as string, color: g.colors[i] as string, count: c, percent: 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
    const top = rows.slice(0, 5);
    const rest = rows.slice(5).reduce((a, r) => a + r.count, 0);
    if (rest > 0) top.push({ label: "Other", color: OTHER_COLOR, count: rest, percent: 0 });
    this.composition.value = top.map((r) => ({ ...r, percent: count === 0 ? 0 : (r.count / count) * 100 }));
  }

  /** The hidden levels that count now: those of the column the points are coloured by (CT-12). The others stay in the state for when it is coloured by them again. */
  private activeHidden(s: ViewState): Record<string, number[]> {
    const colorBy = s.panels[0]?.colorBy;
    if (colorBy === undefined || colorBy.kind !== "meta") return {};
    const levels = s.hidden[colorBy.column];
    return levels === undefined ? {} : { [colorBy.column]: levels };
  }

  private spaceKey(id: string): string {
    return `${this.dataset.fingerprint}:${id}`;
  }

  // Moving the camera leaves visibility, selection and the picker mask unchanged.
  private drawPanel(): void {
    const s = this.state.value;
    const panel = s.panels[0];
    if (panel === undefined || this.status.value !== "ready") return;
    const space = this.spaces.get(panel.space.id);
    if (space === undefined) return;
    const key = this.spaceKey(space.id);
    const group = panel.colorBy.kind === "meta" ? this.groupData.get(panel.colorBy.column) : undefined;
    const coloring = group === undefined
      ? ({ kind: "none", color: this.tokens.pointNone } as const)
      : ({ kind: "cat", codes: group.column.codes as Uint8Array | Uint16Array, colors: group.colors, hidden: s.hidden[group.name] ?? [] } as const);
    this.renderer.setPanel(PANEL_ID, {
      space: key,
      rect: { x: 0, y: 0, width: this.size.width, height: this.size.height },
      camera: panel.camera,
      coloring,
      size: this.base.pointSize * s.appearance.pointSize,
      opacity: s.appearance.opacity,
      share: s.appearance.pct / 100,
      ...(space.trajectory?.overlay != null ? { overlay: space.trajectory.overlay } : {}),
      border: this.look.border.value,
      dimUnselected: s.selection !== null,
    });
    this.renderer.invalidate(PANEL_ID);
  }

  /** Tells the renderer the current state; cheap, and only what changed is uploaded. */
  private push(change: "all" | "selection" = "all"): void {
    const s = this.state.value;
    const panel = s.panels[0];
    if (panel === undefined || this.status.value !== "ready") return;
    const space = this.spaces.get(panel.space.id);
    if (space === undefined) return;
    const key = this.spaceKey(space.id);
    const columns = this.columns();
    const n = this.manifest.n_cells;
    // the share of cells shown is the renderer's: flags carry only hidden and selected
    // Picking changes membership only. At full share the drawn mask is also
    // the visibility mask. At lower shares keep hidden and sampled-out distinct.
    const previous = change === "selection" && this.viewedSpace === space.id && s.appearance.pct === 100 ? this.drawnNow : null;
    const mask = previous ?? onlyOnSpace(computeMask(n, this.activeHidden(s), s.filters, { pct: 100 }, columns), space);
    const flags = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (mask[i] === 0) flags[i] = FLAG_HIDDEN;
    if (s.selection !== null) {
      const w = s.selection.words;
      for (let i = 0; i < n; i++) if (((w[i >>> 5] as number) >>> (i & 31)) & 1) flags[i] = (flags[i] as number) | FLAG_SELECTED;
    }
    this.renderer.setFlags(key, flags);
    this.drawPanel();
    if (previous !== null) {
      this.summarise(s.selection, mask, columns);
      return;
    }
    const group = panel.colorBy.kind === "meta" ? this.groupData.get(panel.colorBy.column) : undefined;
    // what the legend and the status line say counts the cells that are drawn
    const shown = s.appearance.pct === 100 ? mask : onlyOnSpace(computeMask(n, this.activeHidden(s), s.filters, s.appearance, columns, this.samplingRank()), space);
    this.shown.value = countShown(shown);
    this.drawnNow = shown;
    // points not drawn are not picked either
    if (this.picker !== null) {
      const skip = new Uint8Array(n);
      for (let i = 0; i < n; i++) skip[i] = shown[i] === 1 ? 0 : 1;
      this.picker.setSkip(key, skip);
    }
    this.summarise(s.selection, shown, columns);
    this.legend.value =
      group === undefined
        ? []
        : Array.from(legendCounts(group.column, shown), (count, i) => ({
            label: group.levels[i] as string,
            color: group.colors[i] as string,
            count,
            hidden: (s.hidden[group.name] ?? []).includes(i),
          }));
  }
}
