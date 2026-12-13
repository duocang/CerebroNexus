// What the specialist pages (trajectory, clonal projection, Trekker, motif network) share: a panel is one
// set of points, each point a cell (or a node standing for cells), drawn with one colouring by the one
// renderer of the page.
import type { Coloring, OverlayLayer, ImageLayer } from "@cnx/render";
import type { Bounds } from "@cnx/state";

/** The points of one panel. */
export interface PointSet {
  /** The renderer's and the picker's name for it. */
  key: string;
  n: number;
  /** The cell (row of the data set) of every point; `null` when point `i` is cell `i`. */
  rows: Uint32Array | null;
  /** Cell to point, for the sets whose `rows` are not in ascending order (made by `lookupOf`). */
  inverse?: Int32Array;
  xy: Float32Array;
  bounds: Bounds;
  yDown: boolean;
  /** The place of each point in a fixed random order (a permutation of 0..n-1). */
  rank: Uint32Array;
  /** The diameter of every point relative to the panel's size, for a set whose points differ in size (nodes of a network). */
  sizes?: Float32Array;
  /** Where each point goes to when the panel's mix is 1, for a set that is moved between two places (the Trekker transition). */
  xy2?: Float32Array;
}

/** One panel of the page. */
export interface Panel {
  /** The renderer's name; also the probe's. */
  id: string;
  set: PointSet;
  /** Written above the panel when there are several; `null` for none. */
  label: string | null;
}

/** A categorical colouring that has a legend, levels that can be hidden and a composition. */
export interface CatPaint {
  /** The name hidden levels are kept under. */
  key: string;
  /** The title of the legend. */
  title: string;
  /** The level of every point. */
  codes: Uint8Array | Uint16Array;
  levels: readonly string[];
  colors: readonly string[];
}

/** How a panel's points are coloured now. */
export interface Paint {
  /** Given for a continuous colouring; a categorical one is made from `cat`. */
  coloring?: Coloring;
  cat: CatPaint | null;
  /** The order the points are drawn in; `null` for the stored one. */
  order?: Uint32Array | null;
  /** Points that are not drawn at all (1), whatever else. */
  skip?: Uint8Array | null;
  /** Points that are drawn but cannot be picked (1). */
  unpickable?: Uint8Array | null;
}

/** What a page adds to a panel before it goes to the renderer. */
export interface Decoration {
  image?: ImageLayer;
  overlay?: OverlayLayer;
}

/** The table from cell to point of a set whose `rows` are not ascending; `undefined` when they are. */
export function lookupOf(rows: Uint32Array, total: number): Int32Array | undefined {
  let up = true;
  for (let i = 1; i < rows.length; i++) {
    if ((rows[i] as number) <= (rows[i - 1] as number)) {
      up = false;
      break;
    }
  }
  if (up) return undefined;
  const out = new Int32Array(total).fill(-1);
  for (let i = 0; i < rows.length; i++) out[rows[i] as number] = i;
  return out;
}

/** The place of a cell among the points of a set, or -1. */
export function pointIndex(set: PointSet, row: number): number {
  const rows = set.rows;
  if (rows === null) return row >= 0 && row < set.n ? row : -1;
  if (set.inverse !== undefined) return row >= 0 && row < set.inverse.length ? (set.inverse[row] as number) : -1;
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const v = rows[mid] as number;
    if (v === row) return mid;
    if (v < row) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

/** The rank of the points of a subset of the cells: the order of the whole data set, squeezed onto the subset. */
export function subsetRank(globalRank: Uint32Array, rows: Uint32Array | null, n: number): Uint32Array {
  if (rows === null) return globalRank;
  const rank = new Uint32Array(n);
  const total = globalRank.length;
  for (let i = 0; i < n; i++) rank[i] = Math.min(n - 1, Math.floor(((globalRank[rows[i] as number] as number) * n) / total));
  return rank;
}
