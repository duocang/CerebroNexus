// The range of a continuous colouring and how much of the two ends it cuts off
// (LNK-032). The colour ramp runs from the clip's quantile to the quantile of
// 1 minus the clip (type 7, the default of R and numpy) instead of from the
// smallest to the largest value, so that one extreme cell does not take the top
// of the scale; the values beyond the ends take the colour of the end.
import type { Numbers } from "@cnx/derive";
import type { GeneRecord } from "@cnx/protocol";

/** The shares of the cells cut off at each end that the colour range offers: none, 1, 2 and 5 per cent. */
export const CLIPS = [0, 0.01, 0.02, 0.05] as const;
export type Clip = (typeof CLIPS)[number];
/** What the data set's author did not say otherwise: 1 to 99 per cent. */
export const DEFAULT_CLIP: Clip = 0.01;

export function isClip(x: unknown): x is Clip {
  return typeof x === "number" && (CLIPS as readonly number[]).includes(x);
}

/** The label of a clip, as the range menu writes it: "Full range", "1-99%", "2-98%", "5-95%". */
export function clipLabel(clip: Clip): string {
  if (clip === 0) return "Full range";
  const low = Math.round(clip * 100);
  return `${low}-${100 - low}%`;
}

export interface ColourRange {
  /** The smallest and the largest value there is. */
  min: number;
  max: number;
  /** The ends of the colour ramp. */
  lo: number;
  hi: number;
  /** The ends cut off some values, so the bar is marked "<=" and ">=". */
  clipped: boolean;
}

/** The values in order, as the order statistics `at(0)` to `at(count - 1)`. */
export interface Ordered {
  count: number;
  at(i: number): number;
}

/** The type 7 quantile (the default of R and of numpy) of ordered values: a straight line between the two neighbours. */
export function quantileAt(o: Ordered, p: number): number {
  const h = Math.round((o.count - 1) * p * 1e9) / 1e9;
  const i = Math.floor(h);
  const a = o.at(i);
  return h === i || i + 1 >= o.count ? a : a + (h - i) * (o.at(i + 1) - a);
}

function trim(o: Ordered, clip: Clip): ColourRange {
  if (o.count === 0) return { min: 0, max: 0, lo: 0, hi: 0, clipped: false };
  const min = o.at(0);
  const max = o.at(o.count - 1);
  if (clip <= 0) return { min, max, lo: min, hi: max, clipped: false };
  const lo = quantileAt(o, clip);
  const hi = quantileAt(o, 1 - clip);
  // a column that is nearly constant has nothing to spread: the whole range is shown
  if (!(hi > lo)) return { min, max, lo: min, hi: max, clipped: false };
  return { min, max, lo, hi, clipped: true };
}

const isMissing = (v: number, values: Numbers): boolean => !Number.isFinite(v) || (values instanceof Int32Array && v === -2147483648);

/** The finite values of a column, ascending. */
export function sortedFinite(values: Numbers): Float64Array {
  let k = 0;
  const out = new Float64Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i] as number;
    if (!isMissing(v, values)) out[k++] = v;
  }
  return out.subarray(0, k).sort();
}

/** The range of a column, from its sorted finite values. */
export function rangeOfSorted(sorted: Float64Array, clip: Clip): ColourRange {
  return trim({ count: sorted.length, at: (i) => sorted[i] as number }, clip);
}

/**
 * The range of a gene over all `n` cells of the data set: the record lists the
 * cells that have a value, every other cell has 0.
 */
export function rangeOfRecord(record: GeneRecord, n: number, clip: Clip): ColourRange {
  const nonzero = Float64Array.from(record.values).sort();
  let below = 0;
  while (below < nonzero.length && (nonzero[below] as number) < 0) below++;
  const zeros = Math.max(0, n - nonzero.length);
  const at = (i: number): number => (i < below ? (nonzero[i] as number) : i < below + zeros ? 0 : (nonzero[i - zeros] as number));
  return trim({ count: below + zeros + (nonzero.length - below), at }, clip);
}

/** What a column's values are as the renderer reads them: floats, a missing value as NaN. */
export function asFloats(values: Numbers): Float32Array {
  const out = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) {
    const v = values[i] as number;
    out[i] = isMissing(v, values) ? Number.NaN : v;
  }
  return out;
}
