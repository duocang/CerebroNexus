// What the tabs of the HLA page share (HLA-020, HLA-021): the chain and the settings that choose which nodes of the
// network are meant, the scope and the cohort the network is made of (HLA-007, HLA-008), the nodes selected on the
// picture, and the networks and cell columns already read. The Motif Network tab and the Network data tab both work on
// it, so the table lists the rows behind the picture that is on the other tab.
import { signal } from "@preact/signals";
import type { Bridge } from "@cnx/bridge";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { MOTIF } from "./colouring";
import { loadNetwork, parseTable } from "./data";
import type { Chain, Network, OkChain } from "./data";
import { loadGroup } from "../projection/data";
import { lineageContext } from "./nettable";
import { ALL_CELLS, inCohort, lineageOf, NO_TYPING, parseTyping, restrict, scopeCells, specKey } from "./scope";
import type { Cat, CellInput, HlaTyping, Restricted, ScopeCells, ScopeSpec } from "./scope";
import { MIN_MOTIF } from "./view";

export interface NodeSelection {
  chain: string;
  /** The nodes, by number, ascending. */
  nodes: readonly number[];
}

/** The network of one chain as a scope and a cohort leave it. */
export interface Scoped {
  /** The network drawn: the one of all cells itself when nothing narrows it. */
  net: Network;
  /** The cells that are in scope, `null` when all are. */
  cells: ScopeCells | null;
  restricted: Restricted | null;
  input: CellInput | null;
  /** The cells the cohort filters leave (the scope not counted); `null` when no filter is set. */
  cohortCells: Uint8Array | null;
}

export const SAMPLE_COLUMN = "sample";

export class HlaLink {
  readonly split = signal(false);

  canRebuild(manifest: Manifest): boolean {
    return (
      this.bridge !== null &&
      manifest.tables.some((t) => t.kind === "immune_repertoire")
    );
  }

  readonly chain = signal<string | null>(null);
  readonly minSize = signal(MIN_MOTIF);
  readonly unconnected = signal(false);
  readonly colour = signal(MOTIF);
  /** The cells the network is made of (HLA-008). */
  readonly scope = signal<ScopeSpec>(ALL_CELLS);
  /** The typing of the data set; `null` until it is known. */
  readonly typing = signal<HlaTyping | null>(null);
  /** The nodes selected on the Motif Network, `null` when none are. */
  readonly selected = signal<NodeSelection | null>(null);
  private readonly nets = new Map<string, Promise<Network>>();
  private readonly columns = new Map<string, Promise<Cat | null>>();
  private readonly scopes = new Map<string, Promise<Scoped>>();
  private typingLoad: Promise<HlaTyping> | null = null;
  private seeded = false;

  uploaded = false;
  readonly revision = signal(0);

  constructor(private readonly bridge: Bridge | null = null) {}

  /** An upload changes typing-dependent scopes, not the chain or cohort. */
  setOverride(context?: unknown): void {
    if (!this.uploaded && context === undefined) return;
    this.uploaded = context !== undefined;
    const value = this.uploaded ? parseTyping(context) : null;
    this.typingLoad = value === null ? null : Promise.resolve(value);
    this.typing.value = value;
    this.scopes.clear();
    this.scope.value = { ...ALL_CELLS, cohort: this.scope.peek().cohort };
    this.selected.value = null;
    this.revision.value++;
  }

  /**
   * A data set too large to show whole opens on the deterministic subset of samples the writer chose (HLA-007): the cohort
   * starts as that subset. Done once, before anything is drawn; the reader's own choices are never overwritten.
   */
  seedCohort(hla: Manifest["hla"] | undefined): void {
    if (this.seeded || hla === null || hla === undefined) return;
    this.seeded = true;
    this.split.value = hla.receptor_key === "v_gene+cdr3";
    const all = hla.filters.sample ?? [];
    if (hla.initial_samples.length === 0 || hla.initial_samples.length >= all.length) return;
    this.scope.value = { ...this.scope.peek(), cohort: { ...this.scope.peek().cohort, sample: [...hla.initial_samples] } };
  }

  /** Another chain is another network: the settings and the selection start again (HLA-002). The scope stays: it is the data set's. */
  setChain(chain: Chain): void {
    this.chain.value = chain.id;
    this.colour.value = MOTIF;
    this.unconnected.value = false;
    this.minSize.value = chain.status === "ok" ? chain.default_min_nodes : MIN_MOTIF;
    this.selected.value = null;
  }

  /** The network of a chain, read once. */
  network(ds: Dataset, chain: OkChain): Promise<Network> {
    let loading = this.nets.get(chain.id);
    if (loading === undefined) {
      loading = loadNetwork(ds, chain);
      this.nets.set(chain.id, loading);
      loading.catch(() => this.nets.delete(chain.id));
    }
    return loading;
  }

  /** The typing, asked of R once; a data set without one, a page without R and a refusal all answer "no typing". */
  loadTyping(ds: Dataset, manifest: Manifest): Promise<HlaTyping> {
    if (this.typingLoad === null) {
      const bridge = this.bridge;
      const wanted = manifest.hla !== null && manifest.hla !== undefined && manifest.hla.typing && bridge !== null;
      this.typingLoad = wanted
        ? bridge.derive({ fingerprint: ds.fingerprint, kind: "hla_typing", params: {} }).then(parseTyping, () => NO_TYPING)
        : Promise.resolve(NO_TYPING);
      const request = this.typingLoad;
      void request.then((t) => {
        if (this.typingLoad === request) this.typing.value = t;
      });
    }
    return this.typingLoad;
  }

  /** A grouping column of the cells, read once; `null` when the data set has no such categorical column. */
  cat(ds: Dataset, manifest: Manifest, name: string): Promise<Cat | null> {
    let loading = this.columns.get(name);
    if (loading === undefined) {
      loading = manifest.meta.some((c) => c.name === name && c.kind === "categorical")
        ? loadGroup(ds, manifest, name).then((g) => ({ codes: (g.column as { codes: ArrayLike<number> }).codes, levels: g.levels }))
        : Promise.resolve(null);
      this.columns.set(name, loading);
      loading.catch(() => this.columns.delete(name));
    }
    return loading;
  }

  /** The columns of the cells a scope and a cohort are decided on: the sample, the lineage and the named columns. */
  async cellInput(ds: Dataset, manifest: Manifest, names: readonly string[]): Promise<CellInput> {
    const lineageName = manifest.hla?.lineage_column ?? null;
    const [sample, lineage, ...rest] = await Promise.all([this.cat(ds, manifest, SAMPLE_COLUMN), lineageName === null ? Promise.resolve(null) : this.cat(ds, manifest, lineageName), ...names.map((n) => this.cat(ds, manifest, n))]);
    const columns = new Map<string, Cat>();
    names.forEach((n, k) => {
      const c = rest[k];
      if (c !== null && c !== undefined) columns.set(n, c);
    });
    return { n: manifest.n_cells, sample, lineage: lineage === null ? null : lineageOf(lineage, manifest.n_cells, lineageContext), columns };
  }

  /** The network of the chain for the scope and cohort now chosen; the same request is answered once. */
  scoped(
    ds: Dataset,
    manifest: Manifest,
    chain: OkChain,
    net: Network,
  ): Promise<Scoped> {
    const spec = this.scope.peek();
    const key = `${chain.id}|${this.split.peek()}|${specKey(spec)}`;
    let made = this.scopes.get(key);
    if (made === undefined) {
      made = this.makeScoped(
        ds,
        manifest,
        net,
        spec,
        chain.id,
        this.split.peek(),
      );
      this.scopes.set(key, made);
      made.catch(() => this.scopes.delete(key));
    }
    return made;
  }

  private async makeScoped(
    ds: Dataset,
    manifest: Manifest,
    net: Network,
    spec: ScopeSpec,
    chain: string,
    split: boolean,
  ): Promise<Scoped> {
    const narrowed = spec.kind !== "all" || Object.keys(spec.cohort).length > 0;
    const changed = split !== (manifest.hla?.receptor_key === "v_gene+cdr3");
    const subset = manifest.hla?.initial_samples ?? [];
    const limited =
      subset.length > 0 &&
      subset.length < (manifest.hla?.filters.sample?.length ?? 0);
    if (!narrowed && !changed && !limited)
      return {
        net,
        cells: null,
        restricted: null,
        input: null,
        cohortCells: null,
      };
    const typing =
      spec.kind === "all" ? NO_TYPING : await this.loadTyping(ds, manifest);
    const input = await this.cellInput(ds, manifest, Object.keys(spec.cohort));
    const units =
      manifest.hla?.observation_unit === "analysis_unit"
        ? { singular: "analysis unit", plural: "analysis units" }
        : { singular: "cell", plural: "cells" };
    const cells = scopeCells(spec, typing, input, units);
    const opening =
      limited &&
      spec.kind === "all" &&
      Object.keys(spec.cohort).length === 1 &&
      JSON.stringify(spec.cohort.sample) === JSON.stringify(subset);
    if (this.bridge && this.canRebuild(manifest) && (!opening || changed)) {
      const rows: number[] = [];
      cells.side.forEach((v, i) => {
        if (v) rows.push(i);
      });
      if (rows.length) {
        const answer = await this.bridge.derive({
          fingerprint: ds.fingerprint,
          kind: "hla_network",
          params: { chain, split, rows },
        });
        if (answer.empty === true) cells.side.fill(0);
        else net = derivedNetwork(answer);
      }
    }
    const restricted = restrict(net, cells.side);
    const filtered = Object.keys(spec.cohort).length > 0;
    return {
      net: restricted.net,
      cells,
      restricted,
      input,
      cohortCells: filtered ? inCohort(spec, input) : null,
    };
  }
}

function derivedNetwork(answer: Record<string, unknown>): Network {
  function vector(key: string): number[] {
    const values = answer[key];
    if (!Array.isArray(values) || !values.every(Number.isFinite))
      throw new Error("Invalid network " + key);
    return values as number[];
  }
  const count = Uint32Array.from(vector("count"));
  const n = count.length;
  const xy = Float32Array.from(vector("xy"));
  const start = Uint32Array.from(vector("start"));
  const rows = Uint32Array.from(vector("rows"));
  const comp = Uint32Array.from(vector("comp"));
  const cluster = Int32Array.from(vector("cluster"));
  const edges = Uint32Array.from(vector("edges"));
  if (
    !n ||
    xy.length !== 2 * n ||
    start.length !== n + 1 ||
    start[n] !== rows.length ||
    comp.length !== n ||
    cluster.length !== n ||
    edges.length % 2 ||
    edges.some((i) => i >= n) ||
    typeof answer.nodes !== "string"
  )
    throw new Error("Invalid network dimensions");
  return {
    n,
    count,
    xy,
    start,
    rows,
    comp,
    cluster,
    edges,
    table: parseTable(answer.nodes.split("\n"), n),
  };
}
