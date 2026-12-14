// The part of a specialist scatter page that does not depend on what the points are: the panels and where
// they go, the cameras, the selection, the filters, the hidden levels, what is told to the renderer and
// what the probe may ask. A page (trajectory, clonal projection, Trekker, motif network) fills in the
// panels, how they are coloured and what is laid over them.
import { computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { computeMask, countShown, levelColors, randomRank, selectionLevelCounts } from "@cnx/derive";
import type { Column, Columns, NumericColumn } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { PageReport, ProbeColorBy, ProbeExport, ProbePanel, ProbeSummary } from "@cnx/bridge";
import { SUPERSEDED } from "@cnx/interact";
import type { Box } from "@cnx/interact";
import { layoutPanels } from "@cnx/layout";
import type { Layout, LayoutSpec } from "@cnx/layout";
import { FLAG_HIDDEN, FLAG_SELECTED, rampColor } from "@cnx/render";
import type { Coloring, PanelSpec, Renderer } from "@cnx/render";
import {
  clearSelection,
  countSelected,
  fitCamera,
  fitScale,
  initialState,
  newPanel,
  panBy,
  removeFilter,
  selectedRows,
  setAppearance,
  setCamera,
  setFilter,
  setHidden,
  setSelection,
  toggleHidden,
  zoomAt,
} from "@cnx/state";
import type { Appearance, Camera, Camera2D, ColorBy, Filter, Selection, SpaceRef, ViewState } from "@cnx/state";
import { DEFAULT_TOKENS, OTHER_COLOR } from "@cnx/ui";
import type { LegendItem, Tokens } from "@cnx/ui";
import { CellCard } from "../projection/card";
import { ColumnReader } from "../projection/columnreader";
import { filterColumns, groupNames, loadGroup, loadNumeric } from "../projection/data";
import type { FilterColumn, GroupData } from "../projection/data";
import type { PickerPort, RendererPort, Size, Tool } from "../projection/session";
import { SelectionTable } from "../projection/table";
import type { TableExtra } from "../projection/table";
import { gatherFlags } from "../spatial/data";
import { framing, PickerPlaces } from "./moves";
import { scatterReport } from "./report";
import { pointIndex } from "./types";
import type { Decoration, Panel, Paint, PointSet } from "./types";

const HOVER_RADIUS = 8;

export type ScatterRenderer = RendererPort & Pick<Renderer, "removePanel">;

export interface CompositionRow {
  label: string;
  color: string;
  count: number;
  percent: number;
}

export abstract class ScatterSession {
  readonly state = signal<ViewState>(initialState("", "scatter"));
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly error = signal<string | null>(null);
  readonly groups: string[];
  readonly selectionFocus: boolean = false; // the selection bar has a Focus button (the Trekker page)
  readonly n: number;
  readonly base: { pointSize: number; opacity: number };
  readonly pointSize: ReadonlySignal<number>;
  readonly legend = signal<LegendItem[]>([]);
  readonly legendTitle = signal<string | null>(null);
  /** For each line of the legend, the level of the colouring it stands for. */
  private legendLevels: number[] = [];
  readonly shown = signal(0);
  readonly tool = signal<Tool>("lasso");
  readonly selected = signal(0);
  readonly composition = signal<CompositionRow[]>([]);
  readonly compositionColumn: string | null;
  readonly filterable: readonly FilterColumn[];
  readonly card: CellCard;
  readonly lastExport = signal<ProbeExport | null>(null);
  readonly effective = signal<Selection | null>(null);
  readonly table: SelectionTable;
  readonly reader: ColumnReader;
  /** The panels, in the order of `state.panels`. */
  readonly panels = signal<readonly Panel[]>([]);
  readonly notice = signal<string | null>(null);
  /** What the boxes under the picture say about themselves, by box name, for the probe. */
  readonly boxes = signal<Record<string, unknown>>({});
  readonly focus = signal<string | null>(null);
  /** The sets whose coordinates have gone to the GPU, in the order they were asked for. */
  readonly uploads: string[] = [];
  readonly rank: Uint32Array;
  readonly groupData = new Map<string, GroupData>();
  protected readonly numbers = new Map<string, NumericColumn>();
  protected size: Size = { width: 600, height: 400 };
  protected disposed = false;
  protected latest = 0;
  private drawn = new Set<string>();
  private readonly places = new PickerPlaces();
  private readonly added = new Set<string>();
  /** Which points of each panel are drawn, from the last `push`. */
  readonly lastDrawn = new Map<string, Uint8Array>();
  scrollTop = 0;
  /** The legend and the counts are of every panel together, not of the leading one (panels that hold the same cells). */
  protected readonly pooledCounts: boolean = false;
  /** A grey ring around every point. */
  readonly border = signal(false);

  constructor(
    protected readonly dataset: Dataset,
    readonly manifest: Manifest,
    readonly renderer: ScatterRenderer,
    protected readonly picker: PickerPort | null,
    public tokens: Tokens = DEFAULT_TOKENS,
    page = "scatter",
  ) {
    this.state.value = initialState(dataset.fingerprint, page);
    this.groups = groupNames(manifest);
    this.filterable = filterColumns(manifest);
    this.n = manifest.n_cells;
    this.compositionColumn = this.groups.includes("cell_type") ? "cell_type" : null;
    this.base = { pointSize: manifest.defaults?.point_size ?? tokens.pointSize, opacity: manifest.defaults?.point_opacity ?? tokens.pointOpacity };
    this.rank = randomRank(manifest.n_cells, dataset.fingerprint);
    this.pointSize = computed(() => this.base.pointSize * this.state.value.appearance.pointSize);
    this.reader = new ColumnReader(dataset, manifest);
    this.table = new SelectionTable({
      dataset,
      manifest,
      reader: this.reader,
      selection: () => this.effective.value,
      exported: (e) => (this.lastExport.value = e),
      extras: () => this.tableExtras(),
      fileStem: () => this.tableStem(),
    });
    this.card = new CellCard({
      dataset,
      manifest,
      reader: this.reader,
      colorColumn: () => this.colorColumn(),
      position: (row) => this.cardPosition(row),
      axes: () => this.axisNames(),
      summary: (row) => this.cardSummary(row),
      record: (row) => this.cardExtra(row),
      title: (row) => this.cardTitle(row),
      details: this.cardDetails(),
    });
  }

  // ---- what the card and the table say ----

  /** What the card says of a cell: by default the value of the colour column. */
  protected async cardSummary(row: number): Promise<Array<[string, string]>> {
    const column = this.colorColumn();
    return column === null ? [] : [[column, await this.reader.value(column, row)]];
  }

  /** The title of the card of a point: the cell's name, unless the page says what a point is. */
  protected cardTitle(_row: number): string | null {
    return null;
  }

  /** Whether the card has the record of the cell (a point that stands for several cells has none). */
  protected cardDetails(): boolean {
    return true;
  }

  /** What is counted in the selection bar. */
  selectionNoun(): string {
    return "cells";
  }

  /** Lines the record of a cell has besides the metadata. */
  protected cardExtra(_row: number): Array<[string, string]> {
    return [];
  }

  protected cardPosition(row: number): number[] | null {
    const panel = this.panels.value[0];
    if (panel === undefined) return null;
    const at = this.coordsOf(panel, row);
    return Number.isNaN(at[0]) ? null : at;
  }

  protected axisNames(): readonly string[] {
    return ["x", "y"];
  }

  /** Columns the table of selected cells has besides the metadata. */
  protected tableExtras(): readonly TableExtra[] {
    return [];
  }

  protected tableStem(): string {
    return "selected_cells";
  }

  // ---- what a page says ----

  /** How the points of a panel are coloured now. */
  abstract paintOf(panel: Panel): Paint;

  /** The picture and the lines laid over a panel; `scale` is pixels per unit of the data. */
  protected decorate(_panel: Panel, _spec: PanelSpec, _scale: number): Decoration | undefined {
    return undefined;
  }

  /** The probe's view of a panel beyond the common fields. */
  probeOf(_panel: Panel): Partial<ProbePanel> {
    return {};
  }

  /** How the panels are laid out. */
  protected layoutSpec(count: number): LayoutSpec {
    return { mode: count <= 1 ? "single" : "grid", count, columns: "auto", aspect: 1, fit: count <= 1 ? "container" : "aspect", minWidth: 200 };
  }

  /** How far the points of a panel whose set has a second place are on their way to it, 0 to 1. */
  protected mixOf(_panel: Panel): number {
    return 0;
  }

  /** The point diameter of a panel in pixels, before the user's factor. */
  protected sizeOf(_panel: Panel, _scale: number): number {
    return this.base.pointSize * this.state.value.appearance.pointSize;
  }

  /** The camera a panel starts from. */
  protected homeCamera(panel: Panel): Camera2D {
    return fitCamera(panel.set.bounds);
  }

  /** The column the cell card tells the value of. */
  protected colorColumn(): string | null {
    const by = this.state.value.panels[0]?.colorBy;
    return by !== undefined && by.kind === "meta" && !by.column.startsWith("@") ? by.column : null;
  }

  /** The columns of the data set a mask may read (grouping columns and numeric ones that are filtered on). */
  columnsMap(): Columns {
    const all = new Map<string, Column>(this.numbers);
    for (const [k, g] of this.groupData) all.set(k, g.column);
    return all;
  }

  // ---- panels ----

  /** Puts these panels on the page; a panel that stays keeps its camera, one that goes is taken away. */
  protected setPanels(panels: readonly Panel[], colorBy: ColorBy | readonly ColorBy[], space: (p: Panel, i: number) => SpaceRef): void {
    const old = this.state.value;
    const kept = new Map<string, Camera>();
    this.panels.value.forEach((p, i) => {
      const cam = old.panels[i]?.camera;
      const same = panels.find((q) => q.id === p.id);
      if (cam !== undefined && same !== undefined && same.set.key === p.set.key) kept.set(p.id, cam);
    });
    const next = panels.map((p, i) => newPanel(space(p, i), Array.isArray(colorBy) ? ((colorBy as readonly ColorBy[])[i] ?? { kind: "none" }) : (colorBy as ColorBy), kept.get(p.id) ?? this.homeCamera(p)));
    const wanted = new Set(panels.map((p) => p.set.key));
    for (const key of [...this.added]) {
      if (wanted.has(key)) continue;
      this.renderer.removeSpace(key);
      this.picker?.dropSpace(key);
      this.added.delete(key);
      this.lastDrawn.delete(key);
    }
    for (const p of panels) this.upload(p.set);
    this.panels.value = panels;
    this.state.value = { ...old, panels: next };
  }

  /** Gives the coordinates of a set to the GPU and the picker, once. */
  protected upload(set: PointSet): void {
    if (this.added.has(set.key)) return;
    this.added.add(set.key);
    this.renderer.addSpace(set.key, { xy: set.xy, rank: set.rank, bounds: set.bounds, yDown: set.yDown, ...(set.sizes === undefined ? {} : { sizes: set.sizes }), ...(set.xy2 === undefined ? {} : { xy2: set.xy2 }) });
    this.picker?.setSpace({ id: set.key, xy: set.xy, z: null, rows: set.rows, total: this.n, bounds: set.bounds, yDown: set.yDown });
    this.uploads.push(set.key);
  }

  panelIndex(id: string): number {
    return this.panels.value.findIndex((p) => p.id === id);
  }

  panelOf(id: string): Panel | undefined {
    return this.panels.value.find((p) => p.id === id);
  }

  focusId(): string {
    const f = this.focus.value;
    const ids = this.panels.value;
    return f !== null && ids.some((p) => p.id === f) ? f : (ids[0]?.id ?? "");
  }

  layout(): Layout {
    return layoutPanels(this.layoutSpec(this.panels.value.length), this.size, { top: this.scrollTop, height: this.size.height });
  }

  panelBox(id: string): { x: number; y: number; width: number; height: number } | null {
    const k = this.panelIndex(id);
    const box = this.layout().boxes[k];
    return box === undefined ? null : { x: box.rect.x, y: box.rect.y - this.scrollTop, width: box.rect.width, height: box.rect.height };
  }

  /** The panel at a canvas pixel: the pixel inside it and its size. */
  panelAt(x: number, y: number): { panel: Panel; x: number; y: number; size: Size } | null {
    const list = this.panels.value;
    for (const b of this.layout().boxes) {
      const panel = list[b.index];
      if (panel === undefined) continue;
      const top = b.rect.y - this.scrollTop;
      if (x >= b.rect.x && x < b.rect.x + b.rect.width && y >= top && y < top + b.rect.height) return { panel, x: x - b.rect.x, y: y - top, size: { width: b.rect.width, height: b.rect.height } };
    }
    return null;
  }

  resize(size: Size): void {
    this.size = size;
    this.push();
  }

  scroll(top: number): void {
    this.scrollTop = top;
    this.push();
  }

  setTokens(tokens: Tokens): void {
    this.tokens = tokens;
    this.push();
  }

  // ---- colours, hidden levels, filters ----

  protected loadedGroup(name: string): Promise<GroupData> {
    const have = this.groupData.get(name);
    if (have !== undefined) return Promise.resolve(have);
    return loadGroup(this.dataset, this.manifest, name, this.state.value.palette[name]).then((g) => {
      this.groupData.set(name, g);
      return g;
    });
  }

  group(name: string): GroupData | undefined {
    return this.groupData.get(name);
  }

  levelsOf(column: string): readonly string[] {
    return this.groupData.get(column)?.levels ?? [];
  }

  /** The hidden levels of the colouring in view. */
  protected hiddenOf(paint: Paint): readonly number[] {
    return paint.cat === null ? [] : (this.state.value.hidden[paint.cat.key] ?? []);
  }

  /** The level of the colouring that line `index` of the legend stands for: the legend leaves out levels with no cell. */
  private levelOf(index: number): number {
    return this.legendLevels[index] ?? index;
  }

  /** Hides the level of line `index` of the legend, or shows it again. */
  toggleLevel(index: number): void {
    const key = this.catKey();
    if (key === null) return;
    this.state.value = toggleHidden(this.state.value, key, this.levelOf(index));
    this.push();
  }

  isolateLevel(line: number): void {
    const index = this.levelOf(line);
    const key = this.catKey();
    const first = this.panels.value[this.leader()];
    const cat = first === undefined ? null : this.paintOf(first).cat;
    if (key === null || cat === null) return;
    const others = cat.levels.map((_, i) => i).filter((i) => i !== index);
    const hidden = this.state.value.hidden[key] ?? [];
    const alone = others.every((i) => hidden.includes(i)) && !hidden.includes(index);
    this.state.value = setHidden(this.state.value, key, alone ? [] : others);
    this.push();
  }

  /** The name the hidden levels of the leading panel's colouring are kept under. */
  private catKey(): string | null {
    const first = this.panels.value[this.leader()];
    return first === undefined ? null : (this.paintOf(first).cat?.key ?? null);
  }

  /** The panel whose colouring the legend shows and whose levels the legend hides: the first, unless the page says otherwise. */
  protected leader(): number {
    return 0;
  }

  async addFilter(column: string): Promise<void> {
    const info = this.filterable.find((c) => c.name === column);
    if (info === undefined || this.state.value.filters.some((f) => f.column === column)) return;
    const filter: Filter = info.kind === "categorical" ? { kind: "categorical", column, levels: info.levels.map((_, i) => i) } : { kind: "numeric", column, min: null, max: null };
    await this.keep(filter);
  }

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
      await this.loadedGroup(column);
      if (this.disposed || this.dataset.closed) return;
    } else if (filter.kind === "numeric" && !this.numbers.has(column)) {
      const loaded = await loadNumeric(this.dataset, this.manifest, column);
      if (this.disposed || this.dataset.closed) return;
      this.numbers.set(column, loaded);
    }
    this.state.value = setFilter(this.state.value, filter);
    this.push();
  }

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
    this.paletteChanged();
    if (this.status.value === "ready") this.push();
  }

  /** The colours the user chose changed; a page that keeps colours of its own makes them again. */
  protected paletteChanged(): void {}

  setAppearance(patch: Partial<Appearance>): void {
    this.state.value = setAppearance(this.state.value, patch);
    this.push();
  }

  dispose(): void {
    this.disposed = true;
    this.latest++;
  }

  // ---- moving and zooming, by the panel under the pointer ----

  private cameraOf(id: string): Camera2D | null {
    const cam = this.state.value.panels[this.panelIndex(id)]?.camera;
    return cam !== undefined && cam.kind === "2d" ? cam : null;
  }

  private ident: Uint32Array | null = null;

  /** 0, 1, ... for a set whose point `i` is cell `i`. */
  private everyCell(): Uint32Array {
    if (this.ident === null) {
      this.ident = new Uint32Array(this.n);
      for (let i = 0; i < this.n; i++) this.ident[i] = i;
    }
    return this.ident;
  }

  /** The panels a move of `id` moves: the panel itself. */
  protected targets(id: string): string[] {
    return [id];
  }

  private moveEach(id: string, op: (cam: Camera2D, panel: Panel, size: Size) => Camera2D): void {
    let s = this.state.value;
    for (const t of this.targets(id)) {
      const panel = this.panelOf(t);
      const cam = this.cameraOf(t);
      const box = this.panelBox(t);
      const i = this.panelIndex(t);
      if (panel === undefined || cam === null || box === null || i < 0) continue;
      s = setCamera(s, i, op(cam, panel, { width: box.width, height: box.height }));
    }
    this.state.value = s;
    this.push();
  }

  panPixels(id: string, dx: number, dy: number): void {
    this.moveEach(id, (cam, p, size) => panBy(cam, p.set.bounds, size, p.set.yDown, dx, dy));
  }

  zoom(id: string, factor: number, px?: number, py?: number): void {
    this.moveEach(id, (cam, p, size) => zoomAt(cam, p.set.bounds, size, p.set.yDown, px ?? size.width / 2, py ?? size.height / 2, factor));
  }

  resetView(id: string): void {
    this.moveEach(id, (_c, p) => this.homeCamera(p));
  }

  /** Zooms every panel to the selected cells. */
  focusSelection(): void {
    const sel = this.state.value.selection;
    if (sel === null) return;
    const rows = selectedRows(sel);
    this.moveEach(this.focusId(), (cam, panel, size) => framing(cam, panel.set, rows, size));
  }

  // ---- the selection: cells, not panel coordinates ----

  protected take(result: Selection): void {
    this.state.value = setSelection(this.state.value, { n: result.n, words: result.words });
    this.push();
  }

  private pickContext(id: string): { picker: PickerPort; key: string; view: { camera: Camera; size: Size } } | null {
    const cam = this.cameraOf(id);
    const box = this.panelBox(id);
    const panel = this.panelOf(id);
    if (this.picker === null || cam === null || box === null || panel === undefined || this.status.value !== "ready" || !this.added.has(panel.set.key)) return null;
    this.places.place(this.picker, panel.set, this.mixOf(panel), this.n);
    return { picker: this.picker, key: panel.set.key, view: { camera: cam, size: { width: box.width, height: box.height } } };
  }

  async lasso(id: string, polygon: Float32Array): Promise<void> {
    const at = this.pickContext(id);
    if (at !== null) this.take(await at.picker.lasso(at.key, at.view, polygon));
  }

  async box(id: string, box: Box): Promise<void> {
    const at = this.pickContext(id);
    if (at !== null) this.take(await at.picker.box(at.key, at.view, box));
  }

  /** The cell under a pixel of a panel: its row, `-1` for none, `NaN` for a question that was replaced. */
  protected async cellAt(id: string, x: number, y: number): Promise<number> {
    const at = this.pickContext(id);
    if (at === null || at.picker.hover === undefined) return -1;
    const row = await at.picker.hover(at.key, at.view, x, y, HOVER_RADIUS);
    return row === SUPERSEDED ? Number.NaN : row;
  }

  async hoverAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null) return;
    const row = await this.cellAt(p.panel.id, p.x, p.y);
    const b = this.panelBox(p.panel.id);
    if (!Number.isNaN(row) && b !== null) await this.pointed(p.panel, row, b.x + p.x, b.y + p.y);
  }

  /** The pointer is over a cell (or none, `-1`): by default the cell's card. */
  protected async pointed(_panel: Panel, row: number, x: number, y: number): Promise<void> {
    await this.card.hover(row, x, y);
  }

  async clickAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null) return;
    const row = await this.cellAt(p.panel.id, p.x, p.y);
    if (Number.isNaN(row)) return;
    const b = this.panelBox(p.panel.id);
    await this.clicked(p.panel, row, (b?.x ?? 0) + p.x, (b?.y ?? 0) + p.y);
  }

  /** A click on a cell (or on none, `-1`): by default the cell becomes the selection and its card stays. */
  protected async clicked(_panel: Panel, row: number, x: number, y: number): Promise<void> {
    if (row < 0) {
      this.card.close();
      return;
    }
    this.chooseCell(row);
    await this.card.pin(row, x, y);
  }

  protected chooseCell(row: number): void {
    const words = new Uint32Array(Math.ceil(this.n / 32));
    words[row >>> 5] = (1 << (row & 31)) >>> 0;
    this.take({ n: this.n, words });
  }

  clearSelection(): void {
    this.state.value = clearSelection(this.state.value);
    this.push();
  }

  // ---- drawing ----

  /** What the renderer is told about a panel's colouring. */
  protected coloringOf(paint: Paint): Coloring {
    if (paint.coloring !== undefined) return paint.coloring;
    if (paint.cat === null) return { kind: "none", color: this.tokens.pointNone };
    return { kind: "cat", codes: paint.cat.codes, colors: paint.cat.colors, hidden: this.hiddenOf(paint) };
  }

  /** Tells the renderer the state: the panels in view, each with what it needs. */
  push(): void {
    const s = this.state.value;
    if (this.status.value !== "ready") return;
    const n = this.n;
    const columns = this.columnsMap();
    const mask = computeMask(n, {}, s.filters, { pct: 100 }, columns, this.rank);
    const shown = s.appearance.pct === 100 ? mask : computeMask(n, {}, s.filters, s.appearance, columns, this.rank);
    const now = new Set<string>();
    const list = this.panels.value;
    let lead: { panel: Panel; paint: Paint; drawn: Uint8Array } | undefined;
    const inView = new Uint8Array(n);
    const pool = this.pooledCounts ? new Uint8Array(n) : null;
    for (const b of this.layout().boxes) {
      const panel = list[b.index];
      if (panel === undefined) continue;
      const i = this.panelIndex(panel.id);
      const state = s.panels[i];
      if (state === undefined) continue;
      const set = panel.set;
      const paint = this.paintOf(panel);
      const hidden = this.hiddenOf(paint);
      const gone = new Uint8Array(paint.cat === null ? 0 : paint.cat.levels.length);
      for (const h of hidden) if (h < gone.length) gone[h] = 1;
      // a point is drawn unless its cell fails a filter or is outside the share shown, its level is hidden or the page skips it
      const drawn = new Uint8Array(set.n);
      const flags = gatherFlags(mask, s.selection === null ? null : s.selection.words, set.rows ?? this.everyCell(), FLAG_HIDDEN, FLAG_SELECTED);
      for (let k = 0; k < set.n; k++) {
        const row = set.rows === null ? k : (set.rows[k] as number);
        const level = paint.cat === null ? -1 : (paint.cat.codes[k] as number);
        const out = shown[row] === 0 || (level >= 0 && gone[level] === 1) || paint.skip?.[k] === 1;
        drawn[k] = out ? 0 : 1;
        if (out) flags[k] = (flags[k] as number) | FLAG_HIDDEN;
      }
      this.lastDrawn.set(panel.id, drawn);
      if (pool !== null) for (let k = 0; k < n; k++) if (drawn[k] === 1) pool[k] = 1;
      this.renderer.setFlags(set.key, flags);
      this.renderer.setOrder(set.key, paint.order ?? null);
      const rect = { x: b.rect.x, y: b.rect.y - this.scrollTop, width: b.rect.width, height: b.rect.height };
      const cam = state.camera;
      const scale = cam.kind === "2d" ? fitScale(set.bounds, rect) * cam.zoom : 1;
      const spec: PanelSpec = {
        space: set.key,
        rect,
        camera: cam,
        coloring: this.coloringOf(paint),
        size: Math.max(1, this.sizeOf(panel, scale)),
        opacity: s.appearance.opacity,
        share: s.appearance.pct / 100,
        ...(set.xy2 === undefined ? {} : { mix: this.mixOf(panel) }),
        border: this.border.value,
      };
      const extra = this.decorate(panel, spec, scale);
      if (extra?.image !== undefined) spec.image = extra.image;
      if (extra?.overlay !== undefined) spec.overlay = extra.overlay;
      this.renderer.setPanel(panel.id, spec);
      this.renderer.invalidate(panel.id);
      now.add(panel.id);
      if (this.picker !== null) {
        const skip = new Uint8Array(set.n);
        for (let k = 0; k < set.n; k++) skip[k] = drawn[k] === 1 && paint.unpickable?.[k] !== 1 ? 0 : 1;
        this.picker.setSkip(set.key, skip);
        this.places.skip(set.key, skip);
      }
      if (lead === undefined && i >= this.leader()) {
        lead = { panel, paint, drawn };
        for (let k = 0; k < set.n; k++) if (drawn[k] === 1) inView[set.rows === null ? k : (set.rows[k] as number)] = 1;
      }
    }
    if (pool !== null && lead !== undefined) lead = { ...lead, drawn: pool };
    if (pool !== null) inView.set(pool);
    for (const old of this.drawn) if (!now.has(old)) this.renderer.removePanel(old);
    this.drawn = now;
    this.shown.value = countShown(inView);
    this.summarise(s.selection, inView);
    this.after(lead?.panel, lead?.paint);
    this.legendOf(lead?.paint ?? null, lead?.drawn ?? null);
  }

  /** Called at the end of every `push`, with the panel the legend and the counts follow. */
  protected after(_panel: Panel | undefined, _paint: Paint | undefined): void {}

  private legendOf(paint: Paint | null, drawn: Uint8Array | null): void {
    const cat = paint?.cat ?? null;
    if (cat === null || drawn === null) {
      this.legend.value = [];
      this.legendTitle.value = null;
      return;
    }
    const counts = new Uint32Array(cat.levels.length);
    for (let k = 0; k < drawn.length; k++) if (drawn[k] === 1) counts[cat.codes[k] as number] = (counts[cat.codes[k] as number] as number) + 1;
    const hidden = this.hiddenOf(paint as Paint);
    this.legendTitle.value = cat.title;
    const all = Array.from(counts, (count, i) => ({ label: cat.levels[i] as string, color: cat.colors[i] as string, count, hidden: hidden.includes(i) }));
    this.legendLevels = all.map((_, i) => i).filter((i) => this.keepInLegend(all[i] as LegendItem, cat));
    this.legend.value = this.legendLevels.map((i) => all[i] as LegendItem);
  }

  /** A level that is not worth a legend line (no point is in it). */
  protected keepInLegend(item: LegendItem, _cat: NonNullable<Paint["cat"]>): boolean {
    return item.count > 0 || item.hidden;
  }

  private summarise(selection: Selection | null, inView: Uint8Array): void {
    if (selection === null) {
      this.selected.value = 0;
      this.composition.value = [];
      this.effective.value = null;
      return;
    }
    const words = new Uint32Array(selection.words.length);
    for (let i = 0; i < selection.n; i++) {
      if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1 && inView[i] === 1) words[i >>> 5] = ((words[i >>> 5] as number) | (1 << (i & 31))) >>> 0;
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
      if (name !== null && count > 0) {
        void this.loadedGroup(name).then(
          () => {
            if (!this.disposed && !this.dataset.closed) this.push();
          },
          () => undefined,
        );
      }
      return;
    }
    const per = selectionLevelCounts(g.column, effective);
    const rows = Array.from(per, (c, i) => ({ label: g.levels[i] as string, color: g.colors[i] as string, count: c, percent: 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
    const top = rows.slice(0, 5);
    const rest = rows.slice(5).reduce((a, r) => a + r.count, 0);
    if (rest > 0) top.push({ label: "Other", color: OTHER_COLOR, count: rest, percent: 0 });
    this.composition.value = top.map((r) => ({ ...r, percent: count === 0 ? 0 : (r.count / count) * 100 }));
  }

  // ---- what the probe may ask ----

  /** The colour (`#rrggbb`) the panel draws for the point of each cell. */
  colourOf(panel: Panel, rows: readonly number[]): string[] {
    const paint = this.paintOf(panel);
    const c = this.coloringOf(paint);
    return rows.map((r) => {
      const i = pointIndex(panel.set, r);
      if (i < 0) return this.tokens.pointNone;
      if (c.kind === "cat") return c.colors[c.codes[i] as number] ?? OTHER_COLOR;
      if (c.kind === "num") {
        const v = c.values[i] as number;
        return Number.isNaN(v) ? this.tokens.pointNone : rampColor(c.ramp, v, c.min, c.max);
      }
      if (c.kind === "rgb") {
        const hex = (k: 0 | 1 | 2): string => Math.round(Math.min(1, Math.max(0, (c.values[k][i] as number) / Math.max(c.max[k], 1e-30))) * 255).toString(16).padStart(2, "0");
        return `#${hex(0)}${hex(1)}${hex(2)}`;
      }
      return c.color ?? this.tokens.pointNone;
    });
  }

  /** The point of a cell in a panel as it is on the GPU. */
  coordsOf(panel: Panel, row: number): number[] {
    const i = pointIndex(panel.set, row);
    if (i < 0) return [Number.NaN, Number.NaN];
    const set = panel.set;
    if (set.xy2 === undefined) return [set.xy[i * 2] as number, set.xy[i * 2 + 1] as number];
    const mix = this.mixOf(panel);
    return [0, 1].map((k) => (set.xy[i * 2 + k] as number) * (1 - mix) + (set.xy2?.[i * 2 + k] as number) * mix);
  }

  colorByOf(_panel: Panel): ProbeColorBy {
    const paint = this.paintOf(_panel);
    if (paint.coloring?.kind === "num") return { kind: "number" };
    if (paint.cat !== null) return { kind: "category", column: paint.cat.key };
    return { kind: "none" };
  }

  controls(): Record<string, unknown> {
    const a = this.state.value.appearance;
    return { pointSize: a.pointSize, opacity: a.opacity, pct: a.pct };
  }

  /** What the page adds to the probe's summary of the selection (the clone readout of the Clonal UMAP). */
  summaryExtra(): Partial<ProbeSummary> {
    return {};
  }

  /** The label of a hidden level, for the probe. */
  hiddenLabel(column: string, level: number): string {
    const first = this.panels.value[this.leader()];
    const cat = first === undefined ? null : this.paintOf(first).cat;
    if (cat !== null && cat.key === column) return cat.levels[level] ?? String(level);
    return this.groupData.get(column)?.levels[level] ?? String(level);
  }

  /** The page as the end-to-end tests see it. */
  report(): PageReport {
    return scatterReport(this);
  }
}
