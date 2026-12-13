// The numbers behind "Distribution along pseudotime" (TRJ-011): a Gaussian density of the pseudotime of
// the cells of each level of a grouping column, and the normal-kernel smoother of a numeric variable. Both
// follow R (`stats::density` with its default bandwidth, `stats::ksmooth`), which the old page called.

/** The grid size of both curves. */
export const CURVE_POINTS = 512;
/** R's `bw.nrd0`: a rule of thumb that does not trust a heavy tail. */
export function bandwidthNrd0(x: ArrayLike<number>): number {
  const n = x.length;
  if (n < 2) return 1;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += x[i] as number;
  const mean = sum / n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += ((x[i] as number) - mean) ** 2;
  const sd = Math.sqrt(ss / (n - 1));
  const sorted = Float64Array.from(x).sort();
  const q = (p: number): number => {
    const h = (n - 1) * p;
    const lo = Math.floor(h);
    const hi = Math.min(n - 1, lo + 1);
    return (sorted[lo] as number) + (h - lo) * ((sorted[hi] as number) - (sorted[lo] as number));
  };
  let lo = Math.min(sd, (q(0.75) - q(0.25)) / 1.34);
  if (lo === 0) lo = sd !== 0 ? sd : Math.abs(sorted[0] as number) !== 0 ? Math.abs(sorted[0] as number) : 1;
  return 0.9 * lo * n ** -0.2;
}

export interface Curve {
  x: Float64Array;
  y: Float64Array;
}

/**
 * The Gaussian density of `values` on `CURVE_POINTS` points from `min - 3 bw` to `max + 3 bw`, as `density` gives
 * it: the values are put on a grid twice as fine by linear binning and smoothed there, which makes the work
 * independent of how many cells there are.
 */
export function gaussianDensity(values: ArrayLike<number>): Curve {
  const n = values.length;
  const bw = bandwidthNrd0(values);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = values[i] as number;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const from = lo - 3 * bw;
  const to = hi + 3 * bw;
  const m = 2 * CURVE_POINTS;
  const a = from - 4 * bw;
  const b = to + 4 * bw;
  const step = (b - a) / (m - 1);
  const bins = new Float64Array(m);
  for (let i = 0; i < n; i++) {
    const p = ((values[i] as number) - a) / step;
    const k = Math.floor(p);
    const f = p - k;
    if (k >= 0 && k < m - 1) {
      bins[k] = (bins[k] as number) + (1 - f);
      bins[k + 1] = (bins[k + 1] as number) + f;
    }
  }
  const reach = Math.ceil((4 * bw) / step);
  const kernel = new Float64Array(reach + 1);
  for (let d = 0; d <= reach; d++) kernel[d] = Math.exp(-0.5 * ((d * step) / bw) ** 2) / (bw * Math.sqrt(2 * Math.PI) * n);
  const grid = new Float64Array(m);
  for (let k = 0; k < m; k++) {
    let s = 0;
    for (let j = Math.max(0, k - reach); j <= Math.min(m - 1, k + reach); j++) s += (bins[j] as number) * (kernel[Math.abs(j - k)] as number);
    grid[k] = s;
  }
  const x = new Float64Array(CURVE_POINTS);
  const y = new Float64Array(CURVE_POINTS);
  for (let k = 0; k < CURVE_POINTS; k++) {
    const xv = from + ((to - from) * k) / (CURVE_POINTS - 1);
    const p = (xv - a) / step;
    const j = Math.min(m - 2, Math.max(0, Math.floor(p)));
    const f = p - j;
    x[k] = xv;
    y[k] = (grid[j] as number) * (1 - f) + (grid[j + 1] as number) * f;
  }
  return { x, y };
}

/** R's scale of the normal kernel: the bandwidth is the interquartile range of the kernel, not its sd. */
const NORMAL_SCALE = 0.3706506;
const DIRECT_LIMIT = 20_000;
const BINS = 8192;

/**
 * `ksmooth(x, y, "normal", bandwidth, n.points = 512)`: the kernel-weighted mean of `y` at 512 points over the
 * range of `x`. Up to 20,000 cells every cell counts; beyond that the cells are first summed into 8,192 bins of
 * `x`, whose centres stand for them (the curve cannot see a difference smaller than a bin).
 */
export function kernelSmooth(x: ArrayLike<number>, y: ArrayLike<number>, bandwidth: number): Curve {
  const n = Math.min(x.length, y.length);
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < n; i++) {
    const v = x[i] as number;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const px = new Float64Array(CURVE_POINTS);
  const py = new Float64Array(CURVE_POINTS).fill(Number.NaN);
  for (let k = 0; k < CURVE_POINTS; k++) px[k] = lo + ((hi - lo) * k) / (CURVE_POINTS - 1);
  if (n === 0) return { x: px, y: py };
  // points as (position, weight, weighted sum), sorted by position
  let pos: Float64Array;
  let weight: Float64Array;
  let total: Float64Array;
  if (n <= DIRECT_LIMIT) {
    const order = Uint32Array.from({ length: n }, (_, i) => i).sort((p, q) => (x[p] as number) - (x[q] as number));
    pos = new Float64Array(n);
    weight = new Float64Array(n).fill(1);
    total = new Float64Array(n);
    order.forEach((src, i) => {
      pos[i] = x[src] as number;
      const v = y[src] as number;
      // a missing value is no observation
      weight[i] = Number.isNaN(v) ? 0 : 1;
      total[i] = Number.isNaN(v) ? 0 : v;
    });
  } else {
    const width = (hi - lo) / BINS || 1;
    pos = new Float64Array(BINS);
    weight = new Float64Array(BINS);
    total = new Float64Array(BINS);
    for (let k = 0; k < BINS; k++) pos[k] = lo + (k + 0.5) * width;
    for (let i = 0; i < n; i++) {
      const v = y[i] as number;
      if (Number.isNaN(v)) continue;
      const k = Math.min(BINS - 1, Math.floor(((x[i] as number) - lo) / width));
      weight[k] = (weight[k] as number) + 1;
      total[k] = (total[k] as number) + v;
    }
  }
  const sd = NORMAL_SCALE * bandwidth;
  const cutoff = 4 * sd;
  let start = 0;
  for (let k = 0; k < CURVE_POINTS; k++) {
    const at = px[k] as number;
    while (start < pos.length && (pos[start] as number) < at - cutoff) start++;
    let num = 0;
    let den = 0;
    for (let j = start; j < pos.length && (pos[j] as number) <= at + cutoff; j++) {
      const w = Math.exp(-0.5 * (((pos[j] as number) - at) / sd) ** 2);
      const cells = weight[j] as number;
      if (cells === 0) continue;
      // `total` already sums the cells of the point, so the weight applies to their mean times their number
      num += w * (total[j] as number);
      den += w * cells;
    }
    if (den > 0) py[k] = num / den;
  }
  return { x: px, y: py };
}
