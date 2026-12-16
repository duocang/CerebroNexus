// The Motif network without a screen (HLA-002 to HLA-006, HLA-010 to HLA-018, HLA-021 for the selection): the CDR3 nodes
// of one chain at the places the writer laid them out, their edges under them, the node area proportional to the
// observations, coloured by motif, a grouping column, the MHC context or the sample. The smallest motif size and the
// unconnected nodes only choose which nodes are drawn: nothing is built again.
import { signal } from "@preact/signals";
import type { Signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { ProbeColorBy, ProbePanel } from "@cnx/bridge";
import type { PanelSpec } from "@cnx/render";
import { randomRank } from "@cnx/derive";
import type { Camera2D, Selection } from "@cnx/state";
import { fitScale, setCamera, ZOOM_MAX, ZOOM_MIN } from "@cnx/state";
import type { SpaceRef } from "@cnx/state";
import type { Tokens } from "@cnx/ui";
import type { PickerPort } from "../projection/session";
import { ScatterSession } from "../scatter/session";
import type { ScatterRenderer } from "../scatter/session";
import { lookupOf, pointIndex } from "../scatter/types";
import type { Decoration, Paint, Panel, PointSet } from "../scatter/types";
import { colouringOf, colourChoices, MHC, MOTIF, ORIGIN } from "./colouring";
import type { ColourChoice, Colouring } from "./colouring";
import { CARRIER, COLUMN, distribution, groupColumns, PAIR, scopeColouring } from "./colourscope";
import { defaultChain, whyNoNetwork } from "./data";
import type { Chain, Network, OkChain } from "./data";
import { HlaLink } from "./link";
import type { Scoped } from "./link";
import { clusterNumbers } from "./nettable";
import { allelesOf, cohortLine, distinctCdr3, PAIR_BOTH, specKey } from "./scope";
import type { CellInput, Note, ScopeSpec } from "./scope";
import { clampScale, componentSizes, MAX_DRAWN, MAX_MOTIF, MIN_MOTIF, nodeDiameter, viewOf } from "./view";
import type { View } from "./view";

const PANEL = "network";
/** More motifs than this make the numbers of a motif colouring meaningless as a legend (HLA-017). */
export const AUTO_LEGEND_MOTIFS = 12;
const EDGE_OPACITY = 0.7;

export type LegendMode = "auto" | "always" | "never";

export const NO_MOTIFS = "No CDR3 motif clusters at Hamming distance 1 with the current settings. Try lowering the minimum motif size or enabling 'Show unconnected CDR3s'.";
export const tooMany = (n: number): string => `The filtered graph has ${n.toLocaleString("en-US")} nodes; interactive rendering is capped at ${MAX_DRAWN.toLocaleString("en-US")}. Increase motif size or filter the repertoire.`;

export class NetworkSession extends ScatterSession {
  readonly chains: readonly Chain[];
  /** There is no chain to show. */
  readonly empty: boolean;
  /** The chain and the settings are the link's, so the other tabs of the page see them (HLA-020). */
  readonly chain: Signal<string | null>;
  readonly minSize: Signal<number>;
  readonly unconnected: Signal<boolean>;
  readonly colour: Signal<string>;
  readonly legendMode = signal<LegendMode>("auto");
  readonly nodeScale = signal(1);
  /** Why nothing is drawn (a chain without a network, a view without nodes, too many nodes). */
  readonly message = signal<string | null>(null);
  readonly counts = signal<{ nodes: number; edges: number; motifs: number; unconnected: number }>({ nodes: 0, edges: 0, motifs: 0, unconnected: 0 });
  /** The network of all cells of the chain, and the network as the scope leaves it (the same one when nothing narrows it). */
  private allCells: Network | null = null;
  private net: Network | null = null;
  private scoped: Scoped | null = null;
  private cellIn: CellInput | null = null;
  /** What the scope says of itself (HLA-009) and the line of the cohort (HLA-007). */
  readonly notes = signal<Note[]>([]);
  readonly cohortText = signal<string | null>(null);
  /** The cohort is the one the page opened on because the data set is too large to show whole (HLA-007): the line is a warning. */
  readonly cohortRecommended = signal(false);
  private compSize: Uint32Array = new Uint32Array(0);
  private view: View | null = null;
  private fitted: Camera2D | null = null;
  readonly focusFrom = signal<Camera2D | null>(null);
  /** The number of the motif of every drawn node (from 1, in the order of the first node of each), and its neighbours among the drawn nodes. */
  private clusters: Int32Array | null = null;
  private degree: Uint32Array | null = null;
  private skip = new Uint8Array(0);
  private colouring: Colouring | null = null;
  private set: PointSet | null = null;
  private loose: Uint8Array = new Uint8Array(0);

  constructor(dataset: Dataset, manifest: Manifest, renderer: ScatterRenderer, picker: PickerPort | null, tokens: Tokens, readonly link: HlaLink = new HlaLink()) {
    super(dataset, manifest, renderer, picker, tokens, "hla_tcr_motifs");
    this.chain = link.chain;
    this.minSize = link.minSize;
    this.unconnected = link.unconnected;
    this.colour = link.colour;
    this.chains = manifest.hla === null || manifest.hla === undefined ? [] : manifest.hla.chains;
    this.empty = this.chains.length === 0;
  }

  /**
   * Opens on the TRB chain (else the first) with the smallest motif size the writer chose for it (HLA-002, HLA-004); when
   * the page has been here before, on the chain, the settings and the selected nodes it left (HLA-021).
   */
  async open(): Promise<void> {
    this.link.seedCohort(this.manifest.hla);
    const kept = this.chains.find((c) => c.id === this.link.chain.value);
    const first = kept ?? defaultChain(this.chains);
    if (first === undefined) {
      this.status.value = "ready";
      return;
    }
    const display = this.manifest.defaults?.display;
    this.legendMode.value = display?.hla_legend_mode === "always" ? "always" : display?.hla_legend_mode === "never" ? "never" : "auto";
    this.nodeScale.value = clampScale(display?.hla_node_scale ?? 1);
    this.setAppearance({ opacity: 1, pointSize: 1 });
    await this.choose(first.id, kept !== undefined);
  }

  current(): Chain | undefined {
    return this.chains.find((c) => c.id === this.chain.value);
  }

  /** Another chain: the whole network is another, so the view and the selection start again (HLA-002); `keep` goes on with the settings of the link. */
  async choose(id: string, keep = false): Promise<void> {
    const chain = this.chains.find((c) => c.id === id);
    if (chain === undefined) return;
    this.focusFrom.value = null;
    if (!keep) this.link.setChain(chain);
    this.state.value = { ...this.state.value, selection: null, hidden: {} };
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      if (chain.status !== "ok") {
        this.net = null;
        this.allCells = null;
        this.scoped = null;
        this.view = null;
        this.set = null;
        this.message.value = whyNoNetwork(chain);
        this.counts.value = { nodes: 0, edges: 0, motifs: 0, unconnected: 0 };
        this.status.value = "ready";
        this.setPanels([], { kind: "none" }, () => ({ kind: "network", id }));
        this.push();
        return;
      }
      const net = await this.link.network(this.dataset, chain);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.allCells = net;
      await this.link.loadTyping(this.dataset, this.manifest);
      const scoped = await this.link.scoped(this.dataset, this.manifest, chain, net);
      this.cellIn = await this.link.cellInput(this.dataset, this.manifest, []);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.useScope(chain, scoped);
      if (keep) this.restore(chain.id);
      this.status.value = "ready";
      this.error.value = null;
      this.refresh();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  /** The points of the network: a node is a point that stands for the cells in its member list, and is picked by the first of them. */
  private attach(chain: OkChain, net: Network): void {
    this.net = net;
    this.fitted = null;
    this.compSize = componentSizes(net.comp);
    const rows = new Uint32Array(net.n);
    this.loose = new Uint8Array(net.n);
    for (let i = 0; i < net.n; i++) {
      const from = net.start[i] as number;
      if ((net.start[i + 1] as number) > from) rows[i] = net.rows[from] as number;
      else this.loose[i] = 1;
    }
    const sizes = Float32Array.from(net.count, (c) => nodeDiameter(c));
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < net.n; i++) {
      const x = net.xy[i * 2] as number;
      const y = net.xy[i * 2 + 1] as number;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    const key = `network:${chain.id}:${this.link.split.peek()}:${specKey(this.link.scope.peek())}`;
    const inverse = lookupOf(rows, this.n);
    this.set = { key, n: net.n, rows, ...(inverse === undefined ? {} : { inverse }), xy: net.xy, bounds: [[x0, x1], [y0, y1]], yDown: false, rank: randomRank(net.n, `${this.dataset.fingerprint}:${key}`), sizes };
    const panel: Panel = { id: PANEL, set: this.set, label: null };
    this.setPanels([panel], { kind: "meta", column: "@network" }, (): SpaceRef => ({ kind: "network", id: chain.id }));
  }

  /** The network the scope leaves is the one drawn: the points are the nodes of all cells, and the ones out of the scope are not drawn (their places stay). */
  private useScope(chain: OkChain, scoped: Scoped): void {
    this.scoped = scoped;
    this.attach(chain, scoped.net);
    const cells = scoped.cells;
    this.notes.value = cells === null ? [] : cells.notes;
    this.cohortText.value = this.cohortLineOf(scoped);
    this.cohortRecommended.value = this.isRecommended();
  }

  /** The samples the cohort chose, of all samples of the data set. */
  private cohortSize(): { chosen: number; of: number } {
    const of = this.manifest.hla?.filters.sample?.length ?? 0;
    const picked = this.link.scope.peek().cohort.sample;
    return { chosen: picked?.length ?? of, of };
  }

  /** Whether the cohort is the writer's recommended subset and not all samples. */
  private isRecommended(): boolean {
    const { chosen, of } = this.cohortSize();
    const picked = this.link.scope.peek().cohort.sample;
    const initial = this.manifest.hla?.initial_samples ?? [];
    return chosen > 0 && chosen < of && picked !== undefined && picked.length === initial.length && picked.every((s) => initial.includes(s));
  }

  /** The line under the cohort controls: the samples chosen and the distinct CDR3s of the cohort. */
  private cohortLineOf(scoped: Scoped): string | null {
    const net = this.allCells;
    if (net === null) return null;
    const { chosen, of } = this.cohortSize();
    return cohortLine(chosen, of, distinctCdr3(this.link.scope.peek().kind === "all" ? scoped.net : net, scoped.cohortCells), this.isRecommended());
  }

  /** What the data set declares for the page (the filters, the lineage column, the typing). */
  hlaDeclared(): Manifest["hla"] {
    return this.manifest.hla ?? null;
  }

  /** What the page offers for the scope (HLA-008): `null` when the data set has no typing to choose by. */
  typingChoices(): { alleles: ReturnType<typeof allelesOf>; classI: ReturnType<typeof allelesOf>; classII: ReturnType<typeof allelesOf>; pair: boolean } | null {
    const t = this.link.typing.value;
    if (t === null || !t.typing) return null;
    const classI = allelesOf(t, "Class I");
    const classII = allelesOf(t, "Class II");
    return { alleles: t.alleles.slice(), classI, classII, pair: classI.length > 0 && classII.length > 0 && this.manifest.hla?.lineage_column !== null };
  }

  canRebuild(): boolean {
    return this.link.canRebuild(this.manifest);
  }

  async setSplit(value: boolean): Promise<void> {
    await this.setScope(this.link.scope.peek(), value);
  }

  async setScope(spec: ScopeSpec, split = this.link.split.peek()): Promise<void> {
    const chain = this.current();
    const base = this.allCells;
    if (chain === undefined || chain.status !== "ok" || base === null) return;
    const before = this.link.scope.peek();
    const previousSplit = this.link.split.peek();
    this.link.split.value = split;
    this.link.scope.value = spec;
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      // A sequence of checkboxes often describes just one final cohort.
      if (before.cohort !== spec.cohort && this.canRebuild()) {
        await new Promise<void>((resolve) => setTimeout(resolve, 180));
        if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      }
      const scoped = await this.link.scoped(this.dataset, this.manifest, chain, base);
      this.cellIn = await this.link.cellInput(this.dataset, this.manifest, []);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.focusFrom.value = null;
      this.state.value = { ...this.state.value, selection: null, hidden: {} };
      this.link.selected.value = null;
      this.useScope(chain, scoped);
      if (!this.colourChoices().some((c) => c.value === this.colour.value)) this.colour.value = MOTIF;
      this.status.value = "ready";
      this.error.value = null;
      this.refresh();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.link.split.value = previousSplit;
      this.link.scope.value = before;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  /** The nodes the page had selected before it went away are selected again. */
  private restore(chain: string): void {
    const kept = this.link.selected.value;
    const set = this.set;
    if (kept === null || kept.chain !== chain || set === null) return;
    const words = new Uint32Array(Math.ceil(this.n / 32));
    for (const i of kept.nodes) {
      const r = (set.rows as Uint32Array)[i] as number;
      words[r >>> 5] = ((words[r >>> 5] as number) | (1 << (r & 31))) >>> 0;
    }
    this.take({ n: this.n, words });
  }

  /** The nodes drawn for the smallest motif size and the unconnected switch, and what that leaves to say. */
  private refresh(): void {
    const net = this.net;
    const chain = this.current();
    if (net === null || chain === undefined || chain.status !== "ok") return;
    const view = viewOf(net, this.compSize, this.minSize.value, this.unconnected.value);
    this.view = view;
    this.clusters = clusterNumbers(net.comp, view.shown);
    const degree = new Uint32Array(net.n);
    for (const end of view.segments) degree[end] = (degree[end] as number) + 1;
    this.degree = degree;
    const skip = new Uint8Array(net.n);
    const over = view.nodes > MAX_DRAWN;
    for (let i = 0; i < net.n; i++) skip[i] = view.shown[i] === 1 && !over && this.loose[i] === 0 ? 0 : 1;
    this.skip = skip;
    this.recolour(this.colour.value, false);
    this.fitShown(view.shown, over);
    this.counts.value = { nodes: over ? 0 : view.nodes, edges: over ? 0 : view.edges, motifs: view.motifs, unconnected: view.unconnected };
    this.message.value = over ? tooMany(view.nodes) : view.nodes === 0 ? NO_MOTIFS : null;
    this.push();
  }

  override resize(size: { width: number; height: number }): void {
    const current = this.state.peek().panels[this.panelIndex(PANEL)]?.camera;
    const atHome = current === this.fitted || this.fitted === null;
    super.resize(size);
    if (this.view !== null) this.fitShown(this.view.shown, this.view.nodes > MAX_DRAWN, atHome);
  }

  /** The camera shows the drawn nodes, as the old page fitted the network it built: what the view leaves out takes no room. */
  private fitShown(shown: Uint8Array, over: boolean, apply = true): void {
    const set = this.set;
    if (set === null || over) return;
    let diameter = 0;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < set.n; i++) {
      if (shown[i] !== 1) continue;
      diameter = Math.max(diameter, set.sizes?.[i] ?? 0);
      const x = set.xy[i * 2] as number;
      const y = set.xy[i * 2 + 1] as number;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x0 > x1) return;
    const box = this.panelBox(PANEL);
    const size = box === null ? this.size : { width: box.width, height: box.height };
    if (size.width <= 0 || size.height <= 0) return;
    // Leave room for the visible nodes, whose radii are in screen pixels.
    const inset = diameter * this.nodeScale.peek();
    const inner = { width: Math.max(1, size.width - inset), height: Math.max(1, size.height - inset) };
    const zoom = fitScale([[x0, x1], [y0, y1]], inner) / fitScale(set.bounds, size);
    this.fitted = { kind: "2d", cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom)), rotation_degrees: 0, flip_x: false, flip_y: false };
    if (apply) this.resetView(PANEL);
  }

  protected override homeCamera(panel: Panel): Camera2D {
    return this.fitted ?? super.homeCamera(panel);
  }

  setMinSize(n: number): void {
    const v = Math.max(MIN_MOTIF, Math.min(MAX_MOTIF, Math.round(n)));
    if (v === this.minSize.value) return;
    this.minSize.value = v;
    this.refresh();
  }

  setUnconnected(on: boolean): void {
    if (on === this.unconnected.value) return;
    this.unconnected.value = on;
    this.refresh();
  }

  /** Changing the colour only redraws (HLA-010): the nodes, edges and places stay. */
  setColour(choice: string): void {
    if (choice === this.colour.value || !this.colourChoices().some((c) => c.value === choice)) return;
    this.colour.value = choice;
    this.recolour(choice);
  }

  /** The colouring of a choice. The ones the node table holds are read from it while the network is the one of all cells; the others are counted from the cells in the scope. */
  private makeColouring(choice: string): Colouring | null {
    const net = this.net;
    if (net === null) return null;
    const alone = this.scoped === null || this.scoped.cells === null;
    const tableBacked = choice === MOTIF || (choice === MHC && net.table.has("mhc_context")) || (choice === ORIGIN && net.table.has("sample_origin")) || (net.table.has(choice) && net.table.has(`${choice}_dist`));
    if (choice === MOTIF || (alone && tableBacked)) return colouringOf(choice, this.manifest, net, this.compSize, this.view?.shown);
    const cells = this.cellIn;
    if (cells === null) return null;
    const key = choice.startsWith("@") ? choice : `${COLUMN}${choice}`;
    const spec = this.link.scope.peek();
    const typing = this.link.typing.value;
    const allele = spec.allele === null || typing === null ? null : (typing.alleles.find((a) => a.allele === spec.allele) ?? null);
    const pair = spec.kind === "pair" && spec.pairI !== null && spec.pairII !== null ? { one: spec.pairI, two: spec.pairII } : null;
    return scopeColouring(key, { net, side: this.scoped?.cells?.side ?? null, cells, manifest: this.manifest, allele, pair });
  }

  /** The columns a colouring counts from the cells are read once; until they are here the motif colouring is drawn. */
  private recolour(choice: string, draw = true): void {
    const net = this.net;
    if (net === null) return;
    const name = choice.startsWith("@") ? null : choice;
    const alone = this.scoped === null || this.scoped.cells === null;
    const read = this.cellIn !== null && (name === null || this.cellIn.columns.has(name));
    if (read || choice === MOTIF || (alone && this.makeColouring(choice) !== null)) {
      this.colouring = this.makeColouring(choice) ?? colouringOf(MOTIF, this.manifest, net, this.compSize, this.view?.shown);
      if (draw) this.push();
      return;
    }
    this.colouring = colouringOf(MOTIF, this.manifest, net, this.compSize, this.view?.shown);
    if (draw) this.push();
    void this.link.cellInput(this.dataset, this.manifest, name === null ? [] : [name]).then(
      (input) => {
        if (this.disposed || this.colour.value !== choice) return;
        this.cellIn = input;
        this.colouring = this.makeColouring(choice) ?? colouringOf(MOTIF, this.manifest, net, this.compSize, this.view?.shown);
        this.push();
      },
      () => undefined,
    );
  }

  setLegendMode(mode: LegendMode): void {
    if (mode === this.legendMode.value) return;
    this.legendMode.value = mode;
    this.push();
  }

  setNodeScale(scale: number): void {
    this.nodeScale.value = clampScale(scale);
    this.push();
  }

  /**
   * What the nodes can be coloured by (HLA-010): the motif, the grouping columns of the data set, the MHC context (the class
   * of a pair in the Class I x Class II scope), the carrier status of an allele when there is a typing, and the sample of origin.
   */
  colourChoices(): ColourChoice[] {
    const net = this.allCells;
    if (net === null) return [{ value: MOTIF, label: "Motif cluster" }];
    const out = colourChoices(this.manifest, net);
    for (const name of groupColumns(this.manifest)) if (!out.some((c) => c.value === name)) out.splice(1, 0, { value: name, label: name });
    const pair = this.link.scope.value.kind === "pair";
    const at = out.findIndex((c) => c.value === MHC);
    if (pair && at >= 0) out.splice(at, 1);
    if (pair) out.splice(out.some((c) => c.value === ORIGIN) ? out.findIndex((c) => c.value === ORIGIN) : out.length, 0, { value: PAIR, label: "Pair class", hint: "which allele, or both" });
    const typing = this.link.typing.value;
    if (typing !== null && typing.typing) out.splice(out.some((c) => c.value === ORIGIN) ? out.findIndex((c) => c.value === ORIGIN) : out.length, 0, { value: CARRIER, label: "HLA carrier status", hint: "pick the allele below" });
    return out;
  }

  /** The legend is left out when its numbers mean nothing (HLA-017); the page says so under the picture (HLA-018). */
  legendOff(): string | null {
    const motifs = this.view?.motifs ?? 0;
    if (this.legendMode.value === "auto" && this.colour.value === MOTIF && motifs > AUTO_LEGEND_MOTIFS) return `The legend is hidden: ${motifs} motifs, and motif numbers are arbitrary, so past ${AUTO_LEGEND_MOTIFS} swatches it maps to nothing. Hover a node for its motif, or force it on under Additional parameters.`;
    return null;
  }

  /** Whether the legend is left out: by the setting, or because its numbers mean nothing. */
  legendHidden(): boolean {
    return this.legendMode.value === "never" || this.legendOff() !== null;
  }

  protected override keepInLegend(item: { count: number; hidden: boolean }): boolean {
    return !this.legendHidden() && (item.count > 0 || item.hidden);
  }

  override paintOf(_panel: Panel): Paint {
    const c = this.colouring;
    if (c === null) return { cat: null };
    return { cat: { key: c.key, title: c.title, codes: c.codes, levels: c.levels, colors: c.colors }, skip: this.skip, unpickable: this.loose };
  }

  protected override colorColumn(): string | null {
    return null;
  }

  protected override sizeOf(_panel: Panel, _scale: number): number {
    return this.nodeScale.value;
  }

  protected override decorate(panel: Panel, _spec: PanelSpec, _scale: number): Decoration | undefined {
    const view = this.view;
    if (view === null || view.segments.length === 0 || this.skip.length === 0 || view.nodes > MAX_DRAWN) return undefined;
    return { overlay: { lines: { below: true, xy: panel.set.xy, segments: view.segments, color: this.tokens.boundary, opacity: EDGE_OPACITY } } };
  }

  override probeOf(_panel: Panel): Partial<ProbePanel> {
    const chain = this.current();
    return { space: `network:${chain === undefined ? "" : chain.chain}`, lines: { segments: this.view === null || this.view.nodes > MAX_DRAWN ? 0 : this.view.edges } };
  }

  override colorByOf(): ProbeColorBy {
    const c = this.colouring;
    return { kind: "category", column: c === null ? "motif" : c.title };
  }

  // ---- the selection: a node stands for the cells it holds (HLA-015, HLA-021) ----

  /** Keep the original framing even if the user pans while inspecting nodes. */
  private leaveFocus(): boolean {
    const saved = this.focusFrom.peek();
    if (saved === null) return false;
    this.focusFrom.value = null;
    const index = this.panelIndex(PANEL);
    if (index >= 0) this.state.value = setCamera(this.state.peek(), index, saved);
    return true;
  }

  override focusSelection(): void {
    if (this.leaveFocus()) {
      this.push();
      return;
    }
    const camera = this.state.peek().panels[this.panelIndex(PANEL)]?.camera;
    if (camera?.kind !== "2d" || this.selectedNodes().length === 0) return;
    this.focusFrom.value = camera;
    super.focusSelection();
  }

  override resetView(id: string): void {
    this.focusFrom.value = null;
    super.resetView(id);
  }

  override clearSelection(): void {
    this.leaveFocus();
    super.clearSelection();
  }

  override selectionNoun(): string {
    return "nodes";
  }

  protected override take(result: Selection): void {
    const net = this.net;
    const set = this.set;
    if (net === null || set === null) return;
    const words = new Uint32Array(result.words.length);
    const side = this.scoped?.cells?.side ?? null;
    for (let i = 0; i < net.n; i++) {
      const r = (set.rows as Uint32Array)[i] as number;
      if (this.loose[i] === 1 || (((result.words[r >>> 5] as number) >>> (r & 31)) & 1) === 0) continue;
      for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
        const cell = net.rows[k] as number;
        if (side !== null && side[cell] === 0) continue;
        words[cell >>> 5] = ((words[cell >>> 5] as number) | (1 << (cell & 31))) >>> 0;
      }
    }
    if (!words.some(Boolean)) this.leaveFocus();
    super.take({ n: result.n, words });
  }

  /** A click on a node selects it (all its cells) and keeps its card. */
  protected override chooseCell(row: number): void {
    const net = this.net;
    const set = this.set;
    if (net === null || set === null) return;
    const i = pointIndex(set, row);
    if (i < 0) return;
    const words = new Uint32Array(Math.ceil(this.n / 32));
    const side = this.scoped?.cells?.side ?? null;
    for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
      const cell = net.rows[k] as number;
      if (side !== null && side[cell] === 0) continue;
      words[cell >>> 5] = ((words[cell >>> 5] as number) | (1 << (cell & 31))) >>> 0;
    }
    this.take({ n: this.n, words });
  }

  /** What is selected goes to the link, where the table of the page reads it (HLA-021). */
  private remember(): void {
    const chain = this.current();
    if (this.status.value !== "ready" || chain === undefined) return;
    const nodes = this.selectedNodes();
    const now = this.link.selected.peek();
    if (nodes.length === 0) {
      if (now !== null) this.link.selected.value = null;
    } else if (now === null || now.chain !== chain.id || now.nodes.length !== nodes.length || now.nodes.some((v, k) => v !== nodes[k])) {
      this.link.selected.value = { chain: chain.id, nodes };
    }
  }

  /** The nodes of the current selection, by number. */
  selectedNodes(): number[] {
    const sel = this.effective.peek();
    const set = this.set;
    if (sel === null || set === null) return [];
    const out: number[] = [];
    for (let i = 0; i < set.n; i++) {
      const r = (set.rows as Uint32Array)[i] as number;
      if ((((sel.words[r >>> 5] as number) >>> (r & 31)) & 1) === 1) out.push(i);
    }
    return out;
  }

  /** The node table's text for a column of a node (a row of the card's cell is the first of the node's cells). */
  nodeText(node: number, column: string): string {
    return (this.net?.table.get(column)?.[node] as string | undefined) ?? "";
  }

  nodeOf(row: number): number {
    return this.set === null ? -1 : pointIndex(this.set, row);
  }

  // ---- the card (HLA-016) ----

  protected override cardTitle(row: number): string | null {
    const i = this.nodeOf(row);
    return i < 0 ? null : this.nodeText(i, "cdr3");
  }

  protected override cardDetails(): boolean {
    return false;
  }

  protected override cardPosition(row: number): number[] | null {
    const set = this.set;
    const i = this.nodeOf(row);
    return set === null || i < 0 ? null : [set.xy[i * 2] as number, set.xy[i * 2 + 1] as number];
  }

  /** Which side of a pair the cells of a node are on. */
  private sideText(node: number): string {
    const s = this.scoped?.restricted?.sides[node] ?? 0;
    const spec = this.link.scope.peek();
    return s === 3 ? PAIR_BOTH : s === 2 ? (spec.pairII ?? "") : s === 1 ? (spec.pairI ?? "") : "";
  }

  /** The noun of the observations: cells of a single-cell data set, analysis units of a bulk one (HLA-037). */
  unitNoun(): string {
    return this.manifest.hla?.observation_unit === "analysis_unit" ? "analysis units" : "cells";
  }

  /** The letters of a CDR3 at the variable (x) positions of its motif's consensus, as the old node label has them. */
  private variableResidues(i: number): string {
    const cdr3 = this.nodeText(i, "cdr3");
    const cons = this.nodeText(i, "motif_consensus");
    if (cdr3 === "" || cons === "" || cdr3.length !== cons.length) return "";
    let out = "";
    for (let k = 0; k < cons.length; k++) if (cons[k] === "x") out += cdr3[k];
    return out;
  }

  /** The carrier, non-carrier and untyped samples among the samples a node comes from, for the allele of the colouring. */
  private carrierCounts(i: number, allele: string): string {
    const typing = this.link.typing.value;
    const info = typing?.alleles.find((a) => a.allele === allele);
    if (info === undefined) return "";
    const carriers = new Set(info.carriers);
    const others = new Set(info.non_carriers);
    let yes = 0;
    let no = 0;
    let unknown = 0;
    for (const s of this.nodeText(i, "samples_all").split(",")) {
      if (s === "") continue;
      if (carriers.has(s)) yes++;
      else if (others.has(s)) no++;
      else unknown++;
    }
    return `${yes} carrier / ${no} non-carrier / ${unknown} untyped ${this.unitNoun() === "cells" ? "sample(s)" : "donor(s)"}`;
  }

  /** The rows of the old tooltip, in its order and with its words (HLA-016). */
  protected override async cardSummary(row: number): Promise<Array<[string, string]>> {
    const net = this.net;
    const i = this.nodeOf(row);
    if (net === null || i < 0) return [];
    const chain = this.current();
    const total = this.scoped?.cells?.inScope ?? (chain !== undefined && chain.status === "ok" ? chain.n_cells : 0);
    const count = net.count[i] as number;
    const out: Array<[string, string]> = [["Motif", String(this.clusters?.[i] ?? 0)]];
    const consensus = this.nodeText(i, "motif_consensus");
    if (consensus !== "") out.push(["Consensus", consensus]);
    const mismatch = this.nodeText(i, "motif_max_mismatch");
    if (mismatch !== "") out.push(["Max mismatch", mismatch]);
    const variable = this.variableResidues(i);
    if (variable !== "") out.push(["Variable residue", variable]);
    out.push([this.unitNoun() === "cells" ? "Clone size" : "Analysis units", String(count)]);
    if (total > 0) out.push(["Fraction (%)", ((100 * count) / total).toFixed(1)]);
    out.push(["Neighbours", String(this.degree?.[i] ?? 0)]);
    const spec = this.link.scope.peek();
    const key = this.colouring === null ? "" : this.colouring.key;
    if (key === CARRIER && spec.allele !== null && this.colouring !== null) {
      out.push([spec.allele, this.colouring.levels[this.colouring.codes[i] as number] ?? ""]);
      out.push(["Carrier counts", this.carrierCounts(i, spec.allele)]);
    }
    const lineage = this.manifest.hla?.lineage_column ?? null;
    const counted = this.scoped !== null && this.scoped.cells !== null;
    const column = (name: string): void => {
      const cat = this.cellIn?.columns.get(name);
      if (cat !== undefined && (counted || !net.table.has(`${name}_dist`))) out.push([name, distribution(net, this.scoped?.cells?.side ?? null, i, cat.codes, cat.levels)]);
      else if (net.table.has(`${name}_dist`)) out.push([name, this.nodeText(i, `${name}_dist`)]);
    };
    if (lineage !== null) column(lineage);
    const col = key.startsWith("@col:") ? key.slice(5) : key === "@mhc" ? "mhc_context" : null;
    if (col !== null && col !== lineage) column(col);
    if (key === PAIR) out.push(["Compartment", this.sideText(i)]);
    if (chain !== undefined) out.push(["Chain", chain.chain]);
    out.push(["V gene", this.nodeText(i, "v_gene")], ["J gene", this.nodeText(i, "j_gene")]);
    return out;
  }

  // ---- what the probe reads ----

  protected override after(): void {
    this.composition.value = [];
    const view = this.view;
    const set = this.set;
    const lead = this.panels.value[0];
    this.remember();
    this.boxes.value = {
      ...this.boxes.value,
      network: {
        chain: this.current()?.chain ?? null,
        nodes: this.counts.value.nodes,
        edges: this.counts.value.edges,
        motifs: this.counts.value.motifs,
        unconnected: this.counts.value.unconnected,
        selectedNodes: this.selected.peek(),
        minSize: this.minSize.value,
        showUnconnected: this.unconnected.value,
        legendOff: this.legendOff(),
        message: this.message.value,
        scope: this.link.scope.value.kind,
        cellsInScope: this.scoped?.cells?.inScope ?? null,
        cellsInCohort: cohortCount(this.scoped?.cohortCells ?? null),
        nPoints: set === null ? 0 : set.n,
        shown: view === null ? 0 : view.nodes,
        lead: lead === undefined ? null : lead.id,
        diameters: set === null || set.sizes === undefined ? null : { min: Math.min(...set.sizes), max: Math.max(...set.sizes) },
      },
    };
  }

  override controls(): Record<string, unknown> {
    const display = this.manifest.defaults?.display;
    const chain = this.current();
    return {
      ...super.controls(),
      chain: chain?.chain ?? null,
      chains: this.chains.map((c) => c.chain),
      minSize: this.minSize.value,
      showUnconnected: this.unconnected.value,
      colourBy: this.colouring === null ? null : this.colouring.title,
      colourChoices: this.colourChoices().map((c) => c.label),
      scope: this.link.scope.value.kind,
      allele: this.link.scope.value.allele,
      pairI: this.link.scope.value.pairI,
      pairII: this.link.scope.value.pairII,
      cohort: this.link.scope.value.cohort,
      scopeNotes: this.notes.value.map((n) => n.text),
      cohortLine: this.cohortText.value,
      alleles: this.link.typing.value === null ? null : this.link.typing.value.alleles.map((a) => a.allele),
      legend: this.legendMode.value,
      nodeScale: this.nodeScale.value,
      message: this.message.value,
      unit: this.unitNoun(),
      groupLabels: display?.group_labels ?? false,
    };
  }
}

/** How many cells the cohort filters leave; `null` when no filter is set. */
function cohortCount(mask: Uint8Array | null): number | null {
  if (mask === null) return null;
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i] === 0 ? 0 : 1;
  return n;
}
