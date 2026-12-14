// The Spatial page without a screen: one panel for each chosen section (a
// single one fills the canvas, several make a grid), a colouring shared by all,
// and the selection, filters and table that the Projection page has. A panel's
// coordinates and cells are read when it comes into view; a section the reader
// has not scrolled to is not read (SPT-002, SP-03). The single view may keep a
// part of its section (a sample, a ROI, a level of a column), draw the channels
// of an RGB colouring apart, and a grid may have a projection among its panels;
// each panel is named by a key (see `views.ts`).
import { computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { computeMask, countShown, randomRank } from "@cnx/derive";
import type { Columns } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { Bridge, PageReport, ProbeExport } from "@cnx/bridge";
import { capPanels, layoutPanels } from "@cnx/layout";
import type { Layout } from "@cnx/layout";
import type { OverlayLayer, PanelSpec, Renderer } from "@cnx/render";
import { FLAG_HIDDEN, FLAG_SELECTED } from "@cnx/render";
import { clearSelection, initialState, newPanel, setAppearance, setCamera, setSelection } from "@cnx/state";
import type { Appearance, ColorBy, Filter, Selection, ViewState } from "@cnx/state";
import { DEFAULT_TOKENS } from "@cnx/ui";
import type { LegendItem, Tokens } from "@cnx/ui";
import { CellCard } from "../projection/card";
import { ColumnReader } from "../projection/columnreader";
import { filterColumns, groupNames, initialChoice, loadGroup } from "../projection/data";
import type { FilterColumn, GroupData } from "../projection/data";
import { SelectionTable } from "../projection/table";
import type { PickerPort, RendererPort, Size, Tool } from "../projection/session";
import { spatialReport } from "./report";
import { gatherCodes, gatherFlags, loadSection, panelId, pointOf, sectionsOf } from "./data";
import type { SectionData } from "./data";
import { SpatialDecor } from "./decor";
import { SessionFilters } from "./filtering";
import { activeHidden, legendOf, pictureSpan, pointDiameter, SectionLooks } from "./looks";
import { Memo } from "./memo";
import { SectionGenes } from "./genes";
import type { Mode } from "./genes";
import { SectionImages } from "./images";
import type { ImagePort } from "./images";
import { SectionTiles } from "./tilepics";
import type { TilePort } from "./tilepics";
import { MoranShown } from "./moran";
import { SectionOverlays } from "./overlays";
import { CellOutlines } from "./outlines";
import { outlineCells } from "./outlinelayer";
import { SpatialPointer } from "./pointer";
import { SectionScope } from "./scope";
import { summariseSelection } from "./selection";
import type { Summary } from "./selection";
import { picturesOfRoi } from "./regions";
import { isEmbedding, viewOfPanel } from "./views";
import type { PanelDef, ViewDef } from "./views";
import { loadEmbedding, makeDefs } from "./panels";

export type SpatialRenderer = RendererPort & ImagePort & TilePort & Pick<Renderer, "removePanel"> & Partial<Pick<Renderer, "stats" | "device">>;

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
  /** The projections of two dimensions, that a grid may show beside its sections (SPT-004). */
  readonly projections: Array<{ id: string; name: string }>;
  readonly groups: string[];
  readonly n: number;
  readonly base: { pointSize: number; opacity: number };
  /** The sections that have a panel, in the order the reader chose them. */
  readonly chosen = signal<string[]>([]);
  /** The projection shown as a panel of the grid, or `null` (SPT-004). */
  readonly embedding = signal<string | null>(null);
  readonly columns = signal<number | "auto">("auto");
  readonly sync = signal(false);
  readonly legend = signal<LegendItem[]>([]);
  readonly shown = signal(0);
  readonly tool = signal<Tool>("lasso");
  readonly selected = signal(0);
  readonly composition = signal<Summary["composition"]>([]);
  readonly compositionColumn: string | null;
  readonly filterable: readonly FilterColumn[];
  readonly card: CellCard;
  readonly lastExport = signal<ProbeExport | null>(null);
  readonly effective = signal<Selection | null>(null);
  readonly table: SelectionTable;
  readonly images: SectionImages;
  /** The large tiled pictures on the panels in view: their layers, requests, controls and overview (VIV-19). */
  readonly tiles: SectionTiles;
  readonly overlays: SectionOverlays;
  /** The outlines of the cells: the one "Cells" switch of the page (VIV-16, VIV-19). */
  readonly outlines: CellOutlines;
  readonly genes: SectionGenes;
  /** Which part of a section the single view shows: a sample, a ROI, a split. */
  readonly scope: SectionScope;
  /** The group outlines and names, the ring round the points. */
  readonly decor = new SpatialDecor();
  /** What the author preset for a section and for a ROI of it (SPT-019). */
  readonly looks = new SectionLooks(this);
  private readonly memo = new Memo();
  /** The cells drawn at the last draw (for the cell a click on an outline means). */
  private shownRows: Uint8Array | null = null;
  private ringAt = "none|-1";
  readonly pointer: SpatialPointer;
  readonly moran: MoranShown;
  /** Said when panels are left out for want of graphics hardware or too many (SPT-006). */
  readonly notice = signal<string | null>(null);
  readonly showAll = signal(false);
  readonly uploads: string[] = [];
  readonly pointSize: ReadonlySignal<number>;
  /** The panel the reader last pointed at; the buttons of the toolbar and the picture settings act on it. */
  readonly focus = signal<string | null>(null);
  /** The panels, as the choices ask for them (before the cap on their number). */
  defs: PanelDef[] = [];

  /** The views that are read, by key. A whole section is a view whose key is its id. */
  readonly loaded = new Map<string, SectionData>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly wholes = new Map<string, Promise<SectionData>>();
  /** The sections as they are in the file, whatever view of them is drawn. */
  readonly bases = new Map<string, SectionData>();
  readonly groupData = new Map<string, GroupData>();
  private readonly filtering: SessionFilters;
  private readonly gathered = new Map<string, Uint8Array | Uint16Array>();
  readonly rank: Uint32Array;
  private size: Size = { width: 600, height: 400 };
  scrollTop = 0;
  private latest = 0;
  private disposed = false;
  private lastColumn: string | null = null;
  private drawn = new Set<string>();

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
    readonly renderer: SpatialRenderer,
    readonly picker: PickerPort | null = null,
    public tokens: Tokens = DEFAULT_TOKENS,
    bridge: Bridge | null = null,
  ) {
    this.sections = sectionsOf(manifest).map((s) => ({ id: s.id, name: s.name, n: s.n, images: s.images.map((i) => ({ id: i.id, label: i.label })) }));
    this.projections = manifest.projections.filter((p) => p.dims === 2).map((p) => ({ id: p.id, name: p.name }));
    this.groups = groupNames(manifest);
    this.filterable = filterColumns(manifest);
    this.n = manifest.n_cells;
    this.compositionColumn = this.groups.includes("cell_type") ? "cell_type" : null;
    this.base = { pointSize: manifest.defaults?.point_size ?? tokens.pointSize, opacity: manifest.defaults?.point_opacity ?? tokens.pointOpacity };
    this.rank = randomRank(manifest.n_cells, dataset.fingerprint);
    this.filtering = new SessionFilters(this, dataset, manifest);
    this.pointSize = computed(() => this.state.value.appearance.pointSize);
    this.images = new SectionImages(dataset, renderer, () => this.push());
    this.tiles = new SectionTiles(dataset, renderer, this.images, { live: () => !this.gone(), dpr: () => (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1) });
    const failed = (e: unknown): void => {
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    };
    const live = (): boolean => !this.disposed && !this.dataset.closed;
    this.overlays = new SectionOverlays(dataset, { changed: () => this.push(), failed, live });
    this.outlines = new CellOutlines(dataset, { changed: () => this.push(), failed, live });
    this.genes = new SectionGenes(dataset, sectionsOf(manifest).find((s) => s.expr_id != null)?.expr_id ?? "", {
      changed: () => this.recolor(),
      redraw: () => this.push(),
      failed,
      live,
      inView: () => this.inView(),
    });
    this.scope = new SectionScope(
      dataset,
      manifest,
      () => undefined,
      (e) => live() && failed(e),
    );
    this.moran = new MoranShown(bridge, dataset.fingerprint);
    this.decor.use(manifest.defaults?.display);
    this.pointer = new SpatialPointer(this);
    const reader = new ColumnReader(dataset, manifest);
    this.table = new SelectionTable({ dataset, manifest, reader, selection: () => this.effective.value, exported: (e) => (this.lastExport.value = e) });
    this.card = new CellCard({
      dataset,
      manifest,
      reader,
      colorColumn: () => this.colorColumn(),
      position: (row) => {
        const sec = this.pointer.cardSection;
        const i = sec === null ? -1 : pointOf(sec.rows, row);
        return sec === null || i < 0 ? null : [sec.xy[i * 2] as number, sec.xy[i * 2 + 1] as number];
      },
      axes: () => ["x", "y"],
    });
  }

  group(name: string): GroupData | undefined {
    return this.groupData.get(name) ?? this.scope.group(name);
  }

  /** The panel the toolbar acts on: the one last pointed at, else the first panel. */
  focusId(): string {
    const ids = this.panelSections();
    const f = this.focus.value;
    return f !== null && ids.includes(f) ? f : (ids[0] ?? "");
  }

  /** The data of a view once it is loaded. */
  section(id: string): SectionData | undefined {
    return this.loaded.get(viewOfPanel(id));
  }

  /** The panel a key names. */
  defOf(key: string): PanelDef | undefined {
    return this.defs.find((d) => d.key === key);
  }

  /** Opens on the author's choice: one section, or all of them as a grid. */
  async open(): Promise<void> {
    const choice = initialChoice(this.manifest);
    const grid = this.manifest.defaults?.display?.spatial_layout === "grid";
    const first = this.sections[0];
    const ids = first === undefined ? [] : grid ? this.sections.map((s) => s.id) : [first.id];
    this.lastColumn = choice.group;
    const s0 = initialState(this.dataset.fingerprint, "spatial", []);
    this.state.value = { ...setAppearance(s0, { opacity: this.base.opacity }), palette: this.state.value.palette };
    this.chosen.value = ids;
    this.genes.open().catch((e: unknown) => this.genes.fail(e));
    try {
      await this.scope.open();
      await this.settle(ids, true);
    } catch (e) {
      if (!this.disposed && !this.dataset.closed) {
        this.status.value = "error";
        this.error.value = e instanceof Error ? e.message : String(e);
      }
      return;
    }
    this.syncPanels();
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

  /** The keys of the panels that are drawn: those the choices ask for, less the ones left out for want of hardware. */
  panelSections(): string[] {
    const cap = capPanels(this.defs.length, this.hasGpu(), this.showAll.value);
    return this.defs.slice(0, cap.shown).map((d) => d.key);
  }

  layout(): Layout {
    const count = this.panelSections().length;
    const side = Math.min(this.size.width, this.size.height);
    const size = count <= 1 && this.decor.square.value ? { width: side, height: side } : this.size;
    return layoutPanels({ mode: count <= 1 ? "single" : "grid", count, columns: this.columns.value, aspect: 1, fit: count <= 1 ? "container" : "aspect", minWidth: 200 }, size, { top: this.scrollTop, height: size.height });
  }

  /** The section as the file has it, read once. */
  baseOf(id: string): Promise<SectionData> {
    let p = this.wholes.get(id);
    if (p === undefined) {
      p = loadSection(this.dataset, this.manifest, id, this.rank).then((sec) => {
        this.bases.set(id, sec);
        return sec;
      });
      this.wholes.set(id, p);
      p.catch(() => this.wholes.delete(id));
    }
    return p;
  }

  /** Whether the single view may show only a part of its section. */
  private scoped(): boolean {
    return this.scope.sample.value !== null || this.scope.group(this.scope.roiColumn) !== undefined || this.scope.splitColumn.value !== null;
  }

  /**
   * Makes ready what the panels of `ids` need to be named: when the single view may show a part of its section, the
   * section is read. A sample the section has no cells of takes the view to the first section that has some (when the
   * reader chose the sample), or the sample to the first the section has (when the reader chose the section).
   */
  private async settle(ids: string[], reset: boolean, follow: "sample" | "section" = "sample"): Promise<void> {
    if (ids.length !== 1 || !this.scoped()) return;
    let id = ids[0] as string;
    let base = await this.baseOf(id);
    const sample = this.scope.sample.value;
    if (sample !== null && !this.scope.hasSample(base, sample)) {
      if (follow === "section") {
        const mine = this.scope.samples.value.find((l) => this.scope.hasSample(base, l.code));
        this.scope.sample.value = mine === undefined ? null : mine.code;
      } else {
        for (const s of this.sections) {
          const b = await this.baseOf(s.id);
          if (this.scope.hasSample(b, sample)) {
            id = s.id;
            base = b;
            break;
          }
        }
        this.chosen.value = [id];
      }
    }
    this.scope.setRois(base, reset);
  }

  /** Chooses the sections that have a panel; the cameras of those that stay are kept. */
  async setSections(ids: readonly string[]): Promise<void> {
    const known = new Set(this.sections.map((s) => s.id));
    const next = ids.filter((id, i) => known.has(id) && ids.indexOf(id) === i);
    if (next.length === 0) return;
    this.chosen.value = next;
    this.scrollTop = 0;
    try {
      await this.settle(next, true, "section");
    } catch (e) {
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
      return;
    }
    this.syncPanels();
    this.load();
    this.push();
  }

  /** The panels the choices ask for, and the state of each. */
  private syncPanels(): void {
    const g = this.genes;
    const defs = makeDefs({
      ids: this.chosen.value,
      views: (id) => this.scope.views(id, this.bases.get(id)),
      embedding: this.embedding.value,
      projections: this.projections,
      sections: this.sections,
      channels: g.apart(),
      genes: g.channels.value,
    });
    this.defs = defs;
    const old = this.state.value.panels;
    const panels = defs.map((d) => {
      const kept = old.find((p) => p.space.kind === "section" && p.space.id === d.key);
      if (kept !== undefined) return setColored(kept, this.colorFor(d));
      const sec = this.loaded.get(d.view.key);
      return newPanel({ kind: "section", id: d.key }, this.colorFor(d), sec === undefined ? undefined : this.looks.home(sec));
    });
    this.state.value = { ...this.state.value, panels };
    this.notice.value = capPanels(defs.length, this.hasGpu(), this.showAll.value).notice;
    this.dropUnused(new Set(defs.map((d) => d.view.key)));
  }

  /** Takes a part of a section that no panel shows out of the renderer, so that choosing samples does not pile them up. */
  private dropUnused(keep: Set<string>): void {
    for (const [key, sec] of this.loaded) {
      if (keep.has(key) || (sec.base ?? sec.id) === sec.id) continue;
      this.loaded.delete(key);
      this.renderer.removeSpace(this.spaceKey(key));
      this.picker?.dropSpace(this.spaceKey(key));
    }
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
    this.notice.value = capPanels(this.defs.length, this.hasGpu(), on).notice;
    this.load();
    this.push();
  }

  // ---- the part of the section the single view shows (SPT-007 to SPT-009) ----

  /** Shows the cells of a sample; the view goes to the first section that has some when this one has none. */
  async setSample(code: number | null): Promise<void> {
    this.scope.sample.value = code;
    await this.rescope(true);
  }

  async setRoi(choice: "all" | "separate" | number): Promise<void> {
    this.scope.roi.value = choice;
    await this.rescope(false);
  }

  async setSplit(column: string | null): Promise<void> {
    if (column !== null) {
      try {
        await this.scope.ensure(column);
      } catch (e) {
        this.status.value = "error";
        this.error.value = e instanceof Error ? e.message : String(e);
        return;
      }
    }
    this.scope.splitColumn.value = column;
    await this.rescope(false);
  }

  private async rescope(reset: boolean): Promise<void> {
    try {
      await this.settle(this.chosen.value, reset);
    } catch (e) {
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
      return;
    }
    this.syncPanels();
    this.load();
    this.push();
  }

  /** Lays a projection beside the sections of a grid, or takes it away (SPT-004). */
  setEmbedding(id: string | null): void {
    this.embedding.value = id;
    this.syncPanels();
    this.load();
    this.push();
  }

  setLayout(layout: "merged" | "split"): void {
    this.genes.layout.value = layout;
    this.recolor();
  }

  /** Asks for the views that are in view and not yet read, in the order of the grid. */
  private load(): void {
    if (this.status.value !== "ready") return;
    const keys = this.panelSections();
    for (const b of this.layout().boxes) {
      const def = this.defOf(keys[b.index] ?? "");
      if (def === undefined || !b.visible) continue;
      const vk = def.view.key;
      if (this.loaded.has(vk) || this.loading.has(vk)) continue;
      this.loading.set(
        vk,
        this.read(def.view).then(
          (sec) => {
            this.loading.delete(vk);
            if (this.disposed || this.dataset.closed || !this.defs.some((d) => d.view.key === vk)) return;
            this.loaded.set(vk, sec);
            this.renderer.addSpace(this.spaceKey(vk), { xy: sec.xy, rank: sec.rank, bounds: sec.bounds, yDown: sec.yDown ?? true });
            this.picker?.setSpace({ id: this.spaceKey(vk), xy: sec.xy, z: null, rows: sec.rows, total: this.n, bounds: sec.bounds, yDown: sec.yDown ?? true });
            this.uploads.push(vk);
            this.startView(vk, sec);
            this.push();
          },
          (e: unknown) => {
            this.loading.delete(vk);
            if (this.disposed || this.dataset.closed) return;
            this.status.value = "error";
            this.error.value = e instanceof Error ? e.message : String(e);
          },
        ),
      );
    }
    this.genes.readInView();
  }

  /** The cells and coordinates of a view: a section, a part of one, or a projection. */
  private async read(view: ViewDef): Promise<SectionData> {
    if (isEmbedding(view.key)) return loadEmbedding(this.dataset, this.manifest, view.key.slice(1), view.label, this.rank, this.base.pointSize);
    const base = await this.baseOf(view.section);
    if (view.sample === null && view.roi === null && view.split === null) return base;
    const roiAware = this.scope.rois.value.length > 0;
    const sec = this.scope.cut(base, view, (roi, middle) => (roiAware && roi !== null ? picturesOfRoi(base.pictures, middle, this.scope.presetRoi(view, false)) : base.pictures));
    return sec;
  }

  /** The full view of a view, turned and flipped as the author preset (SPT-001), for every panel that shows it. */
  private startView(vk: string, sec: SectionData): void {
    let s = this.state.value;
    this.defs.forEach((d, i) => {
      if (d.view.key === vk) s = setCamera(s, i, this.looks.home(sec));
    });
    this.state.value = s;
  }

  async setColumn(name: string): Promise<void> {
    this.lastColumn = name;
    this.genes.mode.value = "groups";
    this.syncPanels();
    await this.refresh();
  }

  /** What a panel is coloured by, as the view state records it. */
  private colorFor(def: PanelDef | undefined): ColorBy {
    const g = this.genes;
    const expr = g.firstSpace;
    if (g.mode.value === "gene" && g.gene.value !== null) return { kind: "gene", gene: g.gene.value, expr };
    const c = g.channels.value;
    if (g.mode.value === "rgb" && def?.channel != null && c[def.channel] !== null) return { kind: "gene", gene: c[def.channel] as string, expr };
    if (g.mode.value === "rgb" && c[0] !== null && c[1] !== null && c[2] !== null) return { kind: "rgb", genes: [c[0], c[1], c[2]], expr };
    if (g.mode.value === "groups" && this.lastColumn !== null) return { kind: "meta", column: this.lastColumn };
    return { kind: "none" };
  }

  async setMode(mode: Mode): Promise<void> {
    if (mode === this.genes.mode.value) return;
    this.genes.mode.value = mode;
    this.syncPanels();
    if (mode === "groups") await this.refresh();
    else this.recolor();
  }

  /** The views that are read and in view, each once. */
  private inView(): SectionData[] {
    const keys = this.panelSections();
    const views = new Set<string>();
    for (const b of this.layout().boxes) if (b.visible) views.add(this.defOf(keys[b.index] ?? "")?.view.key ?? "");
    return [...views].flatMap((k) => this.loaded.get(k) ?? []);
  }

  private recolor(): void {
    this.syncPanels();
    this.load();
    this.push();
  }

  toggleLevel = (index: number): void => this.filtering.toggleLevel(index);
  isolateLevel = (index: number): void => this.filtering.isolateLevel(index);
  columnsMap = (): Columns => this.filtering.columnsMap();
  levelsOf = (column: string): readonly string[] => this.filtering.levelsOf(column);
  addFilter = (column: string): Promise<void> => this.filtering.addFilter(column);
  changeFilter = (filter: Filter): Promise<void> => this.filtering.changeFilter(filter);
  removeFilterOn = (column: string): void => this.filtering.removeFilterOn(column);
  usePalette = (palette: Readonly<Record<string, readonly string[]>>): void => this.filtering.usePalette(palette);

  colorColumn(): string | null {
    const by = this.state.value.panels[0]?.colorBy;
    return by !== undefined && by.kind === "meta" ? by.column : null;
  }

  setAppearance(patch: Partial<Appearance>): void {
    this.state.value = setAppearance(this.state.value, patch);
    this.push();
  }

  /** The page is gone, or the data set closed: what arrives is dropped. */
  gone(): boolean {
    return this.disposed || this.dataset.closed;
  }

  dispose(): void {
    this.disposed = true;
    this.latest++;
    this.images.dispose();
    this.tiles.dispose();
    this.overlays.dispose();
    this.outlines.dispose();
  }

  // ---- moving and zooming, the selection and the pointer: see `pointer.ts` ----

  index(key: string): number {
    return this.state.value.panels.findIndex((p) => p.space.kind === "section" && p.space.id === key);
  }

  panelAt = (x: number, y: number): ReturnType<SpatialPointer["panelAt"]> => this.pointer.panelAt(x, y);
  panPixels = (key: string, dx: number, dy: number): void => this.pointer.panPixels(key, dx, dy);
  zoom = (key: string, factor: number, px?: number, py?: number): void => this.pointer.zoom(key, factor, px, py);
  focusSelection = (key: string): void => this.pointer.focusSelection(key);
  resetView = (key: string): void => this.pointer.resetView(key, (sec) => this.looks.home(sec));

  select(result: Selection): void {
    this.state.value = setSelection(this.state.value, { n: result.n, words: result.words });
    this.push();
  }

  async lasso(key: string, polygon: Float32Array): Promise<void> {
    const r = await this.pointer.lasso(key, polygon);
    if (r !== null) this.select(r);
  }

  async box(key: string, box: { x0: number; y0: number; x1: number; y1: number }): Promise<void> {
    const r = await this.pointer.box(key, box);
    if (r !== null) this.select(r);
  }

  hoverAt = (x: number, y: number): Promise<void> => {
    const at = this.panelAt(x, y);
    this.tiles.pointer(at === null ? null : panelId(at.id), at?.x ?? 0, at?.y ?? 0);
    return this.pointer.hoverAt(x, y).then(() => this.ringsMoved());
  };
  clickAt = (x: number, y: number): Promise<void> => this.pointer.clickAt(x, y).then(() => this.ringsMoved());

  /** The card moved to another cell: the rings of the outlines follow, when outlines are on show. */
  private ringsMoved(): void {
    const v = this.card.view.value;
    const at = `${v.stage}|${v.stage === "none" ? -1 : v.row}`;
    if (at === this.ringAt) return;
    this.ringAt = at;
    if ([...this.outlines.drawn.values()].some((d) => d.status === "ready")) this.push();
  }

  /** The cell row of the outline under a pixel of a panel, or -1 (a click inside a polygon is that cell, VIV-404). */
  outlineAt(key: string, x: number, y: number): number {
    const sec = this.pointer.dataOf(key);
    const cam = this.pointer.cameraOf(key);
    const box = this.pointer.panelBox(key);
    if (sec === undefined || cam === null || box === null || this.shownRows === null) return -1;
    return this.outlines.hit({ sec, view: { camera: cam, bounds: sec.bounds, size: { width: box.width, height: box.height }, yDown: sec.yDown ?? true }, shown: this.shownRows }, x, y);
  }

  clearSelection(): void {
    this.state.value = clearSelection(this.state.value);
    this.push();
  }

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

  /** The renderer's id of the space of a panel (the channels of a view share one). */
  spaceKey(key: string): string {
    return `${this.dataset.fingerprint}:sec:${viewOfPanel(key)}`;
  }

  /** The codes of the colour column on the points of a view. */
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
    // the masks are made again only when what they depend on changed, not for a move of the camera
    const maskKey = JSON.stringify([activeHidden(s), s.filters, s.appearance.pct, this.groupData.size, this.filtering.numbers.size]);
    const { mask, shown } = this.memo.get("masks", [maskKey], () => {
      const all = computeMask(n, activeHidden(s), s.filters, { pct: 100 }, this.columnsMap(), this.rank);
      return { mask: all, shown: s.appearance.pct === 100 ? all : computeMask(n, activeHidden(s), s.filters, s.appearance, this.columnsMap(), this.rank) };
    });
    this.shownRows = shown;
    const keys = this.panelSections();
    const by = s.panels[0]?.colorBy;
    const group = by !== undefined && by.kind === "meta" ? this.groupData.get(by.column) : undefined;
    const [now, views, seen] = [new Set<string>(), new Set<string>(), [] as SectionData[]];
    let firstSec: SectionData | undefined;
    const single = this.chosen.value.length === 1;
    const signature = `${JSON.stringify(s.hidden[group?.name ?? ""] ?? [])}|${JSON.stringify(s.filters)}|${s.appearance.pct}`;
    this.tiles.begin();
    for (const b of this.layout().boxes) {
      const key = keys[b.index];
      const def = key === undefined ? undefined : this.defOf(key);
      const sec = def === undefined ? undefined : this.loaded.get(def.view.key);
      const panel = key === undefined ? undefined : s.panels[this.index(key)];
      if (key === undefined || def === undefined || sec === undefined || panel === undefined || !b.visible) continue;
      const space = this.spaceKey(key);
      firstSec ??= sec;
      if (!views.has(def.view.key)) {
        views.add(def.view.key);
        seen.push(sec);
        const words = s.selection === null ? null : s.selection.words;
        this.memo.get(`flags|${space}`, [mask, words, sec, this.renderer], () => this.renderer.setFlags(space, gatherFlags(mask, words, sec.rows, FLAG_HIDDEN, FLAG_SELECTED)));
        this.renderer.setOrder(space, this.genes.apart().length > 0 ? null : this.genes.order(sec));
      }
      const coloring =
        this.genes.coloring(sec, this.tokens.pointNone, def.channel) ??
        (group === undefined ? ({ kind: "none", color: this.tokens.pointNone } as const) : ({ kind: "cat", codes: this.codesOf(sec, group), colors: group.colors, hidden: s.hidden[group.name] ?? [] } as const));
      const rect = { x: b.rect.x, y: b.rect.y - this.scrollTop, width: b.rect.width, height: b.rect.height };
      const scale = this.pointer.scaleOf(key, sec);
      const px = pointDiameter(sec, scale, this.looks.pixels(def.view, sec), s.appearance.pointSize, this.decor.autoSize.value);
      const spec: PanelSpec = { space, rect, camera: panel.camera, coloring, size: px, opacity: this.looks.opacity(def.view, sec), share: s.appearance.pct / 100 };
      const layer = this.images.layer(sec, pictureSpan(sec, scale));
      if (layer !== undefined) spec.image = layer;
      const tiles = panel.camera.kind === "2d" ? this.tiles.forPanel(panelId(key), sec, rect, panel.camera, s.imageViews) : undefined;
      if (tiles !== undefined) spec.tiles = tiles;
      const lines = this.overlays.layer(sec, this.tokens);
      const polygons = single && def.channel === null ? this.decor.polygons(sec, group, shown, signature) : undefined;
      const cells = panel.camera.kind === "2d" ? outlineCells({ outlines: this.outlines, memo: this.memo, card: this.card, state: this.state }, panelId(key), sec, panel.camera, rect, shown, coloring) : undefined;
      if (lines !== undefined || polygons !== undefined || cells !== undefined) {
        const over: OverlayLayer = { ...lines };
        if (polygons !== undefined) over.polygons = polygons;
        if (cells !== undefined) over.cells = cells;
        spec.overlay = over;
      }
      const rim = this.decor.rim(this.images.isDark(sec), px);
      if (rim !== undefined) spec.rim = rim;
      this.renderer.setPanel(panelId(key), spec);
      this.renderer.invalidate(panelId(key));
      if (tiles !== undefined) this.tiles.overview(panelId(key), spec, this.tokens.surface);
      now.add(panelId(key));
    }
    this.tiles.end();
    for (const old of this.drawn) if (!now.has(old)) this.renderer.removePanel(old);
    this.drawn = now;
    this.overlays.sync(seen);
    const inView = this.memo.get("inview", [shown, ...seen], () => {
      const out = new Uint8Array(n);
      for (const sec of seen) for (let i = 0; i < sec.n; i++) out[sec.rows[i] as number] = shown[sec.rows[i] as number] as number;
      return out;
    });
    this.shown.value = this.memo.get("count", [inView], () => countShown(inView));
    const picker = this.picker;
    for (const vk of picker === null ? [] : views) {
      const sec = this.loaded.get(vk);
      if (sec === undefined || picker === null) continue;
      this.memo.get(`skip|${vk}`, [shown, sec, picker], () => {
        const skip = new Uint8Array(sec.n);
        for (let i = 0; i < sec.n; i++) skip[i] = shown[sec.rows[i] as number] === 1 ? 0 : 1;
        picker.setSkip(this.spaceKey(vk), skip);
      });
    }
    const result = summariseSelection({ dataset: this.dataset, manifest: this.manifest, groupData: this.groupData, palette: this.state.value.palette, compositionColumn: this.compositionColumn, colorColumn: this.colorColumn(), disposed: () => this.disposed || this.dataset.closed, again: () => this.push() }, s.selection, inView, this.effective.peek());
    this.selected.value = result.selected;
    this.composition.value = result.composition;
    if (result.effective !== this.effective.peek()) this.effective.value = result.effective;
    this.genes.mark(firstSec);
    const only = this.defs.length === 1 && this.genes.mode.value === "gene" ? this.defs[0] : undefined;
    this.moran.show(only === undefined ? null : only.view.section, this.genes.gene.value, only === undefined ? [] : this.scope.only(only.view));
    this.legend.value = legendOf(group, inView, s.hidden[group?.name ?? ""] ?? []);
  }

  report(): PageReport {
    return spatialReport(this);
  }
}

/** The panel with the colouring `by`, the same panel when it already has it. */
function setColored<T extends { colorBy: ColorBy }>(panel: T, by: ColorBy): T {
  return JSON.stringify(panel.colorBy) === JSON.stringify(by) ? panel : { ...panel, colorBy: by };
}
