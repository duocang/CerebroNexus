// The part of the network a reader sees (HLA-004, HLA-005, HLA-006, HLA-015): the nodes of the components that are
// large enough, the unconnected ones when asked for, the edges between them, and how large a node is drawn. All of it
// is counted from the component of each node: nothing is rebuilt when the controls change.
import type { Network } from "./data";

/** The smallest motif the slider allows, and the largest. */
export const MIN_MOTIF = 2;
export const MAX_MOTIF = 10;
/** More nodes than this are not drawn (HLA-006). */
export const MAX_DRAWN = 5000;
/** The smallest radius of a node, the largest, and the factor that scales both (HLA-015). */
const NODE_R_MIN = 8;
const NODE_R_MAX = 40;
export const NODE_SCALE_MIN = 0.3;
export const NODE_SCALE_MAX = 2.5;
/** Observations up to which the area of a node is proportional to them. */
export const NODE_EXACT = (NODE_R_MAX / NODE_R_MIN) ** 2;

/** The number of nodes in the component of every node. */
export function componentSizes(comp: Uint32Array): Uint32Array {
  let top = 0;
  for (const c of comp) if (c > top) top = c;
  const per = new Uint32Array(comp.length === 0 ? 0 : top + 1);
  for (const c of comp) per[c] = (per[c] as number) + 1;
  const out = new Uint32Array(comp.length);
  for (let i = 0; i < comp.length; i++) out[i] = per[comp[i] as number] as number;
  return out;
}

export interface View {
  /** 1 for a node that is drawn. */
  shown: Uint8Array;
  nodes: number;
  /** The shown edges, the two ends one after the other. */
  segments: Uint32Array;
  edges: number;
  /** Connected components of two nodes or more that are shown. */
  motifs: number;
  /** Shown nodes that are alone. */
  unconnected: number;
}

/** The view for a smallest motif size and for showing the unconnected nodes or not. */
export function viewOf(net: Network, size: Uint32Array, min: number, unconnected: boolean): View {
  const shown = new Uint8Array(net.n);
  let nodes = 0;
  let alone = 0;
  const motifs = new Set<number>();
  for (let i = 0; i < net.n; i++) {
    const s = size[i] as number;
    const keep = net.active !== undefined && net.active[i] !== 1 ? false : s >= 2 ? s >= min : unconnected;
    if (!keep) continue;
    shown[i] = 1;
    nodes++;
    if (s >= 2) motifs.add(net.comp[i] as number);
    else alone++;
  }
  let edges = 0;
  for (let e = 0; e < net.edges.length; e += 2) if (shown[net.edges[e] as number] === 1 && shown[net.edges[e + 1] as number] === 1) edges++;
  const segments = new Uint32Array(edges * 2);
  let at = 0;
  for (let e = 0; e < net.edges.length; e += 2) {
    const a = net.edges[e] as number;
    const b = net.edges[e + 1] as number;
    if (shown[a] === 1 && shown[b] === 1) {
      segments[at++] = a;
      segments[at++] = b;
    }
  }
  return { shown, nodes, segments, edges, motifs: motifs.size, unconnected: alone };
}

/** The diameter in CSS pixels of the node of `count` observations at scale 1: its area is proportional to the count up to a cap (HLA-015). */
export function nodeDiameter(count: number): number {
  const n = count < 1 ? 1 : count;
  return 2 * Math.min(NODE_R_MIN * Math.sqrt(n), NODE_R_MAX);
}

export const clampScale = (s: number): number => Math.max(NODE_SCALE_MIN, Math.min(NODE_SCALE_MAX, Number.isFinite(s) && s > 0 ? s : 1));
