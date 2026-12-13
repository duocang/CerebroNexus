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
import type { Selection } from "@cnx/state";
import type { SpaceRef } from "@cnx/state";
import type { Tokens } from "@cnx/ui";
import type { PickerPort } from "../projection/session";
import { ScatterSession } from "../scatter/session";
import type { ScatterRenderer } from "../scatter/session";
import { lookupOf, pointIndex } from "../scatter/types";
import type { Decoration, Paint, Panel, PointSet } from "../scatter/types";
import { colouringOf, colourChoices, MOTIF } from "./colouring";
import type { ColourChoice, Colouring } from "./colouring";
import { defaultChain, whyNoNetwork } from "./data";
import type { Chain, Network, OkChain } from "./data";
import { HlaLink } from "./link";
import { clampScale, componentSizes, MAX_DRAWN, MAX_MOTIF, MIN_MOTIF, nodeDiameter, viewOf } from "./view";
import type { View } from "./view";

const PANEL = "network";
/** More motifs than this make the numbers of a motif colouring meaningless as a legend (HLA-017). */
export const AUTO_LEGEND_MOTIFS = 12;
const EDGE_OPACITY = 0.35;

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
  private net: Network | null = null;
  private compSize: Uint32Array = new Uint32Array(0);
  private view: View | null = null;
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
    if (!keep) this.link.setChain(chain);
    this.state.value = { ...this.state.value, selection: null, hidden: {} };
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      if (chain.status !== "ok") {
        this.net = null;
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
      this.attach(chain, net);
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
    const key = `network:${chain.id}`;
    const inverse = lookupOf(rows, this.n);
    this.set = { key, n: net.n, rows, ...(inverse === undefined ? {} : { inverse }), xy: net.xy, bounds: [[x0, x1], [y0, y1]], yDown: false, rank: randomRank(net.n, `${this.dataset.fingerprint}:${key}`), sizes };
    const panel: Panel = { id: PANEL, set: this.set, label: null };
    this.setPanels([panel], { kind: "meta", column: "@network" }, (): SpaceRef => ({ kind: "network", id: chain.id }));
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
    const skip = new Uint8Array(net.n);
    const over = view.nodes > MAX_DRAWN;
    for (let i = 0; i < net.n; i++) skip[i] = view.shown[i] === 1 && !over && this.loose[i] === 0 ? 0 : 1;
    this.skip = skip;
    this.colouring = colouringOf(this.colour.value, this.manifest, net, this.compSize);
    this.counts.value = { nodes: over ? 0 : view.nodes, edges: over ? 0 : view.edges, motifs: view.motifs, unconnected: view.unconnected };
    this.message.value = over ? tooMany(view.nodes) : view.nodes === 0 ? NO_MOTIFS : null;
    this.push();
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
    if (this.net !== null) this.colouring = colouringOf(choice, this.manifest, this.net, this.compSize);
    this.push();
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

  colourChoices(): ColourChoice[] {
    return this.net === null ? [{ value: MOTIF, label: "Motif cluster" }] : colourChoices(this.manifest, this.net);
  }

  /** The legend is left out when its numbers mean nothing (HLA-017); the page says so under the picture (HLA-018). */
  legendOff(): string | null {
    const mode = this.legendMode.value;
    if (mode === "never") return "The legend is hidden by the setting.";
    if (mode === "auto" && this.colour.value === MOTIF && (this.view?.motifs ?? 0) > AUTO_LEGEND_MOTIFS) return `The legend is hidden: motif numbers are arbitrary and there are more than ${AUTO_LEGEND_MOTIFS} motifs. Colour by another column, or choose Always show.`;
    return null;
  }

  protected override keepInLegend(item: { count: number; hidden: boolean }): boolean {
    return this.legendOff() === null && (item.count > 0 || item.hidden);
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

  override selectionNoun(): string {
    return "nodes";
  }

  protected override take(result: Selection): void {
    const net = this.net;
    const set = this.set;
    if (net === null || set === null) return;
    const words = new Uint32Array(result.words.length);
    for (let i = 0; i < net.n; i++) {
      const r = (set.rows as Uint32Array)[i] as number;
      if (this.loose[i] === 1 || (((result.words[r >>> 5] as number) >>> (r & 31)) & 1) === 0) continue;
      for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
        const cell = net.rows[k] as number;
        words[cell >>> 5] = ((words[cell >>> 5] as number) | (1 << (cell & 31))) >>> 0;
      }
    }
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
    for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++) {
      const cell = net.rows[k] as number;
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

  /** The noun of the observations: cells of a single-cell data set, analysis units of a bulk one (HLA-037). */
  unitNoun(): string {
    return this.manifest.hla?.observation_unit === "analysis_unit" ? "analysis units" : "cells";
  }

  protected override async cardSummary(row: number): Promise<Array<[string, string]>> {
    const net = this.net;
    const i = this.nodeOf(row);
    if (net === null || i < 0) return [];
    const chain = this.current();
    const total = chain !== undefined && chain.status === "ok" ? chain.n_cells : 0;
    const count = net.count[i] as number;
    const noun = this.unitNoun();
    const out: Array<[string, string]> = [[noun === "cells" ? "Cells" : "Analysis units", total > 0 ? `${count} (${((count / total) * 100).toFixed(1)}%)` : String(count)]];
    const group = this.nodeText(i, "motif_group");
    const motifSize = this.nodeText(i, "motif_size");
    out.push(["Motif", motifSize === "1" ? "unconnected" : `${group} (${motifSize} CDR3), ${this.nodeText(i, "motif_consensus")}`]);
    if (motifSize !== "1") out.push(["Max mismatches", this.nodeText(i, "motif_max_mismatch")]);
    out.push(["V gene", this.nodeText(i, "v_gene")], ["J gene", this.nodeText(i, "j_gene")]);
    const col = this.colouring === null ? null : this.colouring.key.startsWith("@col:") ? this.colouring.key.slice(5) : this.colouring.key === "@mhc" ? "mhc_context" : null;
    if (col !== null) out.push([col, this.nodeText(i, `${col}_dist`)]);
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
      legend: this.legendMode.value,
      nodeScale: this.nodeScale.value,
      message: this.message.value,
      unit: this.unitNoun(),
      groupLabels: display?.group_labels ?? false,
    };
  }
}
