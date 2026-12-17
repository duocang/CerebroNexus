// The session of the Gene expression page (EXP-001 to EXP-025): a projection
// coloured by the expression of genes. One gene colours with its values; several
// colour with their mean, or get a panel each, or three of them are the red,
// green and blue channels. The values of a gene come from its chunk, once; the
// largest value of a gene comes from the gene index, so the colour scale is
// known before any cell is read. The cells can be filtered and selected, and the
// charts under the picture (summary.ts) are made from the same values.
import { computed, signal } from "@preact/signals";
import type { Bridge, PageReport } from "@cnx/bridge";
import type { Dataset } from "@cnx/dataset";
import { randomRank } from "@cnx/derive";
import type { GeneIndex, Manifest } from "@cnx/protocol";
import { gpuReport } from "@cnx/render";
import type { PanelSpec, Renderer } from "@cnx/render";
import { defaultCamera3dFor, fitCamera, fitScale, orbit, pan3, panBy, selectedRows, sphereOf, zoomAt, zoomAt3 } from "@cnx/state";
import type { Camera, Filter } from "@cnx/state";
import type { Tokens } from "@cnx/ui";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { shownNumber } from "../projection/columnreader";
import { groupNames } from "../projection/data";
import type { SpaceData } from "../projection/data";
import { loadAnySpace, spaceChoices } from "../projection/trajectoryspace";
import type { SpaceChoice } from "../projection/trajectoryspace";
import type { PickerPort } from "../projection/session";
import { GroupPanels } from "./split";
import { CellTools } from "./cells";
import { colorOfRows, probePanelsOf, RAMP, uniqueNames } from "./drawn";
import type { Drawn, ExprColumn } from "./drawn";
import { GeneNames } from "./genes";
import { previewOf } from "./preview";
import type { Preview } from "./preview";
import { CHANNEL_COLORS } from "./summary";
import type { Series } from "./summary";
import { colorsFor, ExpressionSummary, GENE_PARTS } from "./summarysession";
import { ascendingOrder, denseValues, maxValue, meanValues } from "./values";

export { RAMP };

export type RendererPort = Pick<Renderer, "addSpace" | "removeSpace" | "setFlags" | "setOrder" | "setPanel" | "removePanel" | "invalidate"> & Partial<Pick<Renderer, "stats" | "device" | "release">>;

/** Most genes that can have a panel each (EXP-012). */
export const MOST_FACETS = 9;
/** From this many genes the mean is made by R (spec 9.3). */
export const DERIVE_FROM = 10;
/** What the legend says while no gene is chosen. */
export const NO_GENE = "No gene chosen";
export const FACET_NOTICE = "Showing mean expression: Separate panels supports 2–9 genes in a 2D projection.";

export type Channels = [string | null, string | null, string | null];
export type Layout = "merged" | "split";
export type Scale = "shared" | "own";
/** The "Display mode" of the page: the mean of the genes, a panel for each gene, or the red, green and blue channels. */
export type DisplayMode = "combined" | "separate" | "rgb";

/** The size of a point in pixels and how see-through it is, before the reader moves them. */
export const POINT_SIZE = 3;
export const POINT_OPACITY = 0.85;

export interface Size {
  width: number;
  height: number;
}

/** How long the pointer rests on a gene of the list before its card is made, so that sweeping over the list reads nothing (EXP-005). */
export const PREVIEW_DELAY_MS = 150;

const PANEL_PREFIX = "expr";

export class ExpressionSession {
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly error = signal<string | null>(null);
  readonly projections: { id: string; name: string; dims: number }[];
  /** What the Projection drop-down lists: the projections, then the trajectories (FP-13). */
  readonly choices: SpaceChoice[];
  readonly projection = signal("");
  /** The genes chosen, in the data set's spelling. */
  readonly genes = signal<string[]>([]);
  /** Names that were typed and are not in the data set. */
  readonly missing = signal<string[]>([]);
  /** The user asked for a panel for each gene. */
  readonly facets = signal(false);
  readonly scale = signal<Scale>("shared");
  readonly rgbOn = signal(false);
  readonly channels = signal<Channels>([null, null, null]);
  readonly layout = signal<Layout>("merged");
  /** The points with the highest values are drawn last, on top (EXP-017). */
  readonly topFirst = signal(true);
  readonly notice = signal<string | null>(null);
  /** How the points are drawn (Settings, Appearance). */
  readonly pointSize = signal(POINT_SIZE);
  readonly opacity = signal(POINT_OPACITY);
  /** Every panel is a square, as large as the room of the panel allows. */
  readonly square = signal(false);
  /** What is drawn, for the colour bars and the labels. */
  readonly drawn = signal<ReadonlyArray<{ label: string; genes: string[]; range: [number, number]; rect: PanelSpec["rect"] }>>([]);
  /** The display mode the choices make (a panel for each gene is the choice only when the genes are not RGB). */
  readonly displayMode = computed<DisplayMode>(() => (this.rgbOn.value ? "rgb" : this.facets.value ? "separate" : "combined"));
  readonly names = signal<GeneNames | null>(null);
  readonly camera = signal<Camera | null>(null);
  /** The card of a gene of the list that is not chosen, once it is made (EXP-005). */
  readonly preview = signal<Preview | null>(null);
  /** The filters, the selection, the card of a cell and the table (EXP-C-11 to EXP-C-13). */
  readonly tools: CellTools;
  /** The charts under the picture (EXP-021 to EXP-023). */
  readonly summary: ExpressionSummary;
  readonly filterable: CellTools["filterable"];
  readonly state: CellTools["state"];
  readonly card: CellTools["card"];
  readonly table: CellTools["table"];
  readonly effective: CellTools["effective"];

  private space: SpaceData | null = null;
  private index: GeneIndex | null = null;
  private spaceId = "";
  private space_key = "";
  // Orders belong to immutable expression columns. Do not retain the
  // columns themselves, or more than 16 MiB of derived index arrays.
  private orders = new WeakMap<Float32Array, { max: number; order: Uint32Array }>();
  private orderBytes = 0;
  // Every entry is one dense Float32 column. Gene indices and mean keys
  // have distinct types, so both can share the same per-session LRU budget.
  private readonly dense = new Map<number | string, Promise<Float32Array>>();
  readonly legendGroups = signal<{ label: string; color: string }[]>([]);
  readonly splitBy = signal("");
  readonly border = signal(false);
  readonly groups = new GroupPanels();
  every = false;
  software = false;

  setBorder(value: boolean): void {
    this.border.value = value;
    this.pushAll();
  }

  private rows: Drawn[] = [];
  private size: Size = { width: 600, height: 400 };
  private ticket = 0;
  private disposed = false;
  private panelIds: string[] = [];
  private readonly rank: Uint32Array;
  private readonly spaceName: string;
  /** The columns of expression of what is drawn, for the card, the table and the charts. */
  private exprColumns: ExprColumn[] = [];
  private palette: Readonly<Record<string, readonly string[]>> = {};
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private previewTicket = 0;

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
    private readonly renderer: RendererPort,
    private tokens: Tokens = DEFAULT_TOKENS,
    private readonly bridge: Bridge | null = null,
    private readonly picker: PickerPort | null = null,
  ) {
    this.projections = manifest.projections.map((p) => ({ id: p.id, name: p.name, dims: p.dims }));
    this.choices = spaceChoices(manifest);
    this.rank = randomRank(manifest.n_cells, dataset.fingerprint);
    this.spaceName = manifest.expression[0]?.id ?? "";
    const text = (c: ExprColumn, row: number): string => shownNumber(c.values[row] as number);
    this.tools = new CellTools(
      {
        dataset,
        manifest,
        renderer,
        picker,
        rank: this.rank,
        panelKey: (index) => this.rows[index]?.facet?.key,
        applyGroups: (flags) => this.groups.apply(flags, this.renderer, this.picker),
        space: () => (this.space === null ? null : { key: this.space_key, data: this.space }),
        view: () => (this.camera.value === null ? null : { camera: this.camera.value, panels: this.rows.map((r) => r.rect) }),
        panelIds: () => this.panelIds,
        changed: (what) => {
          // a selection dims the cells that are not in it
          if (what === "selection") this.pushAll();
          else if (this.splitBy.value && this.status.value === "ready") void this.render();
          this.summary.refresh(what === "mask" ? undefined : ["selected", "variable"]);
        },
        extra: {
          names: () => this.exprColumns.map((c) => c.name),
          text: (name, row) => {
            const c = this.exprColumns.find((x) => x.name === name);
            return c === undefined ? "" : text(c, row);
          },
          recipe: () => ({ space: this.spaceName, columns: Object.fromEntries(this.exprColumns.map((c) => [c.name, c.genes])) }),
          card: (row) => this.exprColumns.map((c): [string, string] => [c.name, text(c, row)]),
        },
      },
      manifest.n_cells,
    );
    this.filterable = this.tools.filterable;
    this.state = this.tools.state;
    this.card = this.tools.card;
    this.table = this.tools.table;
    this.effective = this.tools.effective;
    const groups = groupNames(manifest);
    const first = [manifest.defaults?.color_by, manifest.groups.main_group, "cell_type"].find((c): c is string => typeof c === "string" && groups.includes(c)) ?? groups[0] ?? null;
    this.summary = new ExpressionSummary(
      {
        n: manifest.n_cells,
        ramp: RAMP,
        series: (): Series[] => this.exprColumns.map((c) => ({ label: c.label, values: c.values, color: c.color })),
        barGenes: () => (this.rgbOn.value ? [...new Set(this.channels.value.filter((g): g is string => g !== null))] : [...this.genes.value]),
        indexMean: (gene) => this.index?.mean[this.geneNumber(gene)] ?? 0,
        record: (gene) => this.dataset.geneRecord(this.spaceName, this.geneNumber(gene)),
        mask: () => this.tools.mask,
        drawn: () => this.tools.shown.value,
        selection: () => this.tools.effective.value,
        group: (column) => this.tools.reader.group(column),
        variable: async (name) => {
          const reader = this.tools.reader;
          const meta = this.manifest.meta.find((m) => m.name === name);
          return meta?.kind === "numeric" ? { kind: "numeric", name, values: (await reader.number(name)).values } : { kind: "categorical", name, group: await reader.group(name) };
        },
        colors: (g) => {
          const meta = this.manifest.meta.find((m) => m.name === g.name);
          return colorsFor(g, meta?.kind === "categorical" ? meta.colors : null, this.palette[g.name]);
        },
      },
      groups,
      first,
      manifest.meta.map((m) => m.name),
    );
  }

  // ---- what the filter rows of the Projection page ask of a page ----

  levelsOf(column: string): readonly string[] {
    return this.tools.levelsOf(column);
  }

  addFilter(column: string): Promise<void> {
    return this.tools.addFilter(column);
  }

  changeFilter(filter: Filter): Promise<void> {
    return this.tools.changeFilter(filter);
  }

  removeFilterOn(column: string): void {
    this.tools.removeFilterOn(column);
  }

  /** The colours the reader chose on the colour page: the violins by group take them. */
  usePalette(palette: Readonly<Record<string, readonly string[]>>): void {
    this.palette = palette;
    this.summary.refresh(["group"]);
  }

  get n(): number {
    return this.manifest.n_cells;
  }

  async open(): Promise<void> {
    try {
      const first = this.projections[0];
      if (first === undefined) throw new Error("this data set has no projection");
      this.tools.open(this.dataset.fingerprint, this.manifest.defaults?.display?.cell_percent);
      const wanted = this.manifest.defaults?.projection;
      this.projection.value = this.projections.find((p) => p.name === wanted)?.id ?? first.id;
      const [names, index] = await Promise.all([this.dataset.geneNames(this.spaceName), this.dataset.geneIndex(this.spaceName)]);
      if (this.disposed) return;
      this.names.value = new GeneNames(names);
      this.index = index;
      await this.setProjection(this.projection.value);
    } catch (e) {
      this.fail(e);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.ticket++;
    if (this.previewTimer !== null) clearTimeout(this.previewTimer);
    this.groups.clear(this.renderer, this.picker);
    this.dense.clear();
    this.orders = new WeakMap();
    this.orderBytes = 0;
    this.releaseUnused([]);
    this.tools.dispose();
    this.summary.dispose();
  }

  private fail(e: unknown): void {
    if (this.disposed || this.dataset.closed) return;
    this.status.value = "error";
    this.error.value = e instanceof Error ? e.message : String(e);
  }

  setTokens(tokens: Tokens): void {
    this.tokens = tokens;
    void this.render();
  }

  resize(size: Size): void {
    this.size = size;
    void this.render();
  }

  // ---- the choices ----

  async setProjection(id: string): Promise<void> {
    const ticket = ++this.ticket;
    this.projection.value = id;
    this.status.value = "loading";
    try {
      const space = await loadAnySpace(this.dataset, this.manifest, id);
      if (ticket !== this.ticket || this.disposed) return;
      if (this.space !== null) {
        this.groups.clear(this.renderer, this.picker);
        this.renderer.removeSpace(this.space_key);
        this.picker?.dropSpace(this.space_key);
      }
      this.space = space;
      this.spaceId = id;
      this.space_key = `${this.dataset.fingerprint}:${id}:expr`;
      this.renderer.addSpace(this.space_key, { xy: space.xy, rank: this.rank, bounds: space.bounds, yDown: false, ...(space.z === null ? {} : { z: space.z }) });
      this.picker?.setSpace({ id: this.space_key, xy: space.xy, z: space.z, rows: null, total: this.n, bounds: space.bounds, yDown: false });
      // the filters and the selection belong to the cells, so they are told to the new space as they are
      this.tools.apply();
      this.camera.value = space.z === null ? fitCamera(space.bounds) : defaultCamera3dFor(sphereOf(space.xy, space.z));
      this.status.value = "ready";
      this.error.value = null;
      await this.render();
    } catch (e) {
      this.fail(e);
    }
  }

  /** Puts genes typed or pasted in the list; the names the data set does not have are told, the rest are chosen. */
  async addText(text: string): Promise<void> {
    const names = this.names.value;
    if (names === null) return;
    const { found, missing } = names.parse(text);
    this.missing.value = missing;
    const have = new Set(this.genes.value);
    const add = found.map((i) => names.names[i] as string).filter((g) => !have.has(g));
    if (add.length > 0) await this.setGenes([...this.genes.value, ...add]);
  }

  async setGenes(genes: readonly string[]): Promise<void> {
    this.genes.value = [...genes];
    if (this.preview.value !== null && genes.includes(this.preview.value.gene)) this.preview.value = null;
    await this.render();
  }

  async removeGene(gene: string): Promise<void> {
    await this.setGenes(this.genes.value.filter((g) => g !== gene));
  }

  async setFacets(on: boolean): Promise<void> {
    this.facets.value = on;
    await this.render();
  }

  /** The display mode as the old page's drop-down has it; RGB keeps the choice of panels for when it is left. */
  async setDisplayMode(mode: DisplayMode): Promise<void> {
    if (mode === "rgb") return this.setRgb(true);
    if (this.rgbOn.value) {
      this.facets.value = mode === "separate";
      return this.setRgb(false);
    }
    return this.setFacets(mode === "separate");
  }

  async setAppearance(patch: { pointSize?: number; opacity?: number; square?: boolean; pct?: number }): Promise<void> {
    if (patch.pointSize !== undefined) this.pointSize.value = patch.pointSize;
    if (patch.opacity !== undefined) this.opacity.value = patch.opacity;
    if (patch.pct !== undefined) this.tools.setPct(patch.pct);
    if (patch.square !== undefined && patch.square !== this.square.value) {
      this.square.value = patch.square;
      await this.render();
      return;
    }
    this.pushAll();
  }

  async setScale(scale: Scale): Promise<void> {
    this.scale.value = scale;
    await this.render();
  }

  /** Turns the RGB colouring on or off. Going in fills the channels from the first genes of the list that are not set yet; going out adds the genes of the channels to the list (EXP-016). */
  async setRgb(on: boolean): Promise<void> {
    if (on === this.rgbOn.value) return;
    this.preview.value = null;
    if (on) {
      const list = this.genes.value;
      this.channels.value = [list[0] ?? null, list[1] ?? null, list[2] ?? null];
    } else {
      const have = new Set(this.genes.value);
      const extra = this.channels.value.filter((g): g is string => g !== null && !have.has(g));
      this.genes.value = [...this.genes.value, ...extra.filter((g, i, a) => a.indexOf(g) === i)];
    }
    this.rgbOn.value = on;
    await this.render();
  }

  /** Sets one channel to a gene (spelled as typed), or to nothing. A name the data set does not have is told and the channel is left as it was. */
  async setChannel(i: 0 | 1 | 2, text: string | null): Promise<void> {
    const next: Channels = [...this.channels.value];
    if (text === null || text.trim() === "") next[i] = null;
    else {
      const names = this.names.value;
      const at = names?.find(text) ?? -1;
      if (names === null || at < 0) {
        this.missing.value = [text.trim()];
        return;
      }
      next[i] = names.names[at] as string;
      this.missing.value = [];
    }
    this.channels.value = next;
    await this.render();
  }

  async setLayout(layout: Layout): Promise<void> {
    this.layout.value = layout;
    await this.render();
  }

  async setTopFirst(on: boolean): Promise<void> {
    this.topFirst.value = on;
    await this.render();
  }

  // ---- the values ----

  private geneNumber(gene: string): number {
    const at = this.names.value?.find(gene) ?? -1;
    if (at < 0) throw new Error(`the data set has no gene ${gene}`);
    return at;
  }

  private drawOrder(values: Float32Array, max: number): Uint32Array {
    const hit = this.orders.get(values);
    if (hit && hit.max === max) return hit.order;
    const order = ascendingOrder(values, max);
    const budget = 16 * 1024 * 1024;
    if (order.byteLength <= budget) {
      if (this.orderBytes + order.byteLength > budget) {
        this.orders = new WeakMap();
        this.orderBytes = 0;
      }
      this.orders.set(values, { max, order });
      this.orderBytes += order.byteLength;
    }
    return order;
  }

  private cached(key: number | string, load: () => Promise<Float32Array>): Promise<Float32Array> {
    const hit = this.dense.get(key);
    const value = hit ?? load();
    this.dense.delete(key);
    this.dense.set(key, value);
    const limit = Math.min(16, Math.floor((64 * 1024 * 1024) / (this.n * Float32Array.BYTES_PER_ELEMENT)));
    if (this.dense.size > limit) this.dense.delete(this.dense.keys().next().value!);
    if (!hit) value.catch(() => {
      if (this.dense.get(key) === value) this.dense.delete(key);
    });
    return value;
  }

  column(gene: string): Promise<Float32Array> {
    const at = this.geneNumber(gene);
    return this.cached(at, () => this.dataset.geneRecord(this.spaceName, at).then((r) => denseValues(r, this.n)));
  }

  /** The largest value of a gene, from the index; no cell is read. */
  geneMax(gene: string): number {
    return this.index?.max[this.geneNumber(gene)] ?? 0;
  }

  /** The mean of the genes in every cell: here for up to 9, from R for 10 and more (spec 9.3). */
  async meanOf(genes: readonly string[]): Promise<Float32Array> {
    if (genes.length === 1) return this.column(genes[0] as string);
    const local = async () => meanValues(await Promise.all(genes.map((g) => this.column(g))), this.n);
    // Keep local means in the existing byte-limited LRU. The exact input
    // order matters for floating-point sums, including repeated genes.
    if (genes.length < DERIVE_FROM) return this.cached("local:" + JSON.stringify(genes), local);
    if (this.bridge === null) return local();
    const key = [...new Set(genes)].sort().join("\u0001");
    const bridge = this.bridge;
    return this.cached("derived:" + key, async () => {
      const res = await bridge.derive({ fingerprint: this.dataset.fingerprint, kind: "expr_mean", params: { genes: [...genes], space: this.spaceName } });
      if (typeof res.url !== "string") throw new Error("R answered without a file");
      return await this.dataset.file(new URL(res.url, document.baseURI).href, "f32") as Float32Array;
    });
  }

  private releaseUnused(next: readonly Drawn[]): void {
    const arrays = (rows: readonly Drawn[]) => new Set(rows.flatMap(({ coloring: c }) =>
      c.kind === "num" ? [c.values] : c.kind === "rgb" ? [...c.values] : []));
    const retained = arrays(next);
    for (const column of arrays(this.rows)) if (!retained.has(column)) this.renderer.release?.(column);
  }

  // ---- what is drawn ----

  private mode(): "none" | "mean" | "facets" | "rgb" {
    if (this.rgbOn.value) return this.channels.value.some((c) => c !== null) ? "rgb" : "none";
    const k = this.genes.value.length;
    if (k === 0) return "none";
    if (this.facets.value && k >= 2) return "facets";
    return "mean";
  }

  private grid(k: number): PanelSpec["rect"][] {
    const cols = k <= 3 ? k : Math.ceil(Math.sqrt(k));
    const rows = Math.ceil(k / cols);
    const w = this.size.width / cols;
    const h = this.size.height / rows;
    if (this.square.value) {
      // a square in the middle of the room of each panel
      const side = Math.min(w, h);
      return Array.from({ length: k }, (_, i) => ({ x: (i % cols) * w + (w - side) / 2, y: Math.floor(i / cols) * h + (h - side) / 2, width: side, height: side }));
    }
    return Array.from({ length: k }, (_, i) => ({ x: (i % cols) * w, y: Math.floor(i / cols) * h, width: w, height: h }));
  }

  /** The size of one panel, which moving and zooming are measured in. */
  private panelSize(): Size {
    const r = this.rows[0]?.rect;
    return r === undefined ? this.size : { width: r.width, height: r.height };
  }

  async render(): Promise<void> {
    const ticket = ++this.ticket;
    const space = this.space;
    if (space === null || this.status.value === "error" || this.camera.value === null) return;
    try {
      let mode = this.mode();
      let notice: string | null = null;
      if (mode === "facets" && (space.z !== null || this.genes.value.length > MOST_FACETS)) {
        notice = FACET_NOTICE;
        mode = "mean";
      }
      const plain = this.tokens.pointNone;
      let rows: Drawn[] = [];
      const columns: ExprColumn[] = [];
      const genes = this.genes.value;
      if (mode === "none") {
        rows.push({ id: `${PANEL_PREFIX}0`, label: "", genes: [], rect: this.grid(1)[0] as PanelSpec["rect"], coloring: { kind: "none", color: plain }, range: [0, 0], values: null, order: null });
      } else if (mode === "mean") {
        const values = await this.meanOf(genes);
        const max = genes.length === 1 ? this.geneMax(genes[0] as string) : maxValue(values);
        columns.push({ name: genes.length === 1 ? (genes[0] as string) : `Mean of ${genes.length} genes`, label: genes.length === 1 ? (genes[0] as string) : `Mean expression (${genes.length} genes)`, genes: [...genes], values, color: null });
        rows.push({ id: `${PANEL_PREFIX}0`, label: genes.length === 1 ? (genes[0] as string) : `Mean of ${genes.length} genes`, genes: [...genes], rect: this.grid(1)[0] as PanelSpec["rect"], coloring: { kind: "num", values, ramp: RAMP, min: 0, max }, range: [0, max], values, order: null });
      } else if (mode === "facets") {
        const cols = await Promise.all(genes.map((g) => this.column(g)));
        const shared = Math.max(...genes.map((g) => this.geneMax(g)));
        const rects = this.grid(genes.length);
        genes.forEach((g, i) => {
          columns.push({ name: g, label: g, genes: [g], values: cols[i] as Float32Array, color: null });
          const max = this.scale.value === "shared" ? shared : this.geneMax(g);
          rows.push({ id: `${PANEL_PREFIX}${i}`, label: g, genes: [g], rect: rects[i] as PanelSpec["rect"], coloring: { kind: "num", values: cols[i] as Float32Array, ramp: RAMP, min: 0, max }, range: [0, max], values: cols[i] as Float32Array, order: null });
        });
      } else {
        const chs = this.channels.value;
        const zero = new Float32Array(this.n);
        const cols = await Promise.all(chs.map((g) => (g === null ? Promise.resolve(zero) : this.column(g))));
        const maxes = chs.map((g) => (g === null ? 0 : this.geneMax(g))) as [number, number, number];
        const split = this.layout.value === "split";
        ([0, 1, 2] as const).forEach((i) => {
          const g = chs[i];
          if (g !== null) columns.push({ name: g, label: `${["R", "G", "B"][i]} · ${g}`, genes: [g], values: cols[i] as Float32Array, color: CHANNEL_COLORS[i] });
        });
        if (!split) {
          rows.push({ id: `${PANEL_PREFIX}0`, label: "RGB", genes: chs.filter((g): g is string => g !== null), rect: this.grid(1)[0] as PanelSpec["rect"], coloring: { kind: "rgb", values: [cols[0] as Float32Array, cols[1] as Float32Array, cols[2] as Float32Array], max: maxes }, range: [0, Math.max(...maxes)], values: null, order: null });
        } else {
          const set = ([0, 1, 2] as const).filter((i) => chs[i] !== null);
          const rects = this.grid(set.length);
          set.forEach((i, k) => {
            const only: [Float32Array, Float32Array, Float32Array] = [zero, zero, zero];
            only[i] = cols[i] as Float32Array;
            const m: [number, number, number] = [1, 1, 1];
            m[i] = maxes[i];
            rows.push({ id: `${PANEL_PREFIX}${k}`, label: `${["R", "G", "B"][i]}: ${chs[i]}`, genes: [chs[i] as string], rect: rects[k] as PanelSpec["rect"], coloring: { kind: "rgb", values: only, max: m }, range: [0, maxes[i]], values: null, order: null });
          });
        }
      }
      if (ticket !== this.ticket || this.disposed) return;
      // the highest values on top: a draw order for each panel that has one value per cell
      for (const r of rows) r.order = this.topFirst.value && r.values !== null ? this.drawOrder(r.values, r.range[1]) : null;
      const by = this.splitBy.value;
      const group = by ? await this.tools.reader.group(by) : null;
      if (ticket !== this.ticket || this.disposed || !this.space) return;
      const filter = this.state.value.filters.find((f) => f.column === by);
      const panels = this.groups.make(rows, group, this.space, this.space_key, this.rank, this.renderer, this.picker, this.software, this.every, filter?.kind === "categorical" ? filter.levels : null);
      rows = panels.rows;
      this.legendGroups.value = group ? this.groups.legend(group) : [];
      notice = panels.notice ?? notice;
      const rects = this.grid(rows.length);
      rows.forEach((row, i) => { row.rect = rects[i]!; });
      this.releaseUnused(rows);
      this.rows = rows;
      this.notice.value = notice;
      this.drawn.value = rows.map((r) => ({ label: r.label, genes: r.genes, range: r.range, rect: r.rect }));
      // the names the card and the table give the columns of expression are not those of the metadata (EXP-024)
      const names = uniqueNames(columns.map((c) => c.name), new Set(this.manifest.meta.map((m) => m.name)));
      this.exprColumns = columns.map((c, i) => ({ ...c, name: names[i] as string }));
      this.pushAll();
      this.table.syncExtra();
      this.summary.refresh(GENE_PARTS);
    } catch (e) {
      if (ticket === this.ticket) this.fail(e);
    }
  }

  private pushAll(): void {
    const camera = this.camera.value;
    if (camera === null || this.status.value !== "ready" && this.status.value !== "loading") return;
    for (const old of this.panelIds) if (!this.rows.some((r) => r.id === old)) this.renderer.removePanel(old);
    this.panelIds = this.rows.map((r) => r.id);
    // the order belongs to the space, so the first panel's order is the one used; several panels with different orders draw in the first's
    this.renderer.setOrder(this.space_key, this.rows[0]?.order ?? null);
    for (const r of this.rows) {
      this.renderer.setPanel(r.id, { space: r.facet?.key ?? this.space_key, border: this.border.value, rect: r.rect, camera, coloring: r.coloring, size: this.pointSize.value, opacity: this.opacity.value, share: this.tools.state.value.appearance.pct / 100, dimUnselected: this.tools.state.value.selection !== null, ...(this.space?.trajectory?.overlay != null ? { overlay: this.space.trajectory.overlay } : {}) });
      this.renderer.invalidate(r.id);
    }
  }

  // ---- moving and zooming; every panel has the same camera (EXP-012) ----

  private move(camera: Camera): void {
    this.camera.value = camera;
    this.pushAll();
  }

  panPixels(dx: number, dy: number): void {
    const cam = this.camera.value;
    const sp = this.space;
    if (cam === null || sp === null) return;
    if (cam.kind === "2d") this.move(panBy(cam, sp.bounds, this.panelSize(), false, dx, dy));
    else if (sp.z !== null) this.move(pan3(cam, sphereOf(sp.xy, sp.z), this.panelSize(), dx, dy));
  }

  rotatePixels(dx: number, dy: number): void {
    const cam = this.camera.value;
    if (cam !== null && cam.kind === "3d") this.move(orbit(cam, dx, dy));
  }

  zoom(factor: number): void {
    const cam = this.camera.value;
    const sp = this.space;
    if (cam === null || sp === null) return;
    const s = this.panelSize();
    if (cam.kind === "2d") this.move(zoomAt(cam, sp.bounds, s, false, s.width / 2, s.height / 2, factor));
    else if (sp.z !== null) this.move(zoomAt3(cam, sphereOf(sp.xy, sp.z), s, s.width / 2, s.height / 2, factor));
  }

  /** Zooms the picture to the cells that are selected (2D only). */
  focusSelection(): void {
    const sel = this.tools.effective.value;
    const cam = this.camera.value;
    const sp = this.space;
    if (sel === null || cam === null || cam.kind !== "2d" || sp === null) return;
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
    const room = this.panelSize();
    const zoom = (Math.min(room.width / Math.max(x1 - x0, 1e-9), room.height / Math.max(y1 - y0, 1e-9)) * 0.9) / fitScale(sp.bounds, room);
    this.move({ ...cam, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: Math.min(Math.max(zoom, 0.1), 1e5) });
  }

  resetView(): void {
    const sp = this.space;
    if (sp === null) return;
    this.move(sp.z === null ? fitCamera(sp.bounds) : defaultCamera3dFor(sphereOf(sp.xy, sp.z)));
  }

  /** The projection or trajectory on show, once it is read. */
  currentSpace(): SpaceData | null {
    return this.space;
  }

  get threeD(): boolean {
    return this.space?.z !== null && this.space !== null;
  }

  // ---- the card of a gene of the list (EXP-005) ----

  /** The pointer is on a gene of the list, or has left it (`null`): the card of a gene that is not chosen. Nothing of the picture changes. */
  hoverGene(gene: string | null): void {
    if (this.previewTimer !== null) clearTimeout(this.previewTimer);
    this.previewTimer = null;
    const ticket = ++this.previewTicket;
    const chosen = gene !== null && (this.genes.value.includes(gene) || (this.rgbOn.value && this.channels.value.includes(gene)));
    if (gene === null || chosen) {
      this.preview.value = null;
      return;
    }
    this.previewTimer = setTimeout(() => void this.makePreview(gene, ticket), PREVIEW_DELAY_MS);
  }

  private async makePreview(gene: string, ticket: number): Promise<void> {
    try {
      const record = await this.dataset.geneRecord(this.spaceName, this.geneNumber(gene));
      if (ticket !== this.previewTicket || this.disposed) return;
      this.preview.value = previewOf(gene, record, this.tools.mask, this.tools.shown.value);
    } catch {
      // a card that cannot be made is not shown; the list still works
      if (ticket === this.previewTicket) this.preview.value = null;
    }
  }

  // ---- what the probe may ask ----

  report(): PageReport {
    const t = this.tools;
    return {
      page: "gene_expression",
      panels: () =>
        probePanelsOf(this.rows, { space: this.space, spaceId: this.spaceId, camera: this.camera.value, status: this.status.value, n: this.n, shown: t.shown.value, selected: t.selected.value, drawCount: this.renderer.stats?.panelDraws ?? 0 }),
      legend: () => (this.rows.length > 0 && this.rows.every((r) => r.coloring.kind === "none") ? [{ panel: 0, items: [{ label: NO_GENE, color: this.tokens.pointNone, count: this.n, hidden: false }] }] : []),
      selection: () => t.selectionReport(),
      filters: () => t.filtersReport(),
      statusLine: () => (this.status.value === "ready" ? { shown: t.shown.value, total: this.n } : null),
      errors: () => [this.error.value, this.summary.error.value].filter((e): e is string => e !== null),
      gpu: () => gpuReport(this.renderer),
      coords: (_panel, rows) => {
        const sp = this.space;
        if (sp === null) return [];
        return rows.map((r) => (sp.z === null ? [sp.xy[r * 2] as number, sp.xy[r * 2 + 1] as number] : [sp.xy[r * 2] as number, sp.xy[r * 2 + 1] as number, sp.z[r] as number]));
      },
      drawnRows: () => t.drawnRows(),
      summary: () => ({ total: t.selected.value, composition: [] }),
      card: () => t.card.report(),
      lastExport: () => t.lastExport.value,
      table: () => t.table.report(),
      tableCells: (rows) => t.table.cells(rows),
      colorOf: (panel, rows) => colorOfRows(this.rows[panel], rows, this.tokens.pointNone),
      drawOrder: (panel, k) => {
        const order = this.rows[panel]?.order;
        return Array.from({ length: Math.min(k, this.n) }, (_, i) => (order === null || order === undefined ? i : (order[i] as number)));
      },
      controls: () => ({
        projection: this.projection.value,
        genes: [...this.genes.value],
        missing: [...this.missing.value],
        facets: this.facets.value,
        scale: this.scale.value,
        rgb: this.rgbOn.value ? [...this.channels.value] : null,
        layout: this.layout.value,
        topFirst: this.topFirst.value,
        notice: this.notice.value,
        tool: t.tool.value,
        groupColumn: this.summary.column.value,
        variableColumn: this.summary.variableColumn.value,
        displayMode: this.displayMode.value,
        pointSize: this.pointSize.value,
        opacity: this.opacity.value,
        square: this.square.value,
        pct: this.state.value.appearance.pct,
        expressionColumns: this.exprColumns.map((c) => c.name),
        preview: this.preview.value === null ? null : { ...this.preview.value, bins: [...this.preview.value.bins] },
      }),
      charts: () => this.summary.charts(),
    };
  }
}
