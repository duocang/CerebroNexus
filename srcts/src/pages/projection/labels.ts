// Where the label of each group goes on a projection (the old Viewer's "Group labels"): the middle of the
// cells of the group that are drawn, the median of each coordinate. A data set of 200,000 cells or more
// takes the median from a histogram of 2,048 bins, as the old Viewer did, so that a million cells need one
// pass and no sort.
import type { Bounds } from "@cnx/state";

export interface Anchor {
  /** The level of the colour column. */
  level: number;
  /** In the coordinates of the projection. */
  x: number;
  y: number;
  /** Cells of the group that are drawn. */
  n: number;
}

/** From this many cells the median is read from a histogram. */
export const EXACT_BELOW = 200_000;
export const BINS = 2048;
/** More groups than this are not labelled: the labels would only cover the picture. */
export const MOST_LABELS = 200;

function medianOf(values: Float32Array): number {
  const sorted = values.slice().sort();
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/**
 * The middle of every group's drawn cells. `drawn` is 1 for a cell that is drawn (`null`: every cell); a cell
 * with no code (`>= nLevels`) or with a coordinate that is not a number is left out.
 */
export function groupAnchors(xy: Float32Array, codes: ArrayLike<number>, nLevels: number, drawn: Uint8Array | null, bounds: Bounds): Anchor[] {
  const n = codes.length;
  if (nLevels === 0 || nLevels > MOST_LABELS) return [];
  const take = (i: number): number => {
    if (drawn !== null && drawn[i] !== 1) return -1;
    const c = codes[i] as number;
    if (c >= nLevels || !Number.isFinite(xy[i * 2]) || !Number.isFinite(xy[i * 2 + 1])) return -1;
    return c;
  };
  const counts = new Uint32Array(nLevels);
  for (let i = 0; i < n; i++) {
    const c = take(i);
    if (c >= 0) counts[c] = (counts[c] as number) + 1;
  }
  const out: Anchor[] = [];
  if (n < EXACT_BELOW) {
    const xs = Array.from(counts, (c) => new Float32Array(c));
    const ys = Array.from(counts, (c) => new Float32Array(c));
    const at = new Uint32Array(nLevels);
    for (let i = 0; i < n; i++) {
      const c = take(i);
      if (c < 0) continue;
      const k = at[c] as number;
      (xs[c] as Float32Array)[k] = xy[i * 2] as number;
      (ys[c] as Float32Array)[k] = xy[i * 2 + 1] as number;
      at[c] = k + 1;
    }
    for (let l = 0; l < nLevels; l++) if ((counts[l] as number) > 0) out.push({ level: l, x: medianOf(xs[l] as Float32Array), y: medianOf(ys[l] as Float32Array), n: counts[l] as number });
    return out;
  }
  const [[x0, x1], [y0, y1]] = bounds;
  const wx = Math.max(x1 - x0, 1e-30);
  const wy = Math.max(y1 - y0, 1e-30);
  const hx = new Uint32Array(nLevels * BINS);
  const hy = new Uint32Array(nLevels * BINS);
  const bin = (v: number, lo: number, w: number): number => Math.min(BINS - 1, Math.max(0, Math.floor(((v - lo) / w) * BINS)));
  for (let i = 0; i < n; i++) {
    const c = take(i);
    if (c < 0) continue;
    const bx = c * BINS + bin(xy[i * 2] as number, x0, wx);
    const by = c * BINS + bin(xy[i * 2 + 1] as number, y0, wy);
    hx[bx] = (hx[bx] as number) + 1;
    hy[by] = (hy[by] as number) + 1;
  }
  const middle = (h: Uint32Array, level: number, total: number, lo: number, w: number): number => {
    const half = total / 2;
    let sum = 0;
    for (let b = 0; b < BINS; b++) {
      sum += h[level * BINS + b] as number;
      if (sum >= half) return lo + ((b + 0.5) / BINS) * w;
    }
    return lo + w / 2;
  };
  for (let l = 0; l < nLevels; l++) {
    const total = counts[l] as number;
    if (total > 0) out.push({ level: l, x: middle(hx, l, total, x0, wx), y: middle(hy, l, total, y0, wy), n: total });
  }
  return out;
}
