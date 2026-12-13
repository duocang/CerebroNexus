// What the Motif network takes from a data set (HLA-002 to HLA-005, spec 4.9): the chains it has, and for one chain the
// nodes (one CDR3 each) with their places, their sizes, the connected component of each, the edges, the cells each node
// stands for and the text columns of the node table.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { ProtocolError } from "@cnx/protocol";

export type Chain = NonNullable<Manifest["hla"]>["chains"][number];
export type OkChain = Extract<Chain, { status: "ok" }>;

/** The chain the page opens on: the TRB chain, else the first one (HLA-002). */
export function defaultChain(chains: readonly Chain[]): Chain | undefined {
  return chains.find((c) => c.chain === "TRB") ?? chains[0];
}

export const GUARD_MESSAGE = "This chain is too large to build a network from.";
export const EMPTY_MESSAGE = "No cell of this chain has a complete V / J / CDR3 to build a network from.";

/** The words that say why a chain has no network. */
export function whyNoNetwork(chain: Chain): string | null {
  if (chain.status === "ok") return null;
  if (chain.message !== null && chain.message !== "") return chain.message;
  return chain.status === "guard" ? GUARD_MESSAGE : `No ${chain.chain} cells with a complete V / J / CDR3 to build a network.`;
}

export interface Network {
  n: number;
  /** x, y of every node, interleaved. */
  xy: Float32Array;
  /** The observations of every node (cells for a single-cell data set). */
  count: Uint32Array;
  /** The connected component of every node, from 0. */
  comp: Uint32Array;
  /** The motif number of every node in the view the file was written with (`-1` for none). */
  cluster: Int32Array;
  /** Node pairs, the two indexes one after the other. */
  edges: Uint32Array;
  /** The cells of node `i` are `rows[start[i] .. start[i + 1])`. */
  start: Uint32Array;
  rows: Uint32Array;
  /** The columns of the node table, by name, one text per node. */
  table: ReadonlyMap<string, readonly string[]>;
  /** In the network of a scope (`restrict`): 1 for a node that has a cell in it. The others are not part of the network. */
  active?: Uint8Array;
}

const NO_CLUSTER = -2147483648;

/** The text columns of a tab-separated table with a header row. */
export function parseTable(lines: readonly string[], n: number): Map<string, string[]> {
  const out = new Map<string, string[]>();
  const header = (lines[0] ?? "").split("\t");
  for (const h of header) out.set(h, new Array<string>(n).fill(""));
  for (let i = 1; i <= n; i++) {
    const cells = (lines[i] ?? "").split("\t");
    for (let c = 0; c < header.length; c++) (out.get(header[c] as string) as string[])[i - 1] = cells[c] ?? "";
  }
  return out;
}

export async function loadNetwork(ds: Dataset, chain: OkChain): Promise<Network> {
  const [graph, members, nodes] = await Promise.all([ds.packed(chain.graph), ds.packed(chain.members), ds.text(chain.nodes)]);
  const xy = graph.xy as Float32Array;
  const n = chain.n_nodes;
  if (xy.length !== n * 2) throw new ProtocolError(`network ${chain.chain} has ${xy.length / 2} places for ${n} nodes`);
  const cluster = graph.cluster as Int32Array;
  const start = members.start as Uint32Array;
  if (start.length !== n + 1) throw new ProtocolError(`network ${chain.chain} has ${start.length - 1} member lists for ${n} nodes`);
  const edges = graph.edges as Uint32Array;
  if (edges.length !== chain.n_edges * 2) throw new ProtocolError(`network ${chain.chain} has ${edges.length / 2} edges, the manifest says ${chain.n_edges}`);
  return {
    n,
    xy,
    count: graph.count as Uint32Array,
    comp: graph.comp as Uint32Array,
    cluster: Int32Array.from(cluster, (v) => (v === NO_CLUSTER ? -1 : v)),
    edges,
    start,
    rows: members.rows as Uint32Array,
    table: parseTable(nodes, n),
  };
}
