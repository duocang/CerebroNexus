// The Spatial page without a screen: one panel for each chosen section (a
// single one fills the canvas, several make a grid), a colouring shared by all,
// and the selection, filters and table that the Projection page has. A panel's
// coordinates and cells are read when it comes into view; a section the reader
// has not scrolled to is not read (SPT-002, SP-03).
import { computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { computeMask, countShown, legendCounts, levelColors, randomRank, selectionLevelCounts } from "@cnx/derive";
import type { Column, Columns, NumericColumn } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { Bridge, PageReport, ProbeExport } from "@cnx/bridge";
import { SUPERSEDED } from "@cnx/interact";
import type { Box } from "@cnx/interact";
import { capPanels, layoutPanels } from "@cnx/layout";
import type { Layout } from "@cnx/layout";
import type { PanelSpec, Renderer } from "@cnx/render";
import { FLAG_HIDDEN, FLAG_SELECTED } from "@cnx/render";
import {
  clearSelection,
  countSelected,
  fitCamera,
  fitScale,
  initialState,
  newPanel,
  panBy,
  removeFilter,
  setAppearance,
  setCamera,
  setColorBy,
  setFilter,
  setHidden,
  setSelection,
  toggleHidden,
  zoomAt,
} from "@cnx/state";
import type { Appearance, Camera, Camera2D, ColorBy, Filter, Selection, ViewState } from "@cnx/state";
import { DEFAULT_TOKENS, OTHER_COLOR } from "@cnx/ui";
import type { LegendItem, Tokens } from "@cnx/ui";
import { CellCard } from "../projection/card";
import { ColumnReader } from "../projection/columnreader";
import { filterColumns, groupNames, initialChoice, loadGroup, loadNumeric } from "../projection/data";
import type { FilterColumn, GroupData } from "../projection/data";
import { SelectionTable } from "../projection/table";
import type { PickerPort, RendererPort, Size, Tool } from "../projection/session";
import { spatialReport } from "./report";
import { gatherCodes, gatherFlags, loadSection, panelId, pointOf, sectionsOf } from "./data";
import type { SectionData } from "./data";
import { SectionGenes } from "./genes";
import type { Mode } from "./genes";
import { SectionImages } from "./images";
import type { ImagePort } from "./images";
import { MoranShown } from "./moran";
import { SectionOverlays } from "./overlays";

const HOVER_RADIUS = 8;
const MIN_POINT = 2;

export type SpatialRenderer = RendererPort & ImagePort & Pick<Renderer, "removePanel"> & Partial<Pick<Renderer, "stats" | "device">>;

export interface SectionInfo {
  id: string;
  name: string;
  n: number;
  images: { id: string; label: string }[];
}

export class SpatialSession {
  readonly state = signal<ViewState>(initialState("", "spatial"));
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly error = signal<string | null>(null);
  readonly sections: SectionInfo[];
  readonly groups: string[];
  readonly n: number;
  readonly base: { pointSize: number; opacity: number };
  /** The sections that have a panel, in the order the reader chose them. */
  readonly chosen = signal<string[]>([]);
  /** Panels per row; `auto` fits as many as the width allows (SPT-005). */
  readonly columns = signal<number | "auto">("auto");
  /** The panels move and zoom together (SPT-005). */
  readonly sync = signal(false);
  readonly legend = signal<LegendItem[]>([]);
  readonly shown = signal(0);
  readonly tool = signal<Tool>("lasso");
  readonly selected = signal(0);
  readonly composition = signal<Array<{ label: string; color: string; count: number; percent: number }>>([]);
  readonly compositionColumn: string | null;
  readonly filterable: readonly FilterColumn[];
  readonly card: CellCard;
  readonly lastExport = signal<ProbeExport | null>(null);
  readonly effective = signal<Selection | null>(null);
  readonly table: SelectionTable;
  readonly images: SectionImages;
  /** The outlines of the cells and the molecule points laid over them. */
  readonly overlays: SectionOverlays;
  /** Colouring by genes, and the values it reads. */
  readonly genes: SectionGenes;
  /** The Moran's I of the gene on the one section in view. */
  readonly moran: MoranShown;
  /** Said when panels are left out for want of graphics hardware or too many (SPT-006). */
  readonly notice = signal<string | null>(null);
  /** The preferences ask to draw all panels, whatever the hardware. */
  readonly showAll = signal(false);
  /** Sections whose coordinates have been uploaded, in the order they were asked for. */
  readonly uploads: string[] = [];
  readonly pointSize: ReadonlySignal<number>;
  /** The section the reader last pointed at; the buttons of the toolbar and the picture settings act on it. */
  readonly focus = signal<string | null>(null);

  readonly loaded = new Map<string, SectionData>();
  private readonly loading = new Map<string, Promise<void>>();
  readonly groupData = new Map<string, GroupData>();
  private readonly numbers = new Map<string, NumericColumn>();
  private readonly gathered = new Map<string, Uint8Array | Uint16Array>();
  readonly rank: Uint32Array;
  private size: Size = { width: 600, height: 400 };
  /** How far the grid is scrolled, in pixels. */
  scrollTop = 0;
  private latest = 0;
  private disposed = false;
  private cardSection: SectionData | null = null;
  /** The column the points are coloured by in the group mode. */
  private lastColumn: string | null = null;
  /** Panels the renderer has now, so the ones that left can be taken away. */
  private drawn = new Set<string>();

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
    readonly renderer: SpatialRenderer,
    private readonly picker: PickerPort | null = null,
    public tokens: Tokens = DEFAULT_TOKENS,
    bridge: Bridge | null = null,
  ) {
    this.sections = sectionsOf(manifest).map((s) => ({ id: s.id, name: s.name, n: s.n, images: s.images.map((i) => ({ id: i.id, label: i.label })) }));
    this.groups = groupNames(manifest);
    this.filterable = filterColumns(manifest);
    this.n = manifest.n_cells;
    this.compositionColumn = this.groups.includes("cell_type") ? "cell_type" : null;
    this.base = { pointSize: manifest.defaults?.point_size ?? tokens.pointSize, opacity: manifest.defaults?.point_opacity ?? tokens.pointOpacity };
    this.rank = randomRank(manifest.n_cells, dataset.fingerprint);
    this.pointSize = computed(() => this.state.value.appearance.pointSize);
    this.images = new SectionImages(dataset, renderer, () => this.push());
    this.overlays = new SectionOverlays(dataset, {
      changed: () => this.push(),
      failed: (e) => {
        this.status.value = "error";
        this.error.value = e instanceof Error ? e.message : String(e);
      },
      live: () => !this.disposed && !this.dataset.closed,
    });
    this.genes = new SectionGenes(dataset, sectionsOf(manifest).find((s) => s.expr_id != null)?.expr_id ?? "", {
      changed: () => this.recolor(),
      redraw: () => this.push(),
      failed: (e) => {
        this.status.value = "error";
        this.error.value = e instanceof Error ? e.message : String(e);
      },
      live: () => !this.disposed && !this.dataset.closed,
      inView: () => this.inView(),
    });
    this.moran = new MoranShown(bridge, dataset.fingerprint);
    const reader = new ColumnReader(dataset, manifest);
    this.table = new SelectionTable({ dataset, manifest, reader, selection: () => this.effective.value, exported: (e) => (this.lastExport.value = e) });
    this.card = new CellCard({
      dataset,
      manifest,
      reader,
      colorColumn: () => this.colorColumn(),
      position: (row) => {
        const sec = this.cardSection;
        const i = sec === null ? -1 : pointOf(sec.rows, row);
        return sec === null || i < 0 ? null : [sec.xy[i * 2] as number, sec.xy[i * 2 + 1] as number];
      },
      axes: () => ["x", "y"],
    });
  }

  group(name: string): GroupData | undefined {
    return this.groupData.get(name);
  }

  /** The section the toolbar acts on: the one last pointed at, else the first panel. */
  focusId(): string {
    const ids = this.chosen.value;
    const f = this.focus.value;
    return f !== null && ids.includes(f) ? f : (ids[0] ?? "");
  }

  /** The data of a section once it is loaded. */
  section(id: string): SectionData | undefined {
    return this.loaded.get(id);
  }

  /** Opens on the author's choice: one section, or all of them as a grid. */
  async open(): Promise<void> {
    const choice = initialChoice(this.manifest);
    const grid = this.manifest.defaults?.display?.spatial_layout === "grid";
    const first = this.sections[0];
    const ids = first === undefined ? [] : grid ? this.sections.map((s) => s.id) : [first.id];
    this.lastColumn = choice.group;
    const color = choice.group === null ? ({ kind: "none" } as const) : ({ kind: "meta", column: choice.group } as const);
    const panels = ids.map((id) => newPanel({ kind: "section", id }, color));
    const s0 = initialState(this.dataset.fingerprint, "spatial", panels);
    this.state.value = { ...setAppearance(s0, { opacity: this.base.opacity }), palette: this.state.value.palette };
    this.chosen.value = ids;
    this.genes.open().catch((e: unknown) => this.genes.fail(e));
    await this.refresh();
  }

  setTokens(tokens: Tokens): void {
    this.tokens = tokens;
    this.push();
  }

  /** The canvas changed size. */
  resize(size: Size): void {
    this.size = size;
    this.load();
    this.push();
  }

  /** The reader scrolled the grid. */
  scroll(top: number): void {
    this.scrollTop = top;
    this.load();
    this.push();
  }

  // ---- which sections, how laid out (SPT-002, SPT-005, SPT-006) ----

  private hasGpu(): boolean {
    return !(this.renderer.device?.software ?? false);
  }

  /** The sections that have a panel: those chosen, less the ones left out for want of hardware. */
  panelSections(): string[] {
    const cap = capPanels(this.chosen.value.length, this.hasGpu(), this.showAll.value);
    return this.chosen.value.slice(0, cap.shown);
  }

  layout(): Layout {
    const count = this.panelSections().length;
    return layoutPanels(
      { mode: count <= 1 ? "single" : "grid", count, columns: this.columns.value, aspect: 1, fit: count <= 1 ? "container" : "aspect", minWidth: 200 },
      this.size,
      { top: this.scrollTop, height: this.size.height },
    );
  }

  /** Chooses the sections that have a panel; the cameras of those that stay are kept. */
  async setSections(ids: readonly string[]): Promise<void> {
    const known = new Set(this.sections.map((s) => s.id));
    const next = ids.filter((id, i) => known.has(id) && ids.indexOf(id) === i);
    if (next.length === 0) return;
    const old = this.state.value;
    const color = old.panels[0]?.colorBy ?? ({ kind: "none" } as const);
    const panels = next.map((id) => {
      const kept = old.panels.find((p) => p.space.kind === "section" && p.space.id === id);
      if (kept !== undefined) return kept;
      // a section read before starts at its full view again; one not read yet gets it when it arrives
      const sec = this.loaded.get(id);
      return newPanel({ kind: "section", id }, color, sec === undefined ? undefined : this.homeCamera(sec));
    });
    this.state.value = { ...old, panels };
    this.chosen.value = next;
    this.scrollTop = 0;
    this.notice.value = capPanels(next.length, this.hasGpu(), this.showAll.value).notice;
    this.load();
    this.push();
  }

  setColumns(columns: number | "auto"): void {
    this.columns.value = columns;
    this.load();
    this.push();
  }

  setSync(on: boolean): void {
    this.sync.value = on;
  }

  setShowAll(on: boolean): void {
    this.showAll.value = on;
    this.notice.value = capPanels(this.chosen.value.length, this.hasGpu(), on).notice;
    this.load();
    this.push();
  }

  // ---- reading what the panels in view need ----

  /** Asks for the sections that are in view and not yet read, in the order of the grid. */
  private load(): void {
    if (this.status.value !== "ready") return;
    const ids = this.panelSections();
    for (const b of this.layout().boxes) {
      const id = ids[b.index];
      if (id === undefined || !b.visible || this.loaded.has(id) || this.loading.has(id)) continue;
      this.loading.set(
        id,
        loadSection(this.dataset, this.manifest, id, this.rank).then(
          (sec) => {
            this.loading.delete(id);
            if (this.disposed || this.dataset.closed) return;
            this.loaded.set(id, sec);
            this.renderer.addSpace(this.spaceKey(id), { xy: sec.xy, rank: sec.rank, bounds: sec.bounds, yDown: true });
            this.picker?.setSpace({ id: this.spaceKey(id), xy: sec.xy, z: null, rows: sec.rows, total: this.n, bounds: sec.bounds, yDown: true });
            this.uploads.push(id);
            this.startView(id, sec);
            this.push();
          },
          (e: unknown) => {
            this.loading.delete(id);
            if (this.disposed || this.dataset.closed) return;
            this.status.value = "error";
            this.error.value = e instanceof Error ? e.message : String(e);
          },
        ),
      );
    }
<<<<<<< HEAD
    this.genes.readInView();
=======
    this.genes.readNeeded();
>>>>>>> rebuild/sp05-boundaries
  }

  /** The full view of a section, turned and flipped as the author preset (SPT-001). */
  private startView(id: string, sec: SectionData): void {
    const i = this.index(id);
    if (i < 0) return;
    this.state.value = setCamera(this.state.value, i, this.homeCamera(sec));
  }

  private homeCamera(sec: SectionData): Camera2D {
    const p = sec.presets;
    return { ...fitCamera(sec.bounds), rotation_degrees: p?.rotation_degrees ?? 0, flip_x: p?.flip_x ?? false, flip_y: p?.flip_y ?? false };
  }

  // ---- colour, hidden levels, filters (the same as on the Projection page) ----

  async setColumn(name: string): Promise<void> {
    this.lastColumn = name;
    this.genes.mode.value = "groups";
    this.applyColor();
    await this.refresh();
  }

  /** What the panels are coloured by, as the view state records it. */
  private colorBy(): ColorBy {
    const g = this.genes;
    const expr = g.firstSpace;
    if (g.mode.value === "gene" && g.gene.value !== null) return { kind: "gene", gene: g.gene.value, expr };
    const c = g.channels.value;
    if (g.mode.value === "rgb" && c[0] !== null && c[1] !== null && c[2] !== null) return { kind: "rgb", genes: [c[0], c[1], c[2]], expr };
    if (g.mode.value === "groups" && this.lastColumn !== null) return { kind: "meta", column: this.lastColumn };
    return { kind: "none" };
  }

  private applyColor(): void {
    const by = this.colorBy();
    let s = this.state.value;
    for (let i = 0; i < s.panels.length; i++) s = setColorBy(s, i, by);
    this.state.value = s;
  }

  // ---- colouring by genes (SPT-011, SPT-013, SPT-014) ----

  async setMode(mode: Mode): Promise<void> {
    if (mode === this.genes.mode.value) return;
    this.genes.mode.value = mode;
    this.applyColor();
    if (mode === "groups") await this.refresh();
    else this.recolor();
  }

  /** The sections that have a panel in view and are read. */
  private inView(): SectionData[] {
    const ids = this.panelSections();
    const out: SectionData[] = [];
    for (const b of this.layout().boxes) {
      const sec = this.loaded.get(ids[b.index] ?? "");
      if (sec !== undefined && b.visible) out.push(sec);
    }
    return out;
  }

  private recolor(): void {
    this.applyColor();
    this.load();
    this.push();
  }

  toggleLevel(index: number): void {
    const column = this.colorColumn();
    if (column === null) return;
    this.state.value = toggleHidden(this.state.value, column, index);
    this.push();
  }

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

  columnsMap(): Columns {
    const all = new Map<string, Column>(this.numbers);
    for (const [k, g] of this.groupData) all.set(k, g.column);
    return all;
  }

  levelsOf(column: string): readonly string[] {
    return this.groupData.get(column)?.levels ?? [];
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
    this.images.dispose();
    this.overlays.dispose();
  }

  // ---- moving and zooming, by the panel under the pointer (SPT-005) ----

  index(id: string): number {
    return this.state.value.panels.findIndex((p) => p.space.kind === "section" && p.space.id === id);
  }

  private panelBox(id: string): { x: number; y: number; width: number; height: number } | null {
    const k = this.panelSections().indexOf(id);
    const box = this.layout().boxes[k];
    return box === undefined ? null : { x: box.rect.x, y: box.rect.y - this.scrollTop, width: box.rect.width, height: box.rect.height };
  }

  /** The panel at a canvas pixel: its section, the pixel inside it and its size. */
  panelAt(x: number, y: number): { id: string; x: number; y: number; size: Size } | null {
    const ids = this.panelSections();
    for (const b of this.layout().boxes) {
      const id = ids[b.index];
      if (id === undefined) continue;
      const top = b.rect.y - this.scrollTop;
      if (x >= b.rect.x && x < b.rect.x + b.rect.width && y >= top && y < top + b.rect.height) return { id, x: x - b.rect.x, y: y - top, size: { width: b.rect.width, height: b.rect.height } };
    }
    return null;
  }

  private cameraOf(id: string): Camera2D | null {
    const cam = this.state.value.panels[this.index(id)]?.camera;
    return cam !== undefined && cam.kind === "2d" ? cam : null;
  }

  private targets(id: string): string[] {
    return this.sync.value ? this.panelSections().filter((s) => this.loaded.has(s)) : [id];
  }

  private moveEach(id: string, op: (cam: Camera2D, sec: SectionData, size: Size) => Camera2D): void {
    let s = this.state.value;
    for (const t of this.targets(id)) {
      const sec = this.loaded.get(t);
      const cam = this.cameraOf(t);
      const box = this.panelBox(t);
      const i = this.index(t);
      if (sec === undefined || cam === null || box === null || i < 0) continue;
      s = setCamera(s, i, op(cam, sec, { width: box.width, height: box.height }));
    }
    this.state.value = s;
    this.push();
  }

  panPixels(id: string, dx: number, dy: number): void {
    this.moveEach(id, (cam, sec, size) => panBy(cam, sec.bounds, size, true, dx, dy));
  }

  zoom(id: string, factor: number, px?: number, py?: number): void {
    this.moveEach(id, (cam, sec, size) => zoomAt(cam, sec.bounds, size, true, px ?? size.width / 2, py ?? size.height / 2, factor));
  }

  resetView(id: string): void {
    this.moveEach(id, (_cam, sec) => this.homeCamera(sec));
  }

  // ---- the selection: cells, not panel coordinates (SPT-C-02) ----

  private take(result: Selection): void {
    this.state.value = setSelection(this.state.value, { n: result.n, words: result.words });
    this.push();
  }

  private pickContext(id: string): { picker: NonNullable<SpatialSession["picker"]>; key: string; view: { camera: Camera; size: Size } } | null {
    const cam = this.cameraOf(id);
    const box = this.panelBox(id);
    if (this.picker === null || cam === null || box === null || this.status.value !== "ready" || !this.loaded.has(id)) return null;
    return { picker: this.picker, key: this.spaceKey(id), view: { camera: cam, size: { width: box.width, height: box.height } } };
  }

  async lasso(id: string, polygon: Float32Array): Promise<void> {
    const at = this.pickContext(id);
    if (at !== null) this.take(await at.picker.lasso(at.key, at.view, polygon));
  }

  async box(id: string, box: Box): Promise<void> {
    const at = this.pickContext(id);
    if (at !== null) this.take(await at.picker.box(at.key, at.view, box));
  }

  private async cellAt(id: string, x: number, y: number): Promise<number> {
    const at = this.pickContext(id);
    if (at === null || at.picker.hover === undefined) return -1;
    const row = await at.picker.hover(at.key, at.view, x, y, HOVER_RADIUS);
    return row === SUPERSEDED ? Number.NaN : row;
  }

  /** The pointer moved over the canvas at a canvas pixel. */
  async hoverAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null) return;
    this.cardSection = this.loaded.get(p.id) ?? null;
    const row = await this.cellAt(p.id, p.x, p.y);
    const b = this.panelBox(p.id);
    if (!Number.isNaN(row) && b !== null) await this.card.hover(row, b.x + p.x, b.y + p.y);
  }

  async clickAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null) return;
    this.cardSection = this.loaded.get(p.id) ?? null;
    const row = await this.cellAt(p.id, p.x, p.y);
    if (Number.isNaN(row)) return;
    if (row < 0) {
      this.card.close();
      return;
    }
    const words = new Uint32Array(Math.ceil(this.n / 32));
    words[row >>> 5] = (1 << (row & 31)) >>> 0;
    this.take({ n: this.n, words });
    const b = this.panelBox(p.id);
    if (b !== null) await this.card.pin(row, b.x + p.x, b.y + p.y);
  }

  clearSelection(): void {
    this.state.value = clearSelection(this.state.value);
    this.push();
  }

  // ---- the first draw and the redraws ----

  private async refresh(): Promise<void> {
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      const column = this.colorColumn();
      const group = column === null ? null : (this.groupData.get(column) ?? (await loadGroup(this.dataset, this.manifest, column, this.state.value.palette[column])));
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      if (group !== null) this.groupData.set(group.name, group);
      this.status.value = "ready";
      this.error.value = null;
      this.load();
      this.push();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  private spaceKey(id: string): string {
    return `${this.dataset.fingerprint}:sec:${id}`;
  }

  /** The hidden levels that count now: those of the column the points are coloured by (CT-12). */
  activeHidden(s: ViewState): Record<string, number[]> {
    const colorBy = s.panels[0]?.colorBy;
    if (colorBy === undefined || colorBy.kind !== "meta") return {};
    const levels = s.hidden[colorBy.column];
    return levels === undefined ? {} : { [colorBy.column]: levels };
  }

  /** The codes of the colour column on the points of a section. */
  private codesOf(sec: SectionData, g: GroupData): Uint8Array | Uint16Array {
    const key = `${sec.id}|${g.name}`;
    let c = this.gathered.get(key);
    if (c === undefined) {
      c = gatherCodes(g.column.codes, sec.rows);
      this.gathered.set(key, c);
    }
    return c;
  }

  /** Tells the renderer the state: only the panels in view, each with what it needs. */
  push(): void {
    const s = this.state.value;
    if (this.status.value !== "ready") return;
    const n = this.n;
    const columns = this.columnsMap();
    const mask = computeMask(n, this.activeHidden(s), s.filters, { pct: 100 }, columns, this.rank);
    const ids = this.panelSections();
    const by = s.panels[0]?.colorBy;
    const group = by !== undefined && by.kind === "meta" ? this.groupData.get(by.column) : undefined;
    const now = new Set<string>();
    const present = new Uint8Array(n);
    const shown = s.appearance.pct === 100 ? mask : computeMask(n, this.activeHidden(s), s.filters, s.appearance, columns, this.rank);
    const seen: SectionData[] = [];
    let firstSec: SectionData | undefined;
    for (const b of this.layout().boxes) {
      const id = ids[b.index];
      const sec = id === undefined ? undefined : this.loaded.get(id);
      const panel = id === undefined ? undefined : s.panels[this.index(id)];
      if (id === undefined || sec === undefined || panel === undefined || !b.visible) continue;
      const key = this.spaceKey(id);
      firstSec ??= sec;
      seen.push(sec);
      for (let i = 0; i < sec.n; i++) present[sec.rows[i] as number] = 1;
      this.renderer.setFlags(key, gatherFlags(mask, s.selection === null ? null : s.selection.words, sec.rows, FLAG_HIDDEN, FLAG_SELECTED));
      const coloring =
        this.genes.coloring(sec, this.tokens.pointNone) ??
        (group === undefined
          ? ({ kind: "none", color: this.tokens.pointNone } as const)
          : ({ kind: "cat", codes: this.codesOf(sec, group), colors: group.colors, hidden: s.hidden[group.name] ?? [] } as const));
      this.renderer.setOrder(key, this.genes.order(sec));
      const rect = { x: b.rect.x, y: b.rect.y - this.scrollTop, width: b.rect.width, height: b.rect.height };
      const cam = panel.camera;
      const scale = cam.kind === "2d" ? fitScale(sec.bounds, rect) * cam.zoom : 1;
      const spec: PanelSpec = {
        space: key,
        rect,
        camera: cam,
        coloring,
        size: Math.max(MIN_POINT, sec.pointSize * scale * s.appearance.pointSize),
        opacity: s.appearance.opacity,
        share: s.appearance.pct / 100,
      };
      const first = sec.images[0];
      const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
      const across = first === undefined ? 0 : first.levels[0].width * Math.hypot(first.affine[0], first.affine[1]) * scale * dpr;
      const layer = this.images.layer(sec, across);
      if (layer !== undefined) spec.image = layer;
      const over = this.overlays.layer(sec, shown, this.tokens);
      if (over !== undefined) spec.overlay = over;
      this.renderer.setPanel(panelId(id), spec);
      this.renderer.invalidate(panelId(id));
      now.add(panelId(id));
    }
    for (const old of this.drawn) if (!now.has(old)) this.renderer.removePanel(old);
    this.drawn = now;
    this.overlays.sync(seen);
    const inView = new Uint8Array(n);
    for (let i = 0; i < n; i++) inView[i] = shown[i] === 1 && present[i] === 1 ? 1 : 0;
    this.shown.value = countShown(inView);
    if (this.picker !== null) {
      for (const pid of now) {
        const sec = this.loaded.get(pid.slice(4));
        if (sec === undefined) continue;
        const skip = new Uint8Array(sec.n);
        for (let i = 0; i < sec.n; i++) skip[i] = shown[sec.rows[i] as number] === 1 ? 0 : 1;
        this.picker.setSkip(this.spaceKey(sec.id), skip);
      }
    }
    this.summarise(s.selection, inView);
    this.genes.mark(firstSec);
    const one = ids.length === 1 && this.genes.mode.value === "gene" ? (ids[0] ?? null) : null;
    this.moran.show(one, this.genes.gene.value);
    this.legend.value =
      group === undefined
        ? []
        : Array.from(legendCounts(group.column, inView), (count, i) => ({ label: group.levels[i] as string, color: group.colors[i] as string, count, hidden: (s.hidden[group.name] ?? []).includes(i) }));
  }

  private summarise(selection: Selection | null, shown: Uint8Array): void {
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
      if (name !== null && count > 0) {
        void loadGroup(this.dataset, this.manifest, name, this.state.value.palette[name]).then(
          (loaded) => {
            if (this.disposed || this.dataset.closed) return;
            this.groupData.set(name, loaded);
            this.push();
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

  report(): PageReport {
    return spatialReport(this);
  }
}
