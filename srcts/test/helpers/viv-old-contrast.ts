// The automatic contrast of the old Viewer (8.8.0, inst/viewer/www/ome_tiff.js, `updateAuto`, `percentile` and
// `histogram`), written out as it was (names of the old code kept, the DOM and the GPU left out), to compare the new
// derive code with it on the same tiles. Only the tests use it.
export interface OldTile {
  /** The stored width of the tile and the rows stored. */
  width: number;
  rows: number;
  values: ArrayLike<number>;
}

export interface OldLevel {
  width: number;
  height: number;
  tw: number;
  th: number;
}

function percentile(sorted: ArrayLike<number>, p: number): number {
  if (!sorted.length) return 0;
  const at = Math.min(sorted.length - 1, Math.max(0, Math.round(p * (sorted.length - 1))));
  return sorted[at] as number;
}

function histogram(sorted: Float64Array, bins: number): { counts: Uint32Array; lo: number; hi: number } {
  const counts = new Uint32Array(bins);
  const lo = sorted[0] as number;
  const hi = sorted[sorted.length - 1] as number;
  const span = hi > lo ? hi - lo : 1;
  for (let i = 0; i < sorted.length; i++) {
    counts[Math.min(bins - 1, Math.floor((((sorted[i] as number) - lo) / span) * bins))]!++;
  }
  return { counts, lo, hi: hi > lo ? hi : lo + 1 };
}

/** `tiles[y][x]` is the tile, or `null` for one the file does not have. */
export function oldAuto(level: OldLevel, tiles: (OldTile | null)[][], float32: boolean) {
  const collected: number[] = [];
  const down = Math.ceil(level.height / level.th);
  const across = Math.ceil(level.width / level.tw);
  for (let y = 0; y < down; y++) {
    for (let x = 0; x < across; x++) {
      const d = tiles[y]?.[x];
      if (!d) continue;
      const cw = Math.min(level.tw, level.width - x * level.tw);
      const ch2 = Math.min(d.rows, level.height - y * level.th);
      const step = Math.max(1, Math.floor(Math.sqrt((cw * ch2) / 65536)));
      for (let r = 0; r < ch2; r += step) {
        for (let c = 0; c < cw; c += step) collected.push(d.values[r * d.width + c] as number);
      }
    }
  }
  if (!collected.length) return null;
  const sorted = Float64Array.from(collected).sort();
  let first = 0;
  while (first < sorted.length - 1 && !((sorted[first] as number) > 0)) first++;
  const lit = first < sorted.length && (sorted[first] as number) > 0 ? sorted.subarray(first) : sorted;
  const lo = percentile(lit, 0.0005);
  let hi = percentile(lit, 0.9995);
  if (!(hi > lo)) hi = lo + (float32 ? 1e-6 : 1);
  return { auto: [lo, hi] as [number, number], dataMin: sorted[0] as number, dataMax: sorted[sorted.length - 1] as number, hist: histogram(lit, 64) };
}
