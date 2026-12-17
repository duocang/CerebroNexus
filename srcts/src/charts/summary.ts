// From columns to the inputs of the charts: the numbers of a violin, the
// counts of two columns for a bar or a Sankey. The pages that show a chart call
// these on the columns they hold; no request and no R is involved.
import type { CategoricalColumn, Mask, Numbers } from "@cnx/derive";
import type { BarSpec, SankeySpec, ViolinPanel, ViolinShape } from "./types";

/** Values per group above which the shape of a violin comes from this many mid quantiles instead of all values. */
export const SHAPE_SAMPLE = 4096;
/** Evenly spaced points of a violin's shape. */
export const SHAPE_POINTS = 96;

const MISSING_INT = -2147483648;
const EPS = Number.EPSILON;

function fuzzyFloor(x: number): number {
  return Math.floor(x * (1 + 4 * EPS));
}

/** The type 7 quantile (the default of R) of a sorted, non-empty array. */
export function quantile7(sorted: ArrayLike<number>, p: number): number {
  const index = (sorted.length - 1) * p;
  const lo = fuzzyFloor(index);
  const a = sorted[lo] as number;
  const b = sorted[Math.min(Math.ceil(index), sorted.length - 1)] as number;
  const h = index - lo;
  return h > 0 && b !== a ? (1 - h) * a + h * b : a;
}

/** The type 8 quantile (a = b = 1/3) of a sorted, non-empty array. */
export function quantile8(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length;
  const position = 1 / 3 + p * (n + 1 / 3);
  const j = fuzzyFloor(position);
  let h = position - j;
  if (Math.abs(h) < 4 * EPS) h = 0;
  const lower = sorted[Math.min(Math.max(j, 1), n) - 1] as number;
  const upper = sorted[Math.min(j + 1, n) - 1] as number;
  if (h === 1) return upper;
  return h > 0 && h < 1 && lower !== upper ? (1 - h) * lower + h * upper : lower;
}

/**
 * A Gaussian kernel density over [lo, hi] with Silverman's bandwidth, scaled
 * to a largest value of 1 so that every violin has the same width. `null`
 * when there are fewer than two values or all are equal.
 */
export function violinShape(sample: ArrayLike<number>, lo: number, hi: number, points = SHAPE_POINTS): ViolinShape | null {
  const n = sample.length;
  if (n < 2 || !(hi > lo)) return null;
  let sum = 0;
  for (let i = 0; i < n; i++) sum += sample[i] as number;
  const mean = sum / n;
  let ss = 0;
  for (let i = 0; i < n; i++) ss += ((sample[i] as number) - mean) ** 2;
  const sd = Math.sqrt(ss / (n - 1));
  const sorted = Float64Array.from(sample).sort();
  const iqr = quantile7(sorted, 0.75) - quantile7(sorted, 0.25);
  let spread = Math.min(sd, iqr / 1.349);
  if (!(spread > 0)) spread = sd;
  const bandwidth = 1.059 * spread * n ** -0.2;
  if (!Number.isFinite(bandwidth) || !(bandwidth > 0)) return null;
  const density = new Float64Array(points);
  let top = 0;
  for (let k = 0; k < points; k++) {
    const at = lo + ((hi - lo) * k) / (points - 1);
    let acc = 0;
    // Equal neighbours have the same kernel. Keep the original addition
    // order, including rounding at each step.
    for (let i = 0; i < n;) {
      const value = sample[i] as number;
      const z = (at - value) / bandwidth;
      const term = Math.exp(-0.5 * z * z);
      do {
        acc += term;
        i++;
      } while (i < n && sample[i] === value);
    }
    density[k] = acc;
    if (acc > top) top = acc;
  }
  if (!(top > 0)) return null;
  for (let k = 0; k < points; k++) density[k] = Math.round(((density[k] as number) / top) * 1000) / 1000;
  return { lo, hi, density };
}

export interface ViolinInput {
  values: Numbers;
  group: CategoricalColumn;
  /** The name of every level of `group`. */
  levels: readonly string[];
  /** The colour of every level of `group`. */
  colors: readonly string[];
  /** Only the cells that are 1. */
  mask?: Mask;
  title?: string;
  /** The most values per group that the shape is made from (default 4096). */
  sample?: number;
}

// Counts such as nUMI have many repeated small integers. Keep exactly
// the same sorted doubles and quantile code, with bounded scratch space.
function sortCounts(values: Float64Array): void {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] as number;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (hi - lo >= Math.min(65536, values.length)) {
    values.sort();
    return;
  }
  const counts = new Uint32Array(hi - lo + 1);
  for (let i = 0; i < values.length; i++) counts[(values[i] as number) - lo]!++;
  let at = 0;
  for (let i = 0; i < counts.length; i++) {
    const n = counts[i] as number;
    if (n) values.fill(lo + i, at, at + n);
    at += n;
  }
}

/**
 * The violins of one numeric column by the levels of a group. n, mean,
 * quartiles, fences (Tukey: the most extreme values within 1.5 IQR of the box),
 * minimum and maximum come from all finite values; the shape from them, or
 * from `sample` mid quantiles when a group has more. A group without a finite
 * value is left out, the others keep the order of the levels.
 */
export function violinPanelOf(input: ViolinInput): ViolinPanel {
  const { values, group, mask } = input;
  const limit = input.sample ?? SHAPE_SAMPLE;
  const zeros = new Uint32Array(group.nLevels);
  const per: number[][] = Array.from({ length: group.nLevels }, () => []);
  for (let i = 0; i < values.length; i++) {
    if (mask !== undefined && mask[i] !== 1) continue;
    const v = values[i] as number;
    if (!Number.isFinite(v) || (values instanceof Int32Array && v === MISSING_INT)) continue;
    const g = group.codes[i] as number;
    if (g >= group.nLevels) continue;
    if (Object.is(v, 0)) zeros[g]!++;
    else (per[g] as number[]).push(v);
  }
  const out = { groups: [] as string[], colors: [] as string[], n: [] as number[], mean: [] as number[], q1: [] as number[], median: [] as number[], q3: [] as number[], lowerFence: [] as number[], upperFence: [] as number[], min: [] as number[], max: [] as number[], approximate: [] as boolean[], shapes: [] as (ViolinShape | null)[] };
  per.forEach((list, g) => {
    const zeroCount = zeros[g] as number;
    const n = list.length + zeroCount;
    if (n === 0) return;
    // A dense expression column often has mostly zeros. Only sort the
    // remaining values, keeping negatives and -0 before the implicit +0s.
    const sorted = new Float64Array(n);
    const tail = sorted.subarray(zeroCount);
    tail.set(list);
    if (values instanceof Int32Array && tail.length >= 4096) sortCounts(tail);
    else tail.sort();
    if (zeroCount && tail.length && (tail[0]! < 0 || Object.is(tail[0], -0))) {
      let neg = 0;
      while (neg < tail.length && (tail[neg]! < 0 || Object.is(tail[neg], -0))) neg++;
      sorted.copyWithin(0, zeroCount, zeroCount + neg);
      sorted.fill(0, neg, neg + zeroCount);
    }
    const q1 = quantile7(sorted, 0.25);
    const q3 = quantile7(sorted, 0.75);
    const iqr = q3 - q1;
    let lower = sorted[0] as number;
    for (let i = 0; i < n; i++) {
      if ((sorted[i] as number) >= q1 - 1.5 * iqr) {
        lower = sorted[i] as number;
        break;
      }
    }
    let upper = sorted[n - 1] as number;
    for (let i = n - 1; i >= 0; i--) {
      if ((sorted[i] as number) <= q3 + 1.5 * iqr) {
        upper = sorted[i] as number;
        break;
      }
    }
    let sum = 0;
    for (const v of list) sum += v;
    const approximate = n > limit;
    const sample = approximate ? new Float64Array(limit) : sorted;
    if (approximate) for (let k = 0; k < sample.length; k++) sample[k] = quantile8(sorted, (k + 0.5) / limit);
    out.groups.push(input.levels[g] ?? String(g));
    out.colors.push(input.colors[g] ?? "");
    out.n.push(n);
    out.mean.push(sum / n);
    out.q1.push(q1);
    out.median.push(quantile7(sorted, 0.5));
    out.q3.push(q3);
    out.lowerFence.push(lower);
    out.upperFence.push(upper);
    out.min.push(sorted[0] as number);
    out.max.push(sorted[n - 1] as number);
    out.approximate.push(approximate);
    out.shapes.push(violinShape(sample, sorted[0] as number, sorted[n - 1] as number));
  });
  return { ...(input.title === undefined ? {} : { title: input.title }), ...out };
}

/** Cells in each pair of levels, `counts[i * second.nLevels + j]`; with a mask, the cells that are 1. */
export function crossCounts(first: CategoricalColumn, second: CategoricalColumn, mask?: Mask): Uint32Array {
  if (first.codes.length !== second.codes.length) throw new RangeError(`the columns have ${first.codes.length} and ${second.codes.length} cells`);
  const out = new Uint32Array(first.nLevels * second.nLevels);
  for (let p = 0; p < first.codes.length; p++) {
    if (mask !== undefined && mask[p] !== 1) continue;
    const i = first.codes[p] as number;
    const j = second.codes[p] as number;
    if (i < first.nLevels && j < second.nLevels) out[i * second.nLevels + j] = (out[i * second.nLevels + j] as number) + 1;
  }
  return out;
}

export interface CrossInput {
  firstLevels: readonly string[];
  secondLevels: readonly string[];
  /** From `crossCounts`. */
  counts: Uint32Array;
  /** The colour of every level of the first and of the second column. */
  firstColors: readonly string[];
  secondColors: readonly string[];
  firstTitle?: string;
  secondTitle?: string;
}

/** Stacked bars of two columns: one bar per level of the first, segments by the second; `percent` makes the heights shares of the cells in the bar. */
export function barOfCounts(input: CrossInput, percent: boolean): BarSpec {
  const n1 = input.firstLevels.length;
  const n2 = input.secondLevels.length;
  const totals = Array.from({ length: n1 }, (_, i) => {
    let t = 0;
    for (let j = 0; j < n2; j++) t += input.counts[i * n2 + j] as number;
    return t;
  });
  const used = input.secondLevels.map((_, j) => input.firstLevels.some((__, i) => (input.counts[i * n2 + j] as number) > 0));
  const keep = input.secondLevels.map((_, j) => j).filter((j) => used[j]);
  const raw = keep.map((j) => Array.from({ length: n1 }, (_, i) => input.counts[i * n2 + j] as number));
  return {
    kind: "bar",
    categories: input.firstLevels,
    series: keep.map((j) => input.secondLevels[j] as string),
    colors: keep.map((j) => input.secondColors[j] ?? ""),
    values: percent ? raw.map((row) => row.map((v, i) => ((totals[i] as number) > 0 ? v / (totals[i] as number) : 0))) : raw,
    ...(percent ? { counts: raw } : {}),
    percent,
    yTitle: percent ? "Percent of cells" : "Number of cells",
    ...(input.secondTitle === undefined ? {} : { legendTitle: input.secondTitle }),
  };
}

/** A Sankey of two columns: the levels that have cells, a link per pair with cells. */
export function sankeyOfCounts(input: CrossInput): SankeySpec {
  const n2 = input.secondLevels.length;
  const rows = input.firstLevels.map((_, i) => i).filter((i) => input.secondLevels.some((__, j) => (input.counts[i * n2 + j] as number) > 0));
  const cols = input.secondLevels.map((_, j) => j).filter((j) => input.firstLevels.some((__, i) => (input.counts[i * n2 + j] as number) > 0));
  const links: SankeySpec["links"][number][] = [];
  rows.forEach((i, s) => {
    cols.forEach((j, t) => {
      const value = input.counts[i * n2 + j] as number;
      if (value > 0) links.push({ source: s, target: t, value });
    });
  });
  return {
    kind: "sankey",
    sources: rows.map((i) => input.firstLevels[i] as string),
    targets: cols.map((j) => input.secondLevels[j] as string),
    sourceColors: rows.map((i) => input.firstColors[i] ?? ""),
    targetColors: cols.map((j) => input.secondColors[j] ?? ""),
    links,
    ...(input.firstTitle === undefined ? {} : { firstTitle: input.firstTitle }),
    ...(input.secondTitle === undefined ? {} : { secondTitle: input.secondTitle }),
  };
}
