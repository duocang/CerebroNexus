// The Trekker page without a screen (TRK-001 to TRK-013, TRK-C-01 to TRK-C-08): the nuclei of a data set, each with
// a place on the tissue and a place on the UMAP, shown side by side, one of the two, or moved from the one to the
// other. The two places of a nucleus are two arrays on the GPU; the page's only part in a transition is one number.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { Bridge, ProbePanel } from "@cnx/bridge";
import type { PanelSpec } from "@cnx/render";
import { levelColors } from "@cnx/derive";
import type { Tokens } from "@cnx/ui";
import { shownNumber } from "../projection/columnreader";
import { loadNumeric } from "../projection/data";
import { loadReceptor, receptorsOf } from "../clonal/data";
import type { PickerPort } from "../projection/session";
import { extraKey } from "../projection/table";
import type { TableExtra } from "../projection/table";
import { GeneNames } from "../expression/genes";
import { NO_ALIGN } from "../spatial/data";
import type { SectionImage } from "../spatial/data";
import { SectionImages } from "../spatial/images";
import type { ImagePort, Pictured } from "../spatial/images";
import { ScatterSession } from "../scatter/session";
import type { ScatterRenderer } from "../scatter/session";
import { positionsOf } from "../scatter/moves";
import { lookupOf, pointIndex, subsetRank } from "../scatter/types";
import type { Decoration, Paint, Panel, PointSet } from "../scatter/types";
import { CLUSTER, colourChoices, fadedCat, fadedValues, FIELD, GENE, leastConfident, META, metaChoices, rangeOf, RAMP, suggestedGenes, TYPE } from "./colouring";
import { laidInto, loadConf, loadField, loadInfo, loadTrekker, placement } from "./data";
import type { Info, TrekkerData } from "./data";
import { EXTERNAL_ID, externalImage, parseExternal } from "./external";
import type { ExternalPicture } from "./external";
import { Inspector } from "./inspector";
import { moransI } from "./moran";
import { CloneIndex, neighbourhood, NICHE } from "./neighbours";
import type { CloneRow, Neighbourhood } from "./neighbours";

export type View = "pair" | "space" | "umap" | "morph";
export const VIEWS: ReadonlyArray<{ value: View; label: string }> = [
  { value: "pair", label: "Side by side" },
  { value: "space", label: "Spatial only" },
  { value: "umap", label: "UMAP only" },
  { value: "morph", label: "Transition" },
];
export const TRANSITION_LABEL = "UMAP → Spatial";
/** The slider of the transition, as the old page names it. */
export const TRANSITION_SLIDER = `Transition (${TRANSITION_LABEL})`;
const SPACE = "space";
const UMAP = "umap";
const MORPH = "morph";
const EVIDENCE_COLOR = "#111111";

/** The part of the data set's picture the page keeps: the picture is the nuclei's, so it has the id of the page. */
const PICTURED = "trekker";

export class TrekkerSession extends ScatterSession {
  readonly view = signal<View>("pair");
  /** How far the transition has moved the nuclei from the UMAP to the tissue, 0 to 1. */
  readonly mix = signal(0);
  readonly colour = signal<string>(TYPE);
  readonly gene = signal<string | null>(null);
  readonly metaColumn = signal<string | null>(null);
  /** The share of the least confidently placed nuclees that are dissolved, in percent. */
  readonly dissolve = signal(0);
  /** The radius of the neighbourhood the inspector counts, in the units of the tissue coordinates (the old "Niche radius"). */
  readonly radius = signal<number>(NICHE.initial);
  readonly evidenceOn = signal(false);
  readonly info = signal<Info>({});
  readonly names = signal<GeneNames | null>(null);
  /** The range and the name of the continuous colouring in view, for the colour bar. */
  readonly bar = signal<{ label: string; min: number; max: number } | null>(null);
  /** The Moran's I of the continuous colouring on the tissue and the name of what is coloured, or `null` when it is not worked out. */
  readonly moran = signal<{ label: string; value: number } | null>(null);
  /** The picture the app's settings give instead of the data set's own, once R has answered; `null` when there is none. */
  readonly external = signal<ExternalPicture | null>(null);
  readonly images: SectionImages;
  readonly inspector: Inspector;
  readonly empty: boolean;
  readonly metas: { names: string[]; first: string | null };
  data: TrekkerData | null = null;
  private readonly entry: NonNullable<Manifest["trekker"]>;
  private readonly sets = new Map<string, PointSet>();
  private conf: Awaited<ReturnType<typeof loadConf>> = {};
  private readonly fields = new Map<string, Float32Array>();
  private readonly metaValues = new Map<string, Float32Array>();
  private readonly geneValues = new Map<string, Float32Array>();
  private exprId = "";
  private suggested: string[] = [];
  private tableExtended = false;
  private fade: { key: string; mask: Uint8Array | null } = { key: "", mask: null };
  private fadedPaint: { for: unknown; key: string; paint: Paint } | null = null;
  private evidenceOf: Uint32Array = new Uint32Array(0);
  private readonly evidenceXy = new Map<string, Float32Array>();
  private readonly pictured: Pictured;

  constructor(dataset: Dataset, manifest: Manifest, renderer: ScatterRenderer & ImagePort, picker: PickerPort | null, tokens: Tokens, private readonly bridge: Pick<Bridge, "derive"> | null = null) {
    super(dataset, manifest, renderer, picker, tokens, "trekker");
    this.empty = manifest.trekker === null;
    this.entry = (manifest.trekker ?? {}) as NonNullable<Manifest["trekker"]>;
    this.metas = metaChoices(manifest);
    this.images = new SectionImages(dataset, renderer, () => this.push());
    this.pictured = { id: PICTURED, images: this.entry.image === null || this.entry.image === undefined ? [] : [this.entry.image as unknown as SectionImage] };
    this.inspector = new Inspector(dataset, manifest, this.reader, () => this.data, () => this.conf, () => this.everyField(), () => this.positioningTitle(), (i) => this.neighbourhoodOf(i), (row) => this.clonesOf(row));
    // what the inspector shows is in the report as soon as it changes, not at the next paint
    for (const signal of [this.inspector.record, this.inspector.open, this.inspector.tab, this.moran]) signal.subscribe(() => this.refreshReport());
  }

  private refreshReport(): void {
    this.boxes.value = { ...this.boxes.value, trekker: this.report_() };
  }

  /** Opens on both places side by side, by cell type; the picture is half see-through until the user says otherwise (TRK-002, TRK-005, TRK-010). */
  async open(): Promise<void> {
    if (this.empty) {
      this.status.value = "ready";
      return;
    }
    const [data, conf, info, external] = await Promise.all([loadTrekker(this.dataset, this.manifest), loadConf(this.dataset, this.manifest), loadInfo(this.dataset, this.manifest), this.askExternal()]);
    if (this.disposed || this.dataset.closed) return;
    this.data = data;
    this.useExternal(external);
    this.conf = conf;
    this.info.value = info;
    this.metaColumn.value = this.metas.first;
    this.evidenceOf = Uint32Array.from(this.entry.evidence.map((e) => e.cell));
    const first = this.manifest.expression[0];
    if (first !== undefined) {
      this.exprId = first.id;
      const all = await this.dataset.geneNames(first.id);
      if (this.disposed || this.dataset.closed) return;
      const lookup = new GeneNames(all);
      this.suggested = suggestedGenes((info.moran ?? []).map((m) => m.gene), (g) => (lookup.find(g) < 0 ? null : (all[lookup.find(g)] as string)));
      const listed = new Set(this.suggested);
      this.names.value = new GeneNames([...this.suggested, ...all.filter((g) => !listed.has(g))]);
      this.gene.value = this.suggested[0] ?? all[0] ?? null;
    }
    this.images.setAlign(this.pictured, { opacity: 0.5 });
    this.showPanels();
    this.status.value = "ready";
    this.push();
  }

  /** The types of the nuclei around nucleus `i`, within the radius. */
  private neighbourhoodOf(i: number): Neighbourhood | null {
    const d = this.data;
    if (d === null) return null;
    // counted by the grouping the nuclei are coloured by: the clusters when they are, else the cell types
    const by = this.colour.value === CLUSTER ? d.cluster : d.type;
    return { ...neighbourhood(d.xy, i, this.radius.value, by.codes, by.levels), by: this.colour.value === CLUSTER ? "cluster" : "cell type" };
  }

  private readonly cloneIndex = new Map<string, Promise<CloneIndex>>();

  /** The clone the cell has under each receptor of the data set (gene definition, as the Clonal UMAP starts); none for a data set without one. */
  private async clonesOf(row: number): Promise<CloneRow[]> {
    const out: CloneRow[] = [];
    for (const r of receptorsOf(this.manifest)) {
      let index = this.cloneIndex.get(r.receptor);
      if (index === undefined) {
        index = loadReceptor(this.dataset, r, "gene").then((l) => new CloneIndex({ receptor: r.receptor, rows: l.rows, ids: l.ids, nClones: r.n_clones.gene }));
        this.cloneIndex.set(r.receptor, index);
        index.catch(() => this.cloneIndex.delete(r.receptor));
      }
      const found = (await index).find(row);
      if (found !== null) out.push(found);
    }
    return out;
  }

  /** The radius changed: the open nucleus is counted again. */
  setRadius(v: number): void {
    this.radius.value = Math.min(NICHE.max, Math.max(NICHE.min, v));
    void this.inspector.refresh();
    this.refreshReport();
  }

  /** The picture the app's settings name for this data set; a refusal or a missing way to R is no picture. */
  private askExternal(): Promise<ExternalPicture | null> {
    if (this.bridge === null) return Promise.resolve(null);
    return this.bridge.derive({ fingerprint: this.dataset.fingerprint, kind: "trekker_image", params: {} }).then(parseExternal, () => null);
  }

  /** The app's picture goes before the data set's own, which stays to be chosen (TRK-010). Opacity 0.5 as for the own one. */
  private useExternal(picture: ExternalPicture | null): void {
    if (picture === null || this.data === null) return;
    this.pictured.images = [externalImage(picture, this.data.xyBounds), ...this.pictured.images];
    this.external.value = picture;
  }

  /** The sets of the three views, made once each, from the same nuclei. */
  private setOf(which: string): PointSet {
    const have = this.sets.get(which);
    if (have !== undefined) return have;
    const d = this.data as TrekkerData;
    const key = `${this.dataset.fingerprint}:trk:${which}`;
    const inverse = lookupOf(d.rows, this.n);
    const common = { key, n: d.n, rows: d.rows, ...(inverse === undefined ? {} : { inverse }), yDown: false, rank: this.setRank() };
    let set: PointSet;
    if (which === UMAP) set = { ...common, xy: d.umap, bounds: d.umapBounds };
    else if (which === SPACE) set = { ...common, xy: d.xy, bounds: d.xyBounds };
    else set = { ...common, xy: laidInto(d.umap, placement(d.umapBounds, d.xyBounds)), xy2: d.xy, bounds: d.xyBounds };
    this.sets.set(which, set);
    return set;
  }

  private rankMemo: Uint32Array | null = null;
  private setRank(): Uint32Array {
    const d = this.data as TrekkerData;
    this.rankMemo ??= subsetRank(this.rank, d.rows, d.n);
    return this.rankMemo;
  }

  private showPanels(): void {
    const v = this.view.value;
    const panels: Panel[] =
      v === "pair"
        ? [{ id: SPACE, set: this.setOf(SPACE), label: "Spatial" }, { id: UMAP, set: this.setOf(UMAP), label: "UMAP" }]
        : v === "space"
          ? [{ id: SPACE, set: this.setOf(SPACE), label: null }]
          : v === "umap"
            ? [{ id: UMAP, set: this.setOf(UMAP), label: null }]
            : [{ id: MORPH, set: this.setOf(MORPH), label: TRANSITION_LABEL }];
    this.setPanels(panels, this.colorBy(), (p) => ({ kind: "trekker", id: p.id }));
    if (!this.tableExtended) {
      this.tableExtended = true;
      this.table.addExtras();
    }
  }

  /** Chooses what is on show (TRK-002). The sets that were on the GPU and are not needed any more are taken off it. */
  setView(v: View): void {
    if (v === this.view.value) return;
    this.view.value = v;
    if (this.data === null) return;
    this.showPanels();
    this.push();
  }

  /** Moves the nuclei of the transition: the GPU is told one number (TRK-004). */
  setMix(v: number): void {
    this.mix.value = Math.min(1, Math.max(0, v));
    this.push();
  }

  protected override mixOf(panel: Panel): number {
    return panel.id === MORPH ? this.mix.value : 0;
  }

  protected override layoutSpec(count: number) {
    return { mode: count <= 1 ? ("single" as const) : ("grid" as const), count, columns: count <= 1 ? ("auto" as const) : count, aspect: 1, fit: count <= 1 ? ("container" as const) : ("aspect" as const), minWidth: 200 };
  }

  // ---- colouring (TRK-005 to TRK-009) ----

  hasGenes(): boolean {
    return this.names.value !== null;
  }

  colourOptions(): Array<{ value: string; label: string }> {
    return colourChoices(this.entry.fields ?? [], this.hasGenes(), this.metas.names.length > 0);
  }

  private colorBy(): { kind: "meta"; column: string } | { kind: "gene"; gene: string; expr: string } {
    const c = this.colour.value;
    if (c === GENE && this.gene.value !== null) return { kind: "gene", gene: this.gene.value, expr: this.exprId };
    return { kind: "meta", column: c };
  }

  private applyColour(): void {
    this.state.value = { ...this.state.value, panels: this.state.value.panels.map((p) => ({ ...p, colorBy: this.colorBy() })) };
    this.push();
  }

  /** The field `name` (its id is in `value` as `field:<id>`) for every nucleus, read once. */
  private async loadedField(id: string): Promise<Float32Array | null> {
    const have = this.fields.get(id);
    if (have !== undefined) return have;
    const f = this.entry.fields.find((x) => x.id === id);
    if (f === undefined) return null;
    const v = await loadField(this.dataset, f, this.entry.n);
    this.fields.set(id, v);
    return v;
  }

  /** Every Trekker field with its values, read when the inspector first needs them. */
  private async everyField(): Promise<Array<{ label: string; values: Float32Array }>> {
    const out: Array<{ label: string; values: Float32Array }> = [];
    for (const f of this.entry.fields) {
      const values = await this.loadedField(f.id);
      if (values !== null) out.push({ label: f.label, values });
    }
    return out;
  }

  private async loadedMeta(name: string): Promise<Float32Array> {
    const have = this.metaValues.get(name);
    if (have !== undefined) return have;
    const col = await loadNumeric(this.dataset, this.manifest, name);
    const d = this.data as TrekkerData;
    const out = new Float32Array(d.n);
    for (let i = 0; i < d.n; i++) out[i] = col.values[d.rows[i] as number] as number;
    this.metaValues.set(name, out);
    return out;
  }

  private async loadedGene(gene: string): Promise<Float32Array | null> {
    const key = gene.toLowerCase();
    const have = this.geneValues.get(key);
    if (have !== undefined) return have;
    const names = this.names.value;
    const at = names === null ? -1 : names.find(gene);
    if (names === null || at < 0) return null;
    const all = await this.dataset.geneNames(this.exprId);
    const index = all.findIndex((g) => g.toLowerCase() === key);
    if (index < 0) return null;
    const record = await this.dataset.geneRecord(this.exprId, index);
    const set = this.setOf(SPACE);
    const out = new Float32Array(set.n);
    for (let k = 0; k < record.rows.length; k++) {
      const i = pointIndex(set, record.rows[k] as number);
      if (i >= 0) out[i] = record.values[k] as number;
    }
    this.geneValues.set(key, out);
    return out;
  }

  /** What the nuclei are coloured by (TRK-005): a fixed choice, or a field, a metadata column or a gene; its values are read first. */
  async setColour(value: string): Promise<void> {
    const ticket = ++this.latest;
    try {
      if (value.startsWith(FIELD)) await this.loadedField(value.slice(FIELD.length));
      else if (value === META && this.metaColumn.value !== null) await this.loadedMeta(this.metaColumn.value);
      else if (value === GENE && this.gene.value !== null) await this.loadedGene(this.gene.value);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.colour.value = value;
      this.applyColour();
    } catch (e) {
      this.fail(ticket, e);
    }
  }

  /** Colours by a gene (TRK-007); a name the data set does not have colours nothing and is not an error. */
  async setGene(gene: string | null): Promise<void> {
    const ticket = ++this.latest;
    try {
      if (gene !== null) await this.loadedGene(gene);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.gene.value = gene;
      this.colour.value = GENE;
      this.applyColour();
    } catch (e) {
      this.fail(ticket, e);
    }
  }

  async setMeta(column: string): Promise<void> {
    const ticket = ++this.latest;
    try {
      await this.loadedMeta(column);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.metaColumn.value = column;
      this.colour.value = META;
      this.applyColour();
    } catch (e) {
      this.fail(ticket, e);
    }
  }

  private fail(ticket: number, e: unknown): void {
    if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
    this.status.value = "error";
    this.error.value = e instanceof Error ? e.message : String(e);
  }

  /** Dissolves the least confidently placed nuclei into the background, in percent (LNK-062). */
  async setDissolve(percent: number): Promise<void> {
    if (this.conf.prop_top !== undefined) {
      this.dissolve.value = percent;
      this.push();
    }
  }

  setEvidence(on: boolean): void {
    this.evidenceOn.value = on;
    this.push();
  }

  hasConfidence(): boolean {
    return this.conf.prop_top !== undefined;
  }

  hasEvidence(): boolean {
    return this.evidenceOf.length > 0;
  }

  /** The nuclei that are dissolved now, as a mask over the nuclei; `null` for none. */
  private dissolved(): Uint8Array | null {
    const pct = this.dissolve.value;
    const key = `${pct}`;
    if (this.fade.key !== key) this.fade = { key, mask: this.conf.prop_top === undefined ? null : leastConfident(this.conf.prop_top, pct) };
    return this.fade.mask;
  }

  protected override colorColumn(): string | null {
    return null;
  }

  protected override paletteChanged(): void {
    this.fadedPaint = null;
  }

  /** The colouring of the nuclei: the same for every panel (TRK-003). */
  override paintOf(_panel: Panel): Paint {
    const base = this.plainPaint();
    const mask = this.dissolved();
    if (mask === null) return base;
    const memo = this.fadedPaint;
    const source = base.cat ?? base.coloring;
    if (memo !== null && memo.for === source && memo.key === this.fade.key) return memo.paint;
    let paint: Paint;
    if (base.cat !== null && base.coloring === undefined) {
      const f = fadedCat(base.cat, mask, this.hiddenOf(base));
      paint = { cat: base.cat, coloring: { kind: "cat", codes: f.codes, colors: f.colors, hidden: f.hidden } };
    } else if (base.coloring?.kind === "num") {
      paint = { cat: null, coloring: { ...base.coloring, values: fadedValues(base.coloring.values, mask) } };
    } else {
      paint = base;
    }
    this.fadedPaint = { for: source, key: this.fade.key, paint };
    return paint;
  }

  private memo: { key: string; paint: Paint } | null = null;

  private plainPaint(): Paint {
    const d = this.data;
    if (d === null) return { cat: null };
    const c = this.colour.value;
    const key = `${c}|${this.gene.value}|${this.metaColumn.value}|${this.state.value.palette.cell_type?.join()}|${this.state.value.palette.cluster?.join()}`;
    if (this.memo !== null && this.memo.key === key) return this.memo.paint;
    const paint = this.build(d, c);
    this.memo = { key, paint };
    return paint;
  }

  private build(d: TrekkerData, c: string): Paint {
    const palette = this.state.value.palette;
    if (c === TYPE) return { cat: { key: "trekker:type", title: "Cell type", codes: d.type.codes as Uint8Array | Uint16Array, levels: d.type.levels, colors: levelColors(d.type.levels.length, null, palette.cell_type) } };
    if (c === CLUSTER) return { cat: { key: "trekker:cluster", title: "Cluster", codes: d.cluster.codes as Uint8Array | Uint16Array, levels: d.cluster.levels, colors: levelColors(d.cluster.levels.length, null, palette.cluster) } };
    let label = "";
    let values: Float32Array | undefined;
    let range: [number, number] | undefined;
    if (c === GENE && this.gene.value !== null) {
      label = this.gene.value;
      values = this.geneValues.get(label.toLowerCase()) ?? new Float32Array(d.n);
      range = rangeOf(values);
    } else if (c === META && this.metaColumn.value !== null) {
      label = this.metaColumn.value;
      values = this.metaValues.get(label);
      range = values === undefined ? undefined : rangeOf(values);
    } else if (c.startsWith(FIELD)) {
      const f = this.entry.fields.find((x) => x.id === c.slice(FIELD.length));
      if (f !== undefined) {
        label = f.label;
        values = this.fields.get(f.id);
        range = values === undefined ? undefined : rangeOf(values, f);
      }
    }
    if (values === undefined || range === undefined) return { cat: null };
    this.barOf(label, range);
    this.moranOf(label, values);
    return { cat: null, coloring: { kind: "num", values, ramp: RAMP, min: range[0], max: range[1] } };
  }

  private readonly moranMemo = new WeakMap<Float32Array, number | null>();

  /** The Moran's I of `values` on the tissue, kept per array; it is shown when the colouring is next drawn. */
  private moranOf(label: string, values: Float32Array): void {
    const d = this.data;
    if (d === null) return;
    let v = this.moranMemo.get(values);
    if (v === undefined) {
      v = moransI(d.xy, values);
      this.moranMemo.set(values, v);
    }
    const now = this.moran.peek();
    if (v === null ? now !== null : now === null || now.label !== label || now.value !== v) queueMicrotask(() => (this.moran.value = v === null ? null : { label, value: v }));
  }

  private barOf(label: string, range: [number, number]): void {
    const now = this.bar.peek();
    if (now === null || now.label !== label || now.min !== range[0] || now.max !== range[1]) queueMicrotask(() => (this.bar.value = { label, min: range[0], max: range[1] }));
  }

  protected override after(_panel: Panel | undefined, paint: Paint | undefined): void {
    if (paint?.coloring?.kind !== "num" && this.bar.peek() !== null) this.bar.value = null;
    if (paint?.coloring?.kind !== "num" && this.moran.peek() !== null) this.moran.value = null;
    this.refreshReport();
  }

  /** What the page says about itself, for the probe. */
  private report_(): Record<string, unknown> {
    const d = this.data;
    const mask = this.dissolved();
    return {
      view: this.view.value,
      nuclei: d?.n ?? 0,
      mix: this.mix.value,
      colour: this.colour.value,
      gene: this.gene.value,
      meta: this.metaColumn.value,
      suggested: this.suggested,
      metaChoices: this.metas.names,
      fields: this.entry.fields.map((f) => ({ id: f.id, name: f.name, label: f.label, min: f.min, max: f.max })),
      types: d?.type.levels ?? [],
      clusters: d?.cluster.levels ?? [],
      dissolved: mask === null ? 0 : mask.reduce((a, b) => a + b, 0),
      evidence: { on: this.evidenceOn.value, nuclei: this.evidenceOf.length },
      moran: (this.info.value.moran ?? []).length,
      moranBadge: this.moran.value,
      inspector: this.inspector.report(),
      insights: { open: this.inspector.open.value, tab: this.inspector.tab.value },
      uploads: [...this.uploads],
    };
  }

  // ---- the picture and what is laid over the points (TRK-010, LNK-062) ----

  protected override decorate(panel: Panel, spec: PanelSpec, scale: number): Decoration | undefined {
    const out: Decoration = {};
    const img = this.images.current(this.pictured);
    if (img !== null && (panel.id === SPACE || panel.id === MORPH)) {
      const dpr = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
      const first = img.levels[0];
      const across = first.width * Math.hypot(img.affine[0], img.affine[1]) * scale * dpr;
      const layer = this.images.layer(this.pictured, across);
      // in the transition the picture comes with the tissue
      if (layer !== undefined) out.image = panel.id === MORPH ? { ...layer, opacity: layer.opacity * this.mix.value } : layer;
    }
    if (this.evidenceOn.value && this.evidenceOf.length > 0) {
      const xy = this.evidencePlaces(panel);
      out.overlay = { points: { xy, color: EVIDENCE_COLOR, size: Math.max(3, spec.size * 0.5), opacity: 0.9 } };
    }
    return out.image === undefined && out.overlay === undefined ? undefined : out;
  }

  /** The places of the nuclei that carry positioning evidence in a panel; made again only for a panel that moves. */
  private evidencePlaces(panel: Panel): Float32Array {
    const moving = panel.set.xy2 !== undefined;
    const key = moving ? `${panel.id}|${this.mix.value}` : panel.id;
    const have = this.evidenceXy.get(key);
    if (have !== undefined) return have;
    if (moving) for (const k of [...this.evidenceXy.keys()]) if (k.startsWith(`${panel.id}|`)) this.evidenceXy.delete(k);
    const at = positionsOf(panel.set, moving ? this.mix.value : 0);
    const out = new Float32Array(this.evidenceOf.length * 2);
    this.evidenceOf.forEach((cell, k) => {
      out[k * 2] = at[cell * 2] as number;
      out[k * 2 + 1] = at[cell * 2 + 1] as number;
    });
    this.evidenceXy.set(key, out);
    return out;
  }

  protected override homeCamera(panel: Panel) {
    const base = super.homeCamera(panel);
    const p = this.entry.preset;
    if (panel.id === UMAP || p === null || p === undefined) return base;
    return { ...base, rotation_degrees: p.rotation_degrees ?? 0, flip_x: p.flip_x ?? false, flip_y: p.flip_y ?? false };
  }

  override probeOf(panel: Panel): Partial<ProbePanel> {
    const c = this.paintOf(panel).coloring;
    const img = this.images.current(this.pictured);
    const sec = panel.id === UMAP ? null : img;
    const al = sec === null ? null : this.images.alignOf(this.pictured, sec);
    return {
      space: panel.id === SPACE ? "trekker:space" : panel.id === UMAP ? "trekker:umap" : "trekker:transition",
      ...(c?.kind === "num" ? { color: { ramp: RAMP, range: [c.min, c.max] as [number, number] } } : {}),
      ...(sec === null || al === null ? {} : { image: { id: sec.id, level: this.images.levels(this.pictured, sec)[0] ?? -1, transform: { opacity: al.opacity, dx: al.dx, dy: al.dy, sx: al.sx, sy: al.sy, rot: al.rotation, flipX: al.flipX, flipY: al.flipY } } }),
    };
  }

  override colorByOf(): ProbePanel["colorBy"] {
    const c = this.colour.value;
    if (c === GENE && this.gene.value !== null) return { kind: "gene", genes: [this.gene.value] };
    if (c === TYPE) return { kind: "category", column: "cell_type" };
    if (c === CLUSTER) return { kind: "category", column: "cluster" };
    if (c === META) return { kind: "number", column: this.metaColumn.value ?? "" };
    return { kind: "number", column: this.entry.fields.find((f) => `${FIELD}${f.id}` === c)?.name ?? c };
  }

  /** The colour of the nucleus of each cell; a dissolved one keeps its colour with only `26` of 255 of the opacity (LNK-062). */
  override colourOf(panel: Panel, rows: readonly number[]): string[] {
    const mask = this.dissolved();
    const colours = super.colourOf(panel, rows);
    if (mask === null) return colours;
    return colours.map((col, k) => (mask[pointIndex(panel.set, rows[k] as number)] === 1 && col.length === 7 ? `${col}26` : col));
  }

  // ---- the card, the inspector and the table ----

  /** The category of the nucleus the title of the inspector is, when the colouring is one (TRK-012). */
  private positioningTitle(): ((i: number) => string) | null {
    const d = this.data;
    if (d === null) return null;
    const c = this.colour.value;
    if (c === TYPE) return (i) => d.type.levels[d.type.codes[i] as number] ?? "Cell";
    if (c === CLUSTER) return (i) => d.cluster.levels[d.cluster.codes[i] as number] ?? "Cell";
    return null;
  }

  protected override async cardSummary(row: number): Promise<Array<[string, string]>> {
    const d = this.data;
    const i = d === null ? -1 : pointIndex(this.setOf(SPACE), row);
    if (d === null || i < 0) return [];
    const out: Array<[string, string]> = [["Cell type", d.type.levels[d.type.codes[i] as number] ?? ""], ["Cluster", d.cluster.levels[d.cluster.codes[i] as number] ?? ""]];
    const c = this.paintOf({ id: SPACE, set: this.setOf(SPACE), label: null }).coloring;
    const label = this.bar.value?.label;
    if (c?.kind === "num" && label !== undefined) {
      const v = (this.colour.value === GENE ? this.geneValues.get((this.gene.value ?? "").toLowerCase()) : this.colour.value === META ? this.metaValues.get(this.metaColumn.value ?? "") : this.fields.get(this.colour.value.slice(FIELD.length)))?.[i];
      if (v !== undefined) out.push([label, Number.isNaN(v) ? "" : shownNumber(v)]);
    }
    return out;
  }

  protected override cardPosition(row: number): number[] | null {
    const at = this.coordsOf({ id: SPACE, set: this.setOf(SPACE), label: null }, row);
    return Number.isNaN(at[0]) ? null : at;
  }

  protected override cardExtra(row: number): Array<[string, string]> {
    const d = this.data;
    const i = d === null ? -1 : pointIndex(this.setOf(SPACE), row);
    return d === null || i < 0 ? [] : [["UMAP 1", shownNumber(d.umap[i * 2] as number)], ["UMAP 2", shownNumber(d.umap[i * 2 + 1] as number)]];
  }

  /** A click on a nucleus keeps its card and opens the inspector on it (TRK-012). */
  protected override async clicked(panel: Panel, row: number, x: number, y: number): Promise<void> {
    await super.clicked(panel, row, x, y);
    if (row >= 0 && this.data !== null) {
      const i = pointIndex(this.setOf(SPACE), row);
      if (i >= 0) await this.inspector.show(row, i, this.evidenceFor(i));
    }
  }

  private evidenceFor(i: number): { path: string } | null {
    const e = this.entry.evidence.find((x) => x.cell === i);
    return e === undefined ? null : e.res;
  }

  /** The address of an evidence picture, for the page to show. */
  evidenceUrl(res: { path: string }): string {
    return this.dataset.url(res);
  }

  /** The example pictures of the QC tab, with the address of each. */
  examples(): Array<{ class: string; n: number | null; url: string }> {
    return this.entry.examples.map((e) => ({ class: e.class, n: e.n, url: this.dataset.url(e.res) }));
  }

  protected override axisNames(): readonly string[] {
    return ["x", "y"];
  }

  protected override tableExtras(): readonly TableExtra[] {
    const d = this.data;
    if (d === null) return [];
    const set = this.setOf(SPACE);
    const at = (row: number): number => pointIndex(set, row);
    const text = (f: (i: number) => string) => (row: number) => {
      const i = at(row);
      return i < 0 ? "" : f(i);
    };
    return [
      { key: extraKey("x"), label: "x", text: text((i) => shownNumber(d.xy[i * 2] as number)) },
      { key: extraKey("y"), label: "y", text: text((i) => shownNumber(d.xy[i * 2 + 1] as number)) },
      { key: extraKey("umap_1"), label: "umap_1", text: text((i) => shownNumber(d.umap[i * 2] as number)) },
      { key: extraKey("umap_2"), label: "umap_2", text: text((i) => shownNumber(d.umap[i * 2 + 1] as number)) },
      { key: extraKey("trekker_cell_type"), label: "trekker_cell_type", text: text((i) => d.type.levels[d.type.codes[i] as number] ?? "") },
      { key: extraKey("trekker_cluster"), label: "trekker_cluster", text: text((i) => d.cluster.levels[d.cluster.codes[i] as number] ?? "") },
    ];
  }

  protected override tableStem(): string {
    return "trekker_details_of_selected_cells";
  }

  override controls(): Record<string, unknown> {
    return {
      ...super.controls(),
      view: this.view.value,
      mix: this.mix.value,
      colourBy: this.colour.value,
      colourChoices: this.colourOptions().map((c) => c.value),
      gene: this.gene.value,
      meta: this.metaColumn.value,
      dissolve: this.dissolve.value,
      evidence: this.evidenceOn.value,
      // what the GPU has been sent so far: the transition adds nothing to it
      gpu: { bufferUploads: this.renderer.stats?.bufferUploads ?? 0, bufferBytes: this.renderer.stats?.bufferBytes ?? 0 },
      picture: (() => {
        const img = this.images.current(this.pictured);
        const al = img === null ? NO_ALIGN : this.images.alignOf(this.pictured, img);
        return img === null ? null : { id: img.id, label: img.label, external: img.id === EXTERNAL_ID, shown: al.shown, opacity: al.opacity };
      })(),
    };
  }

  /** The name of the picture behind the nuclei, for the provenance lines; `null` for none. */
  pictureName(): string | null {
    const first = this.pictured.images[0] as { label?: string } | undefined;
    return first === undefined ? null : (first.label ?? "picture");
  }

  /** The nuclei picture, for the settings drawer; `null` when the data set has none. */
  picture(): Pictured | null {
    void this.external.value; // the page draws again when the app's picture arrives
    return this.pictured.images.length === 0 ? null : this.pictured;
  }

  bounds() {
    return (this.data as TrekkerData).xyBounds;
  }
}
