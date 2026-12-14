// The Moran's I of the colouring on the tissue (the old page's "Spatial pattern" badge): how much nuclei that lie
// near each other carry like values. Each nucleus has its six nearest other nuclei as neighbours, a neighbour of
// either is a neighbour of both, and at most 1,000 of the nuclei that have a value are used, taken evenly from the
// list, so that the number does not change from one drawing to the next. Plain function of the arrays the page holds.

const NEIGHBOURS = 6;
const SAMPLE = 1000;

/** At least this many nuclei with a value are needed for a number. */
export const MIN_NUCLEI = 7;

/** The six nearest of each point, nearest first and, at one distance, the lower index first. */
function nearest(px: Float64Array, py: Float64Array): number[][] {
  const n = px.length;
  const k = Math.min(NEIGHBOURS, n - 1);
  const out: number[][] = [];
  for (let i = 0; i < n; i++) {
    const best: Array<{ j: number; d: number }> = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = (px[i] as number) - (px[j] as number);
      const dy = (py[i] as number) - (py[j] as number);
      const d = dx * dx + dy * dy;
      if (best.length === k && d >= (best[k - 1] as { d: number }).d) continue;
      let at = best.length;
      while (at > 0 && (best[at - 1] as { d: number }).d > d) at--;
      best.splice(at, 0, { j, d });
      if (best.length > k) best.pop();
    }
    out.push(best.map((b) => b.j));
  }
  return out;
}

/** Moran's I of `values` over the places `xy` (pairs), or `null` when fewer than seven nuclei have a value and a place. */
export function moransI(xy: ArrayLike<number>, values: ArrayLike<number>): number | null {
  const valid: number[] = [];
  const n0 = values.length;
  for (let i = 0; i < n0; i++) {
    const x = xy[i * 2] as number;
    const y = xy[i * 2 + 1] as number;
    const v = values[i] as number;
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(v)) valid.push(i);
  }
  if (valid.length < MIN_NUCLEI) return null;
  const idx = valid.length > SAMPLE ? Array.from({ length: SAMPLE }, (_, i) => valid[Math.floor((i * valid.length) / SAMPLE)] as number) : valid;
  const n = idx.length;
  const z = new Float64Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += values[idx[i] as number] as number;
  mean /= n;
  let denom = 0;
  for (let i = 0; i < n; i++) {
    z[i] = (values[idx[i] as number] as number) - mean;
    denom += (z[i] as number) ** 2;
  }
  if (denom === 0) return 0;
  const px = new Float64Array(n);
  const py = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    px[i] = xy[(idx[i] as number) * 2] as number;
    py[i] = xy[(idx[i] as number) * 2 + 1] as number;
  }
  const adj = Array.from({ length: n }, () => new Set<number>());
  nearest(px, py).forEach((list, i) =>
    list.forEach((j) => {
      (adj[i] as Set<number>).add(j);
      (adj[j] as Set<number>).add(i);
    }),
  );
  let num = 0;
  let weight = 0;
  for (let i = 0; i < n; i++) {
    const a = adj[i] as Set<number>;
    if (a.size === 0) continue;
    weight += 1;
    let sum = 0;
    a.forEach((j) => (sum += z[j] as number));
    num += ((z[i] as number) * sum) / a.size;
  }
  return weight === 0 ? null : ((n / weight) * num) / denom;
}

/** What the badge says. */
export const moranWords = (v: number): string => `Moran's I ${Math.max(-1, Math.min(1, v)).toFixed(3)}`;
