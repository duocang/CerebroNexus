// The geometry of the group outlines and group labels of a section (SPT-016, SPT-017): the convex hull of the cells
// of each level, and the middle of each level's cells where its name is written. Pure functions of the points.

/**
 * The convex hull of some points, counter-clockwise, or `null` when they have fewer than three corners (one or two
 * points, or points on a line). `idx` lists the points of `xy` to use. Points inside the polygon of the eight extreme
 * points cannot be corners, so most of a large group is dropped before the sort.
 */
export function convexHull(xy: Float32Array, idx: ArrayLike<number>): Float32Array | null {
  const n = idx.length;
  if (n < 3) return null;
  const X = (k: number): number => xy[(idx[k] as number) * 2] as number;
  const Y = (k: number): number => xy[(idx[k] as number) * 2 + 1] as number;
  // the extremes along x, y, x + y and x - y
  const best = [0, 0, 0, 0, 0, 0, 0, 0];
  for (let k = 1; k < n; k++) {
    const x = X(k);
    const y = Y(k);
    if (x < X(best[0] as number)) best[0] = k;
    if (x > X(best[1] as number)) best[1] = k;
    if (y < Y(best[2] as number)) best[2] = k;
    if (y > Y(best[3] as number)) best[3] = k;
    if (x + y < X(best[4] as number) + Y(best[4] as number)) best[4] = k;
    if (x + y > X(best[5] as number) + Y(best[5] as number)) best[5] = k;
    if (x - y < X(best[6] as number) - Y(best[6] as number)) best[6] = k;
    if (x - y > X(best[7] as number) - Y(best[7] as number)) best[7] = k;
  }
  const kept: number[] = [];
  const core = hullOfIndices(Array.from(new Set(best)), X, Y);
  for (let k = 0; k < n; k++) if (core === null || !strictlyInside(core, X(k), Y(k), X, Y)) kept.push(k);
  const hull = hullOfIndices(kept, X, Y);
  if (hull === null) return null;
  const out = new Float32Array(hull.length * 2);
  hull.forEach((k, i) => {
    out[i * 2] = X(k);
    out[i * 2 + 1] = Y(k);
  });
  return out;
}

const cross = (ox: number, oy: number, ax: number, ay: number, bx: number, by: number): number => (ax - ox) * (by - oy) - (ay - oy) * (bx - ox);

/** Whether a point is inside a convex polygon (counter-clockwise, given by indices) and not on its edge. */
function strictlyInside(poly: number[], x: number, y: number, X: (k: number) => number, Y: (k: number) => number): boolean {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as number;
    const b = poly[(i + 1) % poly.length] as number;
    if (cross(X(a), Y(a), X(b), Y(b), x, y) <= 0) return false;
  }
  return true;
}

/** Andrew's monotone chain over the indices `ks`; `null` for fewer than three corners. */
function hullOfIndices(ks: number[], X: (k: number) => number, Y: (k: number) => number): number[] | null {
  const pts = [...ks].sort((a, b) => X(a) - X(b) || Y(a) - Y(b));
  if (pts.length < 3) return null;
  const lower: number[] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(X(lower[lower.length - 2] as number), Y(lower[lower.length - 2] as number), X(lower[lower.length - 1] as number), Y(lower[lower.length - 1] as number), X(p), Y(p)) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: number[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i] as number;
    while (upper.length >= 2 && cross(X(upper[upper.length - 2] as number), Y(upper[upper.length - 2] as number), X(upper[upper.length - 1] as number), Y(upper[upper.length - 1] as number), X(p), Y(p)) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);
  return hull.length < 3 ? null : hull;
}

/** The two vertex numbers of each side of a closed outline of `n` vertices. */
export function ringOf(n: number): Uint32Array {
  const out = new Uint32Array(n * 2);
  for (let i = 0; i < n; i++) {
    out[i * 2] = i;
    out[i * 2 + 1] = (i + 1) % n;
  }
  return out;
}

export interface Hull {
  level: number;
  xy: Float32Array;
  ring: Uint32Array;
}

/**
 * The hull of every level that has at least three cells that are not on a line. `codes` is the level of each point,
 * `shown` (one byte for each point, or `null` for all) says which points count.
 */
export function levelHulls(xy: Float32Array, codes: ArrayLike<number>, nLevels: number, shown: Uint8Array | null): Hull[] {
  const n = xy.length / 2;
  const count = new Uint32Array(nLevels + 1);
  for (let i = 0; i < n; i++) if (shown === null || shown[i] === 1) count[(codes[i] as number) + 1] = (count[(codes[i] as number) + 1] as number) + 1;
  for (let l = 0; l < nLevels; l++) count[l + 1] = (count[l + 1] as number) + (count[l] as number);
  const order = new Uint32Array(count[nLevels] as number);
  const next = count.slice(0, nLevels);
  for (let i = 0; i < n; i++) {
    if (shown !== null && shown[i] !== 1) continue;
    const l = codes[i] as number;
    order[next[l] as number] = i;
    next[l] = (next[l] as number) + 1;
  }
  const out: Hull[] = [];
  for (let l = 0; l < nLevels; l++) {
    const part = order.subarray(count[l] as number, count[l + 1] as number);
    const xyh = convexHull(xy, part);
    if (xyh !== null) out.push({ level: l, xy: xyh, ring: ringOf(xyh.length / 2) });
  }
  return out;
}

/** Points at least this many make the middle of a level come from a histogram (as the old Viewer did). */
export const EXACT_MIDDLE_MAX = 200_000;
const BINS = 256;

/** The middle of the points of each level, x and y apart; a level without points is missing. */
export function levelMiddles(xy: Float32Array, codes: ArrayLike<number>, nLevels: number, bounds: readonly [readonly [number, number], readonly [number, number]]): Array<{ level: number; x: number; y: number }> {
  const n = xy.length / 2;
  const out: Array<{ level: number; x: number; y: number }> = [];
  if (n >= EXACT_MIDDLE_MAX) {
    const [[x0, x1], [y0, y1]] = bounds;
    const hx = new Uint32Array(nLevels * BINS);
    const hy = new Uint32Array(nLevels * BINS);
    const count = new Uint32Array(nLevels);
    const bin = (v: number, lo: number, hi: number): number => Math.max(0, Math.min(BINS - 1, Math.floor(((v - lo) / Math.max(hi - lo, Number.EPSILON)) * BINS)));
    for (let i = 0; i < n; i++) {
      const l = codes[i] as number;
      hx[l * BINS + bin(xy[i * 2] as number, x0, x1)] = (hx[l * BINS + bin(xy[i * 2] as number, x0, x1)] as number) + 1;
      hy[l * BINS + bin(xy[i * 2 + 1] as number, y0, y1)] = (hy[l * BINS + bin(xy[i * 2 + 1] as number, y0, y1)] as number) + 1;
      count[l] = (count[l] as number) + 1;
    }
    const middle = (h: Uint32Array, l: number, lo: number, hi: number): number => {
      const target = Math.floor((count[l] as number) / 2) + 1;
      let sum = 0;
      for (let b = 0; b < BINS; b++) {
        sum += h[l * BINS + b] as number;
        if (sum >= target) return lo + ((b + 0.5) / BINS) * (hi - lo);
      }
      return (lo + hi) / 2;
    };
    for (let l = 0; l < nLevels; l++) if ((count[l] as number) > 0) out.push({ level: l, x: middle(hx, l, x0, x1), y: middle(hy, l, y0, y1) });
    return out;
  }
  const xs: number[][] = Array.from({ length: nLevels }, () => []);
  const ys: number[][] = Array.from({ length: nLevels }, () => []);
  for (let i = 0; i < n; i++) {
    const l = codes[i] as number;
    (xs[l] as number[]).push(xy[i * 2] as number);
    (ys[l] as number[]).push(xy[i * 2 + 1] as number);
  }
  const mid = (a: number[]): number => {
    const s = Float64Array.from(a).sort();
    return s[s.length >> 1] as number;
  };
  for (let l = 0; l < nLevels; l++) if ((xs[l] as number[]).length > 0) out.push({ level: l, x: mid(xs[l] as number[]), y: mid(ys[l] as number[]) });
  return out;
}
