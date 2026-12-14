// The automatic contrast and the histogram of a channel (VIV-14, VIV-105, VIV-106, spec 8.2): from the coarsest level of
// the picture, once every tile of it holds the channel. As Viv's `getChannelStats` (and the old Viewer's 8.8.0) the
// window is the 0.05th to the 99.95th percentile of the pixels above zero (the old Viewer's rule: a negative sample
// does not count), so a slide that is mostly black
// background gets a window that fits its tissue and a few saturated pixels do not stretch it. A level of many tiles is
// read on a grid: of a tile, every `step`-th pixel of every `step`-th row, `step` being the whole part of the square
// root of the pixels in it over 65,536 (1 for a tile of 256 x 256), the same samples the old Viewer took.
import { tileBox, tileGrid } from "./tiles";
import type { TileLevel } from "./tiles";
import type { ChannelDtype } from "./channels";

/** Counts of the non-zero values in equal bins from the smallest to the largest. */
export interface Histogram {
  counts: Uint32Array;
  /** The smallest and the largest value counted; the bins are equal parts between them. */
  lo: number;
  hi: number;
}

export interface ChannelStats {
  /** The automatic window: the 0.05th and the 99.95th percentile of the non-zero samples, `hi` above `lo`. */
  auto: readonly [number, number];
  /** The smallest and the largest sample read, zeros included: what the sliders span. */
  dataMin: number;
  dataMax: number;
  hist: Histogram;
}

/** The samples of one tile of one channel, rows from the top (a `DecodedTile` of the store fits). */
export interface StatTile {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** Bins of the histogram. */
export const HIST_BINS = 64;
/** The shares of the samples above zero at which the automatic window begins and ends. */
export const AUTO_LOW = 0.0005;
export const AUTO_HIGH = 0.9995;
/** Samples a tile is read down to, about (a tile with more is read every `step` pixels). */
const TILE_SAMPLES = 65536;

/** The value at the share `p` (0 to 1) of an ascending list, taken at the nearest place; 0 for an empty list. */
export function percentile(sorted: ArrayLike<number>, p: number): number {
  if (sorted.length === 0) return 0;
  const at = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[at] as number;
}

/** The counts of ascending values in `bins` equal bins from the first to the last. */
export function histogramOf(sorted: ArrayLike<number>, bins: number = HIST_BINS): Histogram {
  const counts = new Uint32Array(bins);
  const lo = sorted[0] ?? 0;
  const top = sorted[sorted.length - 1] ?? 0;
  const span = top > lo ? top - lo : 1;
  for (let i = 0; i < sorted.length; i++) counts[Math.min(bins - 1, Math.floor((((sorted[i] as number) - lo) / span) * bins))]!++;
  return { counts, lo, hi: top > lo ? top : lo + 1 };
}

/**
 * The statistics of one channel from the tiles of a level. `tileAt(column, row)` is the tile, or `null` where the
 * file has none; every tile of the level has to be answered (it is never `undefined`: the caller waits until it has
 * them all). Samples that are not numbers (`NaN`) are left out. `null` when there is no sample at all (every tile
 * missing). A channel of zeros has the window 0 to 1 (a float: 0 to 1e-6) and all its counts in the first bin.
 */
export function channelStats(level: TileLevel, dtype: ChannelDtype, tileAt: (x: number, y: number) => StatTile | null): ChannelStats | null {
  const { cols, rows } = tileGrid(level);
  const values: number[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const tile = tileAt(x, y);
      if (tile === null) continue;
      const box = tileBox(level, x, y);
      const w = Math.min(box.x1 - box.x0, tile.width);
      const h = Math.min(box.y1 - box.y0, tile.height);
      const step = Math.max(1, Math.floor(Math.sqrt((w * h) / TILE_SAMPLES)));
      for (let r = 0; r < h; r += step) {
        for (let c = 0; c < w; c += step) {
          const v = tile.data[r * tile.width + c] as number;
          if (!Number.isNaN(v)) values.push(v);
        }
      }
    }
  }
  if (values.length === 0) return null;
  const sorted = Float64Array.from(values).sort();
  let first = 0;
  while (first < sorted.length - 1 && !((sorted[first] as number) > 0)) first++;
  const lit = (sorted[first] as number) > 0 ? sorted.subarray(first) : sorted;
  const lo = percentile(lit, AUTO_LOW);
  let hi = percentile(lit, AUTO_HIGH);
  if (!(hi > lo)) hi = lo + (dtype === "f32" ? 1e-6 : 1);
  return { auto: [lo, hi], dataMin: sorted[0] as number, dataMax: sorted[sorted.length - 1] as number, hist: histogramOf(lit) };
}

/**
 * The bars of a histogram: each bin's height from 0 to `height - 2`, by the logarithm of one plus its count over that of
 * the largest, so a few huge bins do not hide the rest. An empty histogram has bars of 0.
 */
export function histogramBars(hist: Histogram, height: number): number[] {
  const top = Math.max(0, ...Array.from(hist.counts, (n) => Math.log(1 + n)));
  return Array.from(hist.counts, (n) => (top > 0 ? (Math.log(1 + n) / top) * (height - 2) : 0));
}

/** Where the two ends of the window fall on a histogram `width` wide, kept inside it (a window beyond the bins is drawn at the edge). */
export function windowMarks(hist: Histogram, window: readonly [number, number], width: number): [number, number] {
  const span = hist.hi - hist.lo;
  const at = (v: number): number => Math.min(width - 1, Math.max(1, ((v - hist.lo) / span) * width));
  return [at(window[0]), at(window[1])];
}
