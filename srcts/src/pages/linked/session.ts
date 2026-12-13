// The Linked views page without a screen: several panels, each a projection or
// a section, drawn on one canvas, with one colouring, one set of filters and
// hidden levels, and one selection shared by all (LNK-001 to LNK-014,
// LNK-032, LNK-041 to LNK-044). The selection is of cells, so what is chosen
// in one panel is marked in every other panel at once; R is not asked.
import { computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { levelColors, randomRank } from "@cnx/derive";
import type { Column, Columns, NumericColumn } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { PageReport, ProbeExport } from "@cnx/bridge";
import { SUPERSEDED } from "@cnx/interact";
import type { Box } from "@cnx/interact";
import { capPanels } from "@cnx/layout";
import type { Coloring, PanelSpec, Renderer } from "@cnx/render";
import {
  clearSelection,
  initialState,
  newPanel,
  orbit,
  pan3,
  panBy,
  removeFilter,
  setAppearance,
  setCamera,
  setColorBy,
  setFilter,
  setHidden,
  setSelection,
  sphereOf,
  toggleHidden,
  zoomAt,
  zoomAt3,
} from "@cnx/state";
import type { Appearance, Camera, ColorBy, Filter, Selection, SpaceRef, ViewState } from "@cnx/state";
import { DEFAULT_TOKENS } from "@cnx/ui";
import type { LegendItem, Tokens } from "@cnx/ui";
import { CellCard } from "../projection/card";
import { ColumnReader } from "../projection/columnreader";
import { filterColumns, groupNames, initialChoice, loadGroup, loadNumeric } from "../projection/data";
import type { FilterColumn, GroupData } from "../projection/data";
import { SelectionTable } from "../projection/table";
import type { CompositionRow, PickerPort, RendererPort, Size, Tool } from "../projection/session";
import { pointOf, sectionsOf } from "../spatial/data";
import { SectionGenes } from "../spatial/genes";
import type { Mode } from "../spatial/genes";
import { SectionImages } from "../spatial/images";
import type { ImagePort } from "../spatial/images";
import { arrange } from "./arrange";
import type { Arranged, Box as PanelBox } from "./arrange";
import { colourChoices, GENE_CHOICE, LinkedColour, RGB_CHOICE } from "./color";
import type { ColourChoice } from "./color";
import { isClip } from "./range";
import type { Clip } from "./range";
import { homeCamera, identityRows, loadLinkedSpace, panelKey, sameSpace, spaceKey } from "./space";
import type { LinkedSpace } from "./space";
import { activeHidden, coloringOf, derive, draw, highlightIn } from "./paint";
import { focusSelection, unfocus } from "./focus";
import { linkedReport } from "./report";

const HOVER_RADIUS = 8;

export type LinkedRenderer = RendererPort & ImagePort & Pick<Renderer, "removePanel"> & Partial<Pick<Renderer, "stats" | "device">>;

export interface SectionInfo {
  id: string;
  name: string;
  n: number;
  images: { id: string; label: string }[];
}

/** What the last data change worked out, and the drawing reads. */
export interface Drawn {
  /** One byte per cell: not hidden and not filtered. */
  mask: Uint8Array;
  /** The same, and within the share of cells shown. */
  shown: Uint8Array;
  /** Shown, and in some panel that is drawn. */
  inView: Uint8Array;
}

export class LinkedSession {
  readonly state = signal<ViewState>(initialState("", "linked_views"));
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly error = signal<string | null>(null);
  readonly projections: { id: string; name: string; dims: number }[];
  readonly sections: SectionInfo[];
  readonly choices: ColourChoice[];
  readonly n: number;
  readonly base: { pointSize: number; opacity: number };
  /** Panels per row; `auto` fits as many as the width allows (LNK-004). */
  readonly columns = signal<number | "auto">("auto");
  /** The panel that is enlarged while the others are a strip of small ones (LNK-005). */
  readonly enlarged = signal<SpaceRef | null>(null);
  /** How far the strip of small panels is scrolled to the left, and the grid down, in pixels. */
  readonly stripLeft = signal(0);
  scrollTop = 0;
  readonly showAll = signal(false);
  /** The cell the pointer is on in one panel is marked in the others (LNK-033). */
  readonly crossHighlight = signal(true);
  /** The cell the pointer is on, or -1. */
  readonly hovered = signal(-1);
  /** Where the selection was made: the name of a panel. */
  readonly source = signal<string | null>(null);
  /** All panels are zoomed to the selection (LNK-044). */
  readonly focused = signal(false);
  readonly legend = signal<LegendItem[]>([]);
  /** What the colour bar of a continuous colouring shows. */
  readonly bar = signal<{ label: string; min: number; max: number; clipped: boolean } | null>(null);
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
  readonly images: SectionImages;
  readonly genes: SectionGenes;
  readonly colour: LinkedColour;
  readonly notice = signal<string | null>(null);
  /** The section the reader last pointed at; the picture settings act on it. */
  readonly focus = signal<string | null>(null);
  /** The sections that have a panel, in the order the panels are in (for the picture settings). */
  readonly chosen: ReadonlySignal<string[]>;
  readonly pointSize: ReadonlySignal<number>;
  readonly reader: ColumnReader;

  readonly loaded = new Map<string, LinkedSpace>();
  readonly groupData = new Map<string, GroupData>();
  private readonly loading = new Map<string, Promise<void>>();
  private readonly numbers = new Map<string, NumericColumn>();
  readonly gathered = new Map<string, Uint8Array | Uint16Array>();
  readonly rank: Uint32Array;
  private ident: Uint32Array | null = null;
  size: Size = { width: 600, height: 400 };
  drawn: Drawn | null = null;
  private latest = 0;
  disposed = false;
  private lastColumn: string | null = null;
  shownPanelIds = new Set<string>();
  /** The panels whose camera is already set, by the author or by the reader (a restored view keeps its cameras). */
  readonly homed = new Set<string>();
  /** The cameras before the focus on the selection, by panel id. */
  beforeFocus: Map<string, Camera> | null = null;
  cardSpace: LinkedSpace | null = null;
  readonly marks = new Map<string, { row: number; layer: NonNullable<PanelSpec["overlay"]> }>();
  /** The panel the pointer is in; its own cell is not marked in it. */
  panelUnderPointer: SpaceRef | null = null;
  private readonly firstExpr: string;

  constructor(
    readonly dataset: Dataset,
    readonly manifest: Manifest,
    readonly renderer: LinkedRenderer,
    readonly picker: PickerPort | null = null,
    public tokens: Tokens = DEFAULT_TOKENS,
  ) {
    this.projections = manifest.projections.map((p) => ({ id: p.id, name: p.name, dims: p.dims }));
    this.sections = sectionsOf(manifest).map((s) => ({ id: s.id, name: s.name, n: s.n, images: s.images.map((i) => ({ id: i.id, label: i.label })) }));
    this.choices = colourChoices(manifest);
    this.filterable = filterColumns(manifest);
    this.n = manifest.n_cells;
    this.compositionColumn = groupNames(manifest).includes("cell_type") ? "cell_type" : null;
    this.base = { pointSize: manifest.defaults?.point_size ?? tokens.pointSize, opacity: manifest.defaults?.point_opacity ?? tokens.pointOpacity };
    this.rank = randomRank(manifest.n_cells, dataset.fingerprint);
    this.pointSize = computed(() => this.base.pointSize * this.state.value.appearance.pointSize);
    this.chosen = computed(() => this.state.value.panels.filter((p) => p.space.kind === "section").map((p) => p.space.id));
    const clipDefault = manifest.defaults?.display?.color_clip;
    this.colour = new LinkedColour(dataset, manifest);
    if (isClip(clipDefault)) this.colour.clip.value = clipDefault;
    this.firstExpr = sectionsOf(manifest).find((s) => s.expr_id != null)?.expr_id ?? manifest.expression[0]?.id ?? "";
    this.images = new SectionImages(dataset, renderer, () => this.push());
    this.genes = new SectionGenes(dataset, this.firstExpr, {
      changed: () => this.recolor(),
      redraw: () => this.push(),
      failed: (e) => this.fail(e),
      live: () => !this.disposed && !this.dataset.closed,
      inView: () => this.inView().map((s) => s.data),
    });
    this.reader = new ColumnReader(dataset, manifest);
    this.table = new SelectionTable({ dataset, manifest, reader: this.reader, selection: () => this.effective.value, exported: (e) => (this.lastExport.value = e) });
    this.card = new CellCard({
      dataset,
      manifest,
      reader: this.reader,
      colorColumn: () => this.colorColumn(),
      position: (row) => {
        const sp = this.cardSpace;
        const i = sp === null ? -1 : this.pointIndex(sp, row);
        return sp === null || i < 0 ? null : sp.z === null ? [sp.data.xy[i * 2] as number, sp.data.xy[i * 2 + 1] as number] : [sp.data.xy[i * 2] as number, sp.data.xy[i * 2 + 1] as number, sp.z[i] as number];
      },
      axes: () => (this.cardSpace?.ref.kind === "projection" ? (this.projectionAxes(this.cardSpace.ref.id) ?? ["x", "y"]) : ["x", "y"]),
    });
  }

  get fingerprint(): string {
    return this.dataset.fingerprint;
  }

  private fail(e: unknown): void {
    if (this.disposed || this.dataset.closed) return;
    this.status.value = "error";
    this.error.value = e instanceof Error ? e.message : String(e);
  }

  private projectionAxes(id: string): readonly string[] | undefined {
    return this.manifest.projections.find((p) => p.id === id)?.axes;
  }

  group(name: string): GroupData | undefined {
    return this.groupData.get(name);
  }

  /** The section the picture settings act on: the one last pointed at, else the first section panel. */
  focusId(): string {
    const ids = this.chosen.value;
    const f = this.focus.value;
    return f !== null && ids.includes(f) ? f : (ids[0] ?? "");
  }

  /** The data of a section once it is read (for the picture settings). */
  section(id: string): LinkedSpace["data"] | undefined {
    return this.loaded.get(spaceKey(this.dataset.fingerprint, { kind: "section", id }))?.data;
  }

  /** The name of a space as the panel is titled. */
  nameOf(ref: SpaceRef): string {
    return ref.kind === "projection" ? (this.projections.find((p) => p.id === ref.id)?.name ?? ref.id) : (this.sections.find((s) => s.id === ref.id)?.name ?? ref.id);
  }

  /** The projection and section a data set opens on: the author's projection and the first section, in the colour the author chose. */
  async open(): Promise<void> {
    const choice = initialChoice(this.manifest);
    const first = this.sections[0];
    const refs: SpaceRef[] = [{ kind: "projection", id: choice.projection }, ...(first === undefined ? [] : [{ kind: "section" as const, id: first.id }])];
    this.lastColumn = choice.group;
    const color: ColorBy = choice.group === null ? { kind: "none" } : { kind: "meta", column: choice.group };
    const s0 = initialState(this.dataset.fingerprint, "linked_views", refs.map((r) => newPanel(r, color)));
    this.state.value = { ...setAppearance(s0, { opacity: this.base.opacity }), palette: this.state.value.palette };
    this.genes.open().catch((e: unknown) => this.genes.fail(e));
    await this.refresh();
  }

  setTokens(tokens: Tokens): void {
    this.tokens = tokens;
    this.marks.clear();
    this.push();
  }

  resize(size: Size): void {
    this.size = size;
    this.load();
    this.push();
  }

  scroll(top: number): void {
    this.scrollTop = top;
    this.load();
    this.push();
  }

  // ---- which panels, how laid out (LNK-001, LNK-002, LNK-004 to LNK-006) ----

  private hasGpu(): boolean {
    return !(this.renderer.device?.software ?? false);
  }

  /** The panels that are drawn: all that were chosen, less the ones left out for want of hardware. */
  shownPanels(): SpaceRef[] {
    const cap = capPanels(this.state.value.panels.length, this.hasGpu(), this.showAll.value);
    return this.state.value.panels.slice(0, cap.shown).map((p) => p.space);
  }

  arranged(): Arranged {
    const refs = this.shownPanels();
    const e = this.enlarged.value;
    const at = e === null ? -1 : refs.findIndex((r) => sameSpace(r, e));
    return arrange({ count: refs.length, columns: this.columns.value, enlarged: at < 0 ? null : at, size: this.size, scrollTop: this.scrollTop, stripLeft: this.stripLeft.value });
  }

  /** The panel at a canvas pixel: the space, the pixel inside the panel and its size. */
  panelAt(x: number, y: number): { ref: SpaceRef; x: number; y: number; size: Size; thumb: boolean } | null {
    const refs = this.shownPanels();
    for (const b of this.arranged().boxes) {
      const ref = refs[b.index];
      if (ref === undefined || !b.visible) continue;
      const r = b.rect;
      if (x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return { ref, x: x - r.x, y: y - r.y, size: { width: r.width, height: r.height }, thumb: b.thumb };
    }
    return null;
  }

  private boxOf(ref: SpaceRef): PanelBox | undefined {
    const k = this.shownPanels().findIndex((r) => sameSpace(r, ref));
    return k < 0 ? undefined : this.arranged().boxes[k];
  }

  /** Chooses the spaces that have a panel; the cameras of those that stay are kept (LNK-001, LNK-002). */
  async setPanels(refs: readonly SpaceRef[]): Promise<void> {
    const known = (r: SpaceRef): boolean => (r.kind === "projection" ? this.projections.some((p) => p.id === r.id) : this.sections.some((s) => s.id === r.id));
    const next = refs.filter((r, i) => known(r) && refs.findIndex((o) => sameSpace(o, r)) === i);
    if (next.length === 0) return;
    const old = this.state.value;
    const color = old.panels[0]?.colorBy ?? ({ kind: "none" } as const);
    const panels = next.map((r) => {
      const kept = old.panels.find((p) => sameSpace(p.space, r));
      if (kept !== undefined) return kept;
      const sp = this.loaded.get(spaceKey(this.dataset.fingerprint, r));
      if (sp === undefined) this.homed.delete(panelKey(r));
      return newPanel(r, color, sp === undefined ? undefined : homeCamera(sp));
    });
    this.state.value = { ...old, panels };
    const e = this.enlarged.value;
    if (e !== null && !next.some((r) => sameSpace(r, e))) this.enlarged.value = null;
    this.scrollTop = 0;
    this.notice.value = capPanels(next.length, this.hasGpu(), this.showAll.value).notice;
    this.load();
    this.push();
  }

  setColumns(columns: number | "auto"): void {
    this.columns.value = columns;
    this.scrollTop = 0;
    this.load();
    this.push();
  }

  /** Enlarges a panel, or goes back to the overview with `null` (LNK-005). The selection is not touched. */
  enlarge(ref: SpaceRef | null): void {
    this.enlarged.value = ref !== null && this.state.value.panels.length >= 2 ? ref : null;
    this.stripLeft.value = 0;
    this.load();
    this.push();
  }

  scrollStrip(left: number): void {
    const room = Math.max(0, this.arranged().stripWidth - this.size.width);
    this.stripLeft.value = Math.min(room, Math.max(0, left));
    this.load();
    this.push();
  }

  setShowAll(on: boolean): void {
    this.showAll.value = on;
    this.notice.value = capPanels(this.state.value.panels.length, this.hasGpu(), on).notice;
    this.load();
    this.push();
  }

  setCrossHighlight(on: boolean): void {
    this.crossHighlight.value = on;
    if (!on) this.hovered.value = -1;
    this.redraw();
  }

  // ---- reading what the panels in view need ----

  inView(): LinkedSpace[] {
    const refs = this.shownPanels();
    const out: LinkedSpace[] = [];
    for (const b of this.arranged().boxes) {
      const ref = refs[b.index];
      const sp = ref === undefined ? undefined : this.loaded.get(spaceKey(this.dataset.fingerprint, ref));
      if (sp !== undefined && b.visible) out.push(sp);
    }
    return out;
  }

  /** Asks for the spaces of the panels that are in view and not yet read. */
  private load(): void {
    if (this.status.value !== "ready") return;
    const refs = this.shownPanels();
    for (const b of this.arranged().boxes) {
      const ref = refs[b.index];
      if (ref === undefined || !b.visible) continue;
      const key = spaceKey(this.dataset.fingerprint, ref);
      if (this.loaded.has(key) || this.loading.has(key)) continue;
      this.loading.set(
        key,
        loadLinkedSpace(this.dataset, this.manifest, ref, () => (this.ident ??= identityRows(this.n)), this.rank).then(
          (sp) => {
            this.loading.delete(key);
            if (this.disposed || this.dataset.closed) return;
            this.loaded.set(key, sp);
            this.renderer.addSpace(key, { xy: sp.data.xy, rank: sp.data.rank, bounds: sp.data.bounds, yDown: !sp.identity, ...(sp.z === null ? {} : { z: sp.z }) });
            this.picker?.setSpace({ id: key, xy: sp.data.xy, z: sp.z, rows: sp.identity ? null : sp.data.rows, total: this.n, bounds: sp.data.bounds, yDown: !sp.identity });
            this.startView(sp);
            this.push();
          },
          (e: unknown) => {
            this.loading.delete(key);
            this.fail(e);
          },
        ),
      );
    }
    this.genes.readInView();
    this.loadRanges();
  }

  /** A space that arrived starts at its full view, unless its camera was set already (a restored view). */
  private startView(sp: LinkedSpace): void {
    const id = panelKey(sp.ref);
    const i = this.index(sp.ref);
    if (i < 0 || this.homed.has(id)) return;
    this.homed.add(id);
    this.state.value = setCamera(this.state.value, i, homeCamera(sp));
  }

  index(ref: SpaceRef): number {
    return this.state.value.panels.findIndex((p) => sameSpace(p.space, ref));
  }

  /** The point of a cell in a space, or -1 when the space has none for it. */
  pointIndex(sp: LinkedSpace, row: number): number {
    return sp.identity ? row : pointOf(sp.data.rows, row);
  }

  // ---- colour, hidden levels, filters ----

  isNumeric(column: string): boolean {
    return this.manifest.meta.some((m) => m.name === column && m.kind === "numeric");
  }

  /** What the panels are coloured by, as the view state records it. */
  colorBy(): ColorBy {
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

  /** The column the panels are coloured by when it is a column. */
  colorColumn(): string | null {
    const by = this.state.value.panels[0]?.colorBy;
    return by !== undefined && by.kind === "meta" ? by.column : null;
  }

  /** The column when it is a category: the levels can be hidden (CT-12). */
  categoryColumn(): string | null {
    const c = this.colorColumn();
    return c !== null && !this.isNumeric(c) ? c : null;
  }

  /** The choice of the colour menu. */
  async setChoice(value: string): Promise<void> {
    if (value === GENE_CHOICE) return this.setMode("gene");
    if (value === RGB_CHOICE) return this.setMode("rgb");
    if (!this.choices.some((c) => c.value === value && c.disabled !== true)) return;
    this.lastColumn = value;
    this.genes.mode.value = "groups";
    this.applyColor();
    await this.refresh();
  }

  async setMode(mode: Mode): Promise<void> {
    if (mode === this.genes.mode.value) return;
    this.genes.mode.value = mode;
    this.applyColor();
    if (mode === "groups") await this.refresh();
    else this.recolor();
  }

  private recolor(): void {
    this.applyColor();
    this.load();
    this.push();
  }

  setClip(clip: Clip): void {
    this.colour.clip.value = clip;
    this.push();
  }

  /** The gene ranges the colouring needs are read, and the picture is drawn again with them. */
  private loadRanges(): void {
    const by = this.colorBy();
    if (by.kind !== "gene") return;
    for (const sp of this.inView()) {
      const expr = sp.data.exprId;
      if (this.colour.geneRange(expr, by.gene) !== undefined) continue;
      void this.colour.loadGene(expr, by.gene).then(
        () => {
          if (!this.disposed && !this.dataset.closed) this.push();
        },
        (e: unknown) => this.fail(e),
      );
    }
  }

  toggleLevel(index: number): void {
    const column = this.categoryColumn();
    if (column === null) return;
    this.state.value = toggleHidden(this.state.value, column, index);
    this.push();
  }

  isolateLevel(index: number): void {
    const column = this.categoryColumn();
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

  /** Reads the column a filter is on, and then puts the filter in force, so that it is never in force before its values are here. */
  async keep(filter: Filter): Promise<void> {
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

  setAppearance(patch: Partial<Appearance>): void {
    this.state.value = setAppearance(this.state.value, patch);
    this.push();
  }

  dispose(): void {
    this.disposed = true;
    this.latest++;
    this.images.dispose();
  }

  // ---- moving and zooming, by the panel under the pointer (LNK-044, PRJ-131) ----

  private cameraOf(ref: SpaceRef): Camera | undefined {
    return this.state.value.panels[this.index(ref)]?.camera;
  }

  spaceOf(ref: SpaceRef): LinkedSpace | undefined {
    return this.loaded.get(spaceKey(this.dataset.fingerprint, ref));
  }

  /** A camera moved: only the panels are drawn again, what is counted and flagged does not change. */
  redraw(): void {
    if (this.status.value === "ready") draw(this);
  }

  private move(ref: SpaceRef, camera: Camera): void {
    const i = this.index(ref);
    if (i < 0) return;
    this.state.value = setCamera(this.state.value, i, camera);
    this.redraw();
  }

  sizeOf(ref: SpaceRef): Size {
    const r = this.boxOf(ref)?.rect;
    return r === undefined ? this.size : { width: r.width, height: r.height };
  }

  panPixels(ref: SpaceRef, dx: number, dy: number): void {
    const cam = this.cameraOf(ref);
    const sp = this.spaceOf(ref);
    if (cam === undefined || sp === undefined) return;
    if (cam.kind === "2d") this.move(ref, panBy(cam, sp.data.bounds, this.sizeOf(ref), !sp.identity, dx, dy));
    else if (sp.z !== null) this.move(ref, pan3(cam, sphereOf(sp.data.xy, sp.z), this.sizeOf(ref), dx, dy));
  }

  rotatePixels(ref: SpaceRef, dx: number, dy: number): void {
    const cam = this.cameraOf(ref);
    if (cam !== undefined && cam.kind === "3d") this.move(ref, orbit(cam, dx, dy));
  }

  zoom(ref: SpaceRef, factor: number, px?: number, py?: number): void {
    const cam = this.cameraOf(ref);
    const sp = this.spaceOf(ref);
    if (cam === undefined || sp === undefined) return;
    const size = this.sizeOf(ref);
    const x = px ?? size.width / 2;
    const y = py ?? size.height / 2;
    if (cam.kind === "2d") this.move(ref, zoomAt(cam, sp.data.bounds, size, !sp.identity, x, y, factor));
    else if (sp.z !== null) this.move(ref, zoomAt3(cam, sphereOf(sp.data.xy, sp.z), size, x, y, factor));
  }

  resetView(ref: SpaceRef): void {
    const sp = this.spaceOf(ref);
    if (sp !== undefined) this.move(ref, homeCamera(sp));
  }

  /** Zooms every flat panel to the cells selected in it; again, back to what the cameras were; clearing the selection also goes back (LNK-044). */
  focusSelection(): void {
    focusSelection(this);
  }

  // ---- the selection: cells, not panel coordinates (LNK-041, SPT-C-02) ----

  private take(result: Selection, ref: SpaceRef): void {
    if (this.beforeFocus !== null) unfocus(this);
    this.source.value = this.nameOf(ref);
    this.state.value = setSelection(this.state.value, { n: result.n, words: result.words });
    this.push();
  }

  /** Where a pick can be made: the panel is big, flat, and its coordinates are here (CT-06); `null` when it cannot. */
  private pickContext(ref: SpaceRef): { picker: PickerPort; key: string; view: { camera: Camera; size: Size } } | null {
    const cam = this.cameraOf(ref);
    const box = this.boxOf(ref);
    const sp = this.spaceOf(ref);
    if (this.picker === null || cam === undefined || cam.kind !== "2d" || box === undefined || box.thumb || sp === undefined || this.status.value !== "ready") return null;
    return { picker: this.picker, key: sp.key, view: { camera: cam, size: { width: box.rect.width, height: box.rect.height } } };
  }

  async lasso(ref: SpaceRef, polygon: Float32Array): Promise<void> {
    const at = this.pickContext(ref);
    if (at !== null) this.take(await at.picker.lasso(at.key, at.view, polygon), ref);
  }

  async box(ref: SpaceRef, box: Box): Promise<void> {
    const at = this.pickContext(ref);
    if (at !== null) this.take(await at.picker.box(at.key, at.view, box), ref);
  }

  private async cellAt(ref: SpaceRef, x: number, y: number): Promise<number> {
    const at = this.pickContext(ref);
    if (at === null || at.picker.hover === undefined) return -1;
    const row = await at.picker.hover(at.key, at.view, x, y, HOVER_RADIUS);
    return row === SUPERSEDED ? Number.NaN : row;
  }

  /** The pointer moved over the canvas: the card of the cell under it, and the cell marked in the other panels (LNK-033). */
  async hoverAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null || p.thumb) return;
    this.cardSpace = this.spaceOf(p.ref) ?? null;
    const row = await this.cellAt(p.ref, p.x, p.y);
    if (Number.isNaN(row)) return;
    const b = this.boxOf(p.ref);
    this.panelUnderPointer = p.ref;
    if (this.crossHighlight.value && this.hovered.value !== row) {
      this.hovered.value = row;
      this.redraw();
    }
    if (b !== undefined) await this.card.hover(row, b.rect.x + p.x, b.rect.y + p.y);
  }

  leave(): void {
    this.card.leave();
    this.panelUnderPointer = null;
    if (this.hovered.value !== -1) {
      this.hovered.value = -1;
      this.redraw();
    }
  }

  /** A click on a small panel enlarges it; on a cell it selects the cell and keeps its card; on nothing it closes the card. */
  async clickAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null) return;
    if (p.thumb) return this.enlarge(p.ref);
    this.focus.value = p.ref.kind === "section" ? p.ref.id : this.focus.value;
    this.cardSpace = this.spaceOf(p.ref) ?? null;
    const row = await this.cellAt(p.ref, p.x, p.y);
    if (Number.isNaN(row)) return;
    if (row < 0) {
      this.card.close();
      return;
    }
    const words = new Uint32Array(Math.ceil(this.n / 32));
    words[row >>> 5] = (1 << (row & 31)) >>> 0;
    this.take({ n: this.n, words }, p.ref);
    const b = this.boxOf(p.ref);
    if (b !== undefined) await this.card.pin(row, b.rect.x + p.x, b.rect.y + p.y);
  }

  clearSelection(): void {
    if (this.beforeFocus !== null) unfocus(this);
    this.source.value = null;
    this.state.value = clearSelection(this.state.value);
    this.push();
  }

  /** Replaces the selection (a restored view, or a table of selected cells); the focus is dropped. */
  setSelectionFrom(selection: Selection | null, source: string | null): void {
    if (this.beforeFocus !== null) unfocus(this);
    this.source.value = source;
    this.state.value = setSelection(this.state.value, selection);
    this.push();
  }

  // ---- the first draw and the redraws ----

  /** Reads what the colour column needs, then draws. A newer ask makes an older one give up. */
  async refresh(): Promise<void> {
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      const column = this.colorColumn();
      if (column !== null && this.isNumeric(column)) {
        await this.colour.load(column);
      } else if (column !== null && !this.groupData.has(column)) {
        const group = await loadGroup(this.dataset, this.manifest, column, this.state.value.palette[column]);
        if (ticket === this.latest && !this.disposed && !this.dataset.closed) this.groupData.set(group.name, group);
      }
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "ready";
      this.error.value = null;
      this.load();
      this.push();
    } catch (e) {
      if (ticket !== this.latest) return;
      this.fail(e);
    }
  }

  /** The hidden levels that count now: those of the category the points are coloured by (CT-12). */
  activeHidden(s: ViewState): Record<string, number[]> {
    return activeHidden(this, s);
  }

  /** How the points of a space are coloured now. */
  coloringOf(sp: LinkedSpace, s: ViewState = this.state.value): Coloring {
    return coloringOf(this, sp, s);
  }

  /** Tells the renderer the state, and works out what the legend, the counts and the selection say. */
  push(): void {
    if (this.status.value !== "ready") return;
    derive(this);
    draw(this);
  }

  /** The cell the pointer is on in a panel is marked in the others: its row if this panel has a point for it. */
  highlightIn(ref: SpaceRef): number[] {
    return highlightIn(this, ref);
  }

  report(): PageReport {
    return linkedReport(this);
  }
}
