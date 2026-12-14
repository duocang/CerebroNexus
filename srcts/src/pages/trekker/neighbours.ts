// What surrounds and what carries a nucleus (FP-06): the cell types of the nuclei within a radius of it in the tissue
// (the old page's "Niche radius"), and the clone it belongs to when the data set has a receptor. Plain functions of the
// arrays the page already holds; nothing is asked of R.
import { CLONE_BINS, expansionOf } from "../clonal/bins";
import { cloneSizes, NO_CLONE } from "../clonal/data";

/** The radius the old page offers, in the units of the tissue coordinates (µm): 50 to 500 in steps of 25, 250 at first. */
export const NICHE = { min: 50, max: 500, step: 25, initial: 250 } as const;

export interface NeighbourRow {
  label: string;
  n: number;
  /** Share of the nuclei within the radius, 0 to 1. */
  share: number;
}

export interface Neighbourhood {
  radius: number;
  /** The nuclei within the radius, the one asked about not counted: the old page reads the neighbours. */
  total: number;
  rows: NeighbourRow[];
  /** What the nuclei are counted by, as the page says it ("cell type", "cluster"). */
  by?: string;
}

/** The other nuclei within `radius` of nucleus `i` (the edge included) by their types, the most frequent first, ties in the order of the levels. */
export function neighbourhood(xy: Float32Array, i: number, radius: number, codes: ArrayLike<number>, levels: readonly string[]): Neighbourhood {
  const x = xy[i * 2] as number;
  const y = xy[i * 2 + 1] as number;
  const limit = radius * radius;
  const counts = new Array<number>(levels.length).fill(0);
  let total = 0;
  for (let k = 0; k < codes.length; k++) {
    const dx = (xy[k * 2] as number) - x;
    const dy = (xy[k * 2 + 1] as number) - y;
    if (k === i || !(dx * dx + dy * dy <= limit)) continue;
    counts[codes[k] as number] = (counts[codes[k] as number] ?? 0) + 1;
    total++;
  }
  const rows = counts
    .map((n, k) => ({ label: levels[k] as string, n, share: total === 0 ? 0 : n / total, k }))
    .filter((r) => r.n > 0)
    .sort((a, b) => b.n - a.n || a.k - b.k)
    .map(({ label, n, share }) => ({ label, n, share }));
  return { radius, total, rows };
}

export interface CloneRow {
  receptor: string;
  /** "Clone 12", as the Clonal UMAP names it. */
  clone: string;
  /** How many cells of the receptor carry the clone. */
  size: number;
  /** The expansion level the size is in. */
  level: string;
}

/** One receptor's cells and their clones, as the page keeps them: the place of a cell in the receptor's list is looked up once. */
export interface ReceptorClones {
  receptor: string;
  rows: ArrayLike<number>;
  ids: Int32Array;
  nClones: number;
}

export class CloneIndex {
  private readonly places: Map<number, number>;
  private readonly sizes: Uint32Array;

  constructor(private readonly of: ReceptorClones) {
    this.places = new Map();
    for (let k = 0; k < of.rows.length; k++) this.places.set(of.rows[k] as number, k);
    this.sizes = cloneSizes(of.ids, of.nClones);
  }

  /** The clone of the cell `row` of the data set, or `null` when it has none under this definition. */
  find(row: number): CloneRow | null {
    const at = this.places.get(row);
    if (at === undefined) return null;
    const id = this.of.ids[at] as number;
    if (id === NO_CLONE || id < 0 || id >= this.of.nClones) return null;
    const size = this.sizes[id] as number;
    return { receptor: this.of.receptor, clone: `Clone ${id + 1}`, size, level: (CLONE_BINS[expansionOf(size)] as { level: string }).level };
  }
}
