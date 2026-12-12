// A fixed random order of the cells, made once for a data set from its
// fingerprint (spec 8.4): the share of cells shown is the cells whose place in
// this order is below it, so the same cells stay when the share grows.

function hashSeed(text: string): number {
  // FNV-1a over the UTF-16 code units
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The order is made once per data set (spec 8.4), not once per visit to a page: 1.3 million cells take about 90 ms.
// The few orders kept are never written to by the callers.
const made = new Map<string, Uint32Array>();
const KEEP = 3;

/** `rank[i]` is the place of cell `i` in a random order of `n` cells; every place is used once. */
export function randomRank(n: number, seed: string): Uint32Array {
  const key = `${n}:${seed}`;
  const known = made.get(key);
  if (known !== undefined) {
    made.delete(key);
    made.set(key, known);
    return known;
  }
  const rank = makeRank(n, seed);
  made.set(key, rank);
  if (made.size > KEEP) made.delete(made.keys().next().value as string);
  return rank;
}

function makeRank(n: number, seed: string): Uint32Array {
  const order = new Uint32Array(n);
  for (let i = 0; i < n; i++) order[i] = i;
  const next = mulberry32(hashSeed(seed));
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    const t = order[i] as number;
    order[i] = order[j] as number;
    order[j] = t;
  }
  // order[k] is the cell at place k; the rank is the inverse
  const rank = new Uint32Array(n);
  for (let k = 0; k < n; k++) rank[order[k] as number] = k;
  return rank;
}
