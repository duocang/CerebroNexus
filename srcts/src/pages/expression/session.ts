// The session of the Gene expression page (EXP-001 to EXP-018): a projection
// coloured by the expression of genes. One gene colours with its values; several
// colour with their mean, or get a panel each, or three of them are the red,
// green and blue channels. The values of a gene come from its chunk, once; the
// largest value of a gene comes from the gene index, so the colour scale is
// known before any cell is read.
import { signal } from "@preact/signals";
import type { Bridge, PageReport, ProbePanel } from "@cnx/bridge";
import type { Dataset } from "@cnx/dataset";
import { randomRank } from "@cnx/derive";
import type { GeneIndex, Manifest } from "@cnx/protocol";
import { rampColor } from "@cnx/render";
import type { Coloring, PanelSpec, Renderer } from "@cnx/render";
import { defaultCamera3dFor, fitCamera, orbit, pan3, panBy, panelToData, sphereOf, zoomAt, zoomAt3 } from "@cnx/state";
import type { Camera } from "@cnx/state";
import type { Tokens } from "@cnx/ui";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { loadSpace } from "../projection/data";
import type { SpaceData } from "../projection/data";
import { GeneNames } from "./genes";
import { ascendingOrder, denseValues, maxValue, meanValues } from "./values";

export type RendererPort = Pick<Renderer, "addSpace" | "removeSpace" | "setFlags" | "setOrder" | "setPanel" | "removePanel" | "invalidate"> & Partial<Pick<Renderer, "stats" | "device">>;

/** Most genes that can have a panel each (EXP-012). */
export const MOST_FACETS = 9;
/** From this many genes the mean is made by R (spec 9.3). */
export const DERIVE_FROM = 10;
/** The ramp every continuous colouring uses. */
export const RAMP = "viridis";
/** What the legend says while no gene is chosen. */
export const NO_GENE = "No gene chosen";
export const FACET_NOTICE = "Separate panels need a 2D projection and 2 to 9 genes";

export type Channels = [string | null, string | null, string | null];
export type Layout = "merged" | "split";
export type Scale = "shared" | "own";

export interface Size {
  width: number;
  height: number;
}

/** One panel as drawn: what it is called, what colours it, and the values behind the colours. */
interface Drawn {
  id: string;
  label: string;
  genes: string[];
  rect: PanelSpec["rect"];
  coloring: Coloring;
  range: [number, number];
  values: Float32Array | null;
  order: Uint32Array | null;
}

const PANEL_PREFIX = "expr";

export class ExpressionSession {
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly error = signal<string | null>(null);
  readonly projections: { id: string; name: string; dims: number }[];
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
  /** What is drawn, for the colour bars and the labels. */
  readonly drawn = signal<ReadonlyArray<{ label: string; genes: string[]; range: [number, number]; rect: PanelSpec["rect"] }>>([]);
  readonly names = signal<GeneNames | null>(null);
  readonly camera = signal<Camera | null>(null);

  private space: SpaceData | null = null;
  private index: GeneIndex | null = null;
  private spaceId = "";
  private space_key = "";
  private readonly columns = new Map<number, Promise<Float32Array>>();
  private readonly means = new Map<string, Promise<Float32Array>>();
  private rows: Drawn[] = [];
  private size: Size = { width: 600, height: 400 };
  private ticket = 0;
  private disposed = false;
  private panelIds: string[] = [];
  private readonly rank: Uint32Array;
  private readonly spaceName: string;

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
    private readonly renderer: RendererPort,
    private tokens: Tokens = DEFAULT_TOKENS,
    private readonly bridge: Bridge | null = null,
  ) {
    this.projections = manifest.projections.map((p) => ({ id: p.id, name: p.name, dims: p.dims }));
    this.rank = randomRank(manifest.n_cells, dataset.fingerprint);
    this.spaceName = manifest.expression[0]?.id ?? "";
  }

  get n(): number {
    return this.manifest.n_cells;
  }

  async open(): Promise<void> {
    try {
      const first = this.projections[0];
      if (first === undefined) throw new Error("this data set has no projection");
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
      const space = await loadSpace(this.dataset, this.manifest, id);
      if (ticket !== this.ticket || this.disposed) return;
      if (this.space !== null) this.renderer.removeSpace(this.space_key);
      this.space = space;
      this.spaceId = id;
      this.space_key = `${this.dataset.fingerprint}:${id}:expr`;
      this.renderer.addSpace(this.space_key, { xy: space.xy, rank: this.rank, bounds: space.bounds, yDown: false, ...(space.z === null ? {} : { z: space.z }) });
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
    await this.render();
  }

  async removeGene(gene: string): Promise<void> {
    await this.setGenes(this.genes.value.filter((g) => g !== gene));
  }

  async setFacets(on: boolean): Promise<void> {
    this.facets.value = on;
    await this.render();
  }

  async setScale(scale: Scale): Promise<void> {
    this.scale.value = scale;
    await this.render();
  }

  /** Turns the RGB colouring on or off. Going in fills the channels from the first genes of the list that are not set yet; going out adds the genes of the channels to the list (EXP-016). */
  async setRgb(on: boolean): Promise<void> {
    if (on === this.rgbOn.value) return;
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

  /** The value of every cell for a gene, read once. */
  column(gene: string): Promise<Float32Array> {
    const at = this.geneNumber(gene);
    let p = this.columns.get(at);
    if (p === undefined) {
      p = this.dataset.geneRecord(this.spaceName, at).then((r) => denseValues(r, this.n));
      this.columns.set(at, p);
      p.catch(() => this.columns.delete(at));
    }
    return p;
  }

  /** The largest value of a gene, from the index; no cell is read. */
  geneMax(gene: string): number {
    return this.index?.max[this.geneNumber(gene)] ?? 0;
  }

  /** The mean of the genes in every cell: here for up to 9, from R for 10 and more (spec 9.3). */
  async meanOf(genes: readonly string[]): Promise<Float32Array> {
    if (genes.length === 1) return this.column(genes[0] as string);
    if (genes.length < DERIVE_FROM || this.bridge === null) return meanValues(await Promise.all(genes.map((g) => this.column(g))), this.n);
    const key = [...new Set(genes)].sort().join("\u0001");
    let p = this.means.get(key);
    if (p === undefined) {
      const bridge = this.bridge;
      p = bridge
        .derive({ fingerprint: this.dataset.fingerprint, kind: "expr_mean", params: { genes: [...genes], space: this.spaceName } })
        .then(async (res) => {
          if (typeof res.url !== "string") throw new Error("R answered without a file");
          const values = await this.dataset.file(new URL(res.url, document.baseURI).href, "f32");
          return values as Float32Array;
        });
      this.means.set(key, p);
      p.catch(() => this.means.delete(key));
    }
    return p;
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
      const rows: Drawn[] = [];
      const genes = this.genes.value;
      if (mode === "none") {
        rows.push({ id: `${PANEL_PREFIX}0`, label: "", genes: [], rect: this.grid(1)[0] as PanelSpec["rect"], coloring: { kind: "none", color: plain }, range: [0, 0], values: null, order: null });
      } else if (mode === "mean") {
        const values = await this.meanOf(genes);
        const max = genes.length === 1 ? this.geneMax(genes[0] as string) : maxValue(values);
        rows.push({ id: `${PANEL_PREFIX}0`, label: genes.length === 1 ? (genes[0] as string) : `Mean of ${genes.length} genes`, genes: [...genes], rect: this.grid(1)[0] as PanelSpec["rect"], coloring: { kind: "num", values, ramp: RAMP, min: 0, max }, range: [0, max], values, order: null });
      } else if (mode === "facets") {
        const cols = await Promise.all(genes.map((g) => this.column(g)));
        const shared = Math.max(...genes.map((g) => this.geneMax(g)));
        const rects = this.grid(genes.length);
        genes.forEach((g, i) => {
          const max = this.scale.value === "shared" ? shared : this.geneMax(g);
          rows.push({ id: `${PANEL_PREFIX}${i}`, label: g, genes: [g], rect: rects[i] as PanelSpec["rect"], coloring: { kind: "num", values: cols[i] as Float32Array, ramp: RAMP, min: 0, max }, range: [0, max], values: cols[i] as Float32Array, order: null });
        });
      } else {
        const chs = this.channels.value;
        const zero = new Float32Array(this.n);
        const cols = await Promise.all(chs.map((g) => (g === null ? Promise.resolve(zero) : this.column(g))));
        const maxes = chs.map((g) => (g === null ? 0 : this.geneMax(g))) as [number, number, number];
        const split = this.layout.value === "split";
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
      for (const r of rows) r.order = this.topFirst.value && r.values !== null ? ascendingOrder(r.values, r.range[1]) : null;
      this.rows = rows;
      this.notice.value = notice;
      this.drawn.value = rows.map((r) => ({ label: r.label, genes: r.genes, range: r.range, rect: r.rect }));
      this.pushAll();
    } catch (e) {
      if (ticket === this.ticket) this.fail(e);
    }
  }

  private pushAll(): void {
    const camera = this.camera.value;
    if (camera === null || this.status.value !== "ready" && this.status.value !== "loading") return;
    const flags = new Uint8Array(this.n);
    this.renderer.setFlags(this.space_key, flags);
    for (const old of this.panelIds) if (!this.rows.some((r) => r.id === old)) this.renderer.removePanel(old);
    this.panelIds = this.rows.map((r) => r.id);
    // the order belongs to the space, so the first panel's order is the one used; several panels with different orders draw in the first's
    this.renderer.setOrder(this.space_key, this.rows[0]?.order ?? null);
    for (const r of this.rows) {
      this.renderer.setPanel(r.id, { space: this.space_key, rect: r.rect, camera, coloring: r.coloring, size: 3, opacity: 0.85, share: 1 });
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

  resetView(): void {
    const sp = this.space;
    if (sp === null) return;
    this.move(sp.z === null ? fitCamera(sp.bounds) : defaultCamera3dFor(sphereOf(sp.xy, sp.z)));
  }

  get threeD(): boolean {
    return this.space?.z !== null && this.space !== null;
  }

  // ---- what the probe may ask ----

  report(): PageReport {
    return {
      page: "gene_expression",
      panels: () => this.probePanels(),
      legend: () => (this.rows.length > 0 && this.rows.every((r) => r.coloring.kind === "none") ? [{ panel: 0, items: [{ label: NO_GENE, color: this.tokens.pointNone, count: this.n, hidden: false }] }] : []),
      selection: () => ({ n: 0, rows: [], visibleN: 0 }),
      filters: () => ({ hidden: {}, active: [], pct: 100 }),
      statusLine: () => (this.status.value === "ready" ? { shown: this.n, total: this.n } : null),
      errors: () => (this.error.value === null ? [] : [this.error.value]),
      gpu: () => ({ webgl2: true, software: this.renderer.device?.software ?? false }),
      coords: (_panel, rows) => {
        const sp = this.space;
        if (sp === null) return [];
        return rows.map((r) => (sp.z === null ? [sp.xy[r * 2] as number, sp.xy[r * 2 + 1] as number] : [sp.xy[r * 2] as number, sp.xy[r * 2 + 1] as number, sp.z[r] as number]));
      },
      drawnRows: () => Array.from({ length: this.n }, (_, i) => i),
      summary: () => ({ total: 0, composition: [] }),
      card: () => ({ stage: "none", row: -1, title: null, values: {}, details: null }),
      lastExport: () => null,
      table: () => ({ open: false, nRows: 0, columns: [], loading: false, error: null }),
      tableCells: () => [],
      colorOf: (panel, rows) => this.colorOf(panel, rows),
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
      }),
    };
  }

  private colorOf(panel: number, rows: readonly number[]): string[] {
    const r = this.rows[panel];
    if (r === undefined) return [];
    const c = r.coloring;
    if (c.kind === "none") return rows.map(() => this.tokens.pointNone);
    if (c.kind === "num") return rows.map((i) => rampColor(c.ramp, c.values[i] as number, c.min, c.max));
    if (c.kind === "rgb") {
      return rows.map((i) => {
        const hex = (k: 0 | 1 | 2): string => Math.round(Math.min(1, Math.max(0, (c.values[k][i] as number) / Math.max(c.max[k], 1e-30))) * 255).toString(16).padStart(2, "0");
        return `#${hex(0)}${hex(1)}${hex(2)}`;
      });
    }
    return [];
  }

  private probePanels(): ProbePanel[] {
    const sp = this.space;
    const cam = this.camera.value;
    return this.rows.map((r, index) => {
      let camera: ProbePanel["camera"] = { x0: 0, x1: 0, y0: 0, y1: 0 };
      const size = { width: r.rect.width, height: r.rect.height };
      if (sp !== null && cam !== null && cam.kind === "2d") {
        const a = panelToData(cam, sp.bounds, size, false, 0, size.height);
        const b = panelToData(cam, sp.bounds, size, false, size.width, 0);
        camera = { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) };
      } else if (sp !== null && sp.z !== null && cam !== null && cam.kind === "3d") {
        const sph = sphereOf(sp.xy, sp.z);
        camera = { x0: sph.center[0] - sph.radius, x1: sph.center[0] + sph.radius, y0: sph.center[1] - sph.radius, y1: sph.center[1] + sph.radius, rot: [cam.yaw, cam.pitch] };
      }
      const kind = r.coloring.kind === "num" ? "gene" : r.coloring.kind === "rgb" ? "rgb" : "none";
      return {
        index,
        id: r.id,
        space: `projection:${this.spaceId}`,
        loaded: this.status.value === "ready",
        state: this.status.value === "error" ? "error" : this.status.value === "ready" ? "ready" : "loading",
        nPoints: this.n,
        nVisible: this.n,
        nSelected: 0,
        drawCount: this.renderer.stats?.panelDraws ?? 0,
        colorBy: kind === "none" ? { kind } : { kind, genes: r.genes },
        ...(r.label === "" ? {} : { label: r.label }),
        ...(r.coloring.kind === "none" ? {} : { color: { ramp: r.coloring.kind === "num" ? RAMP : "rgb", range: r.range } }),
        camera,
      } satisfies ProbePanel;
    });
  }
}
