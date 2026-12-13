// The clone panel of the Linked views page (LNK-051 to LNK-053): the cells that carry a receptor, laid out on abstract
// axes by the size of the clone they belong to. Two layouts, both made here from the clone number of every cell, so
// switching asks for nothing: "Rank stack" has a column for each clone, the largest on the left, its cells piled up in
// it; "Expansion bands" has a band for each expansion level that occurs, the cells of a band side by side.
import type { Bounds } from "@cnx/state";
import { CLONE_BINS, expansionOf } from "../clonal/bins";
import { cloneSizes, NO_CLONE } from "../clonal/data";

export type CloneLayout = "stack" | "bands";
export const CLONE_LAYOUTS: ReadonlyArray<{ value: CloneLayout; label: string }> = [
  { value: "stack", label: "Rank stack" },
  { value: "bands", label: "Expansion bands" },
];
export const isCloneLayout = (x: unknown): x is CloneLayout => x === "stack" || x === "bands";

/** The words under the axes, as the old workspace wrote them. */
export interface CloneAxes {
  xlab: string;
  ylab: string;
  /** The bands of the expansion layout: the level's name and the height of the middle of the band, in the panel's coordinates. */
  bands: Array<{ label: string; y: number }>;
}

export interface CloneLayoutResult {
  /** The cells that have a clone, ascending (a subset of the receptor's rows). */
  rows: Uint32Array;
  /** The clone number of each of them. */
  clone: Int32Array;
  /** `x, y` of each, both in 0 to 1: the axes are stretched to fill a panel, as the old workspace did. */
  xy: Float32Array;
  bounds: Bounds;
  /** The diameter of a point, in the same units, that just fills its place. */
  pointSize: number;
  axes: CloneAxes;
  /** The size of every clone and its place when they are put in order of size (0 = the largest). */
  sizes: Uint32Array;
  rank: Uint32Array;
}

/** A number in [0, 1) that is the same for a cell every time: spreads the cells of a band over its height. */
export function cellHash(row: number): number {
  let h = Math.imul(row ^ 0x9e3779b9, 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The place of each clone when they are put in order of size, the largest first; clones of one size keep the order of their numbers. */
export function rankBySize(sizes: Uint32Array): Uint32Array {
  const order = Uint32Array.from({ length: sizes.length }, (_, i) => i).sort((a, b) => (sizes[b] as number) - (sizes[a] as number) || a - b);
  const rank = new Uint32Array(sizes.length);
  order.forEach((clone, place) => (rank[clone] = place));
  return rank;
}

/** Lays the cells that have a clone out in one of the two layouts. `rows` are the receptor's cells and `ids` their clones. */
export function layoutClones(layout: CloneLayout, rows: Uint32Array, ids: Int32Array, nClones: number): CloneLayoutResult {
  const sizes = cloneSizes(ids, nClones);
  const rank = rankBySize(sizes);
  const keep: number[] = [];
  for (let i = 0; i < rows.length; i++) {
    const id = ids[i] as number;
    if (id !== NO_CLONE && id >= 0 && id < nClones) keep.push(i);
  }
  const n = keep.length;
  const outRows = new Uint32Array(n);
  const clone = new Int32Array(n);
  const rawX = new Float64Array(n);
  const rawY = new Float64Array(n);
  let width: number;
  let height: number;
  const bands: Array<{ label: string; y: number }> = [];
  if (layout === "stack") {
    const stacked = new Uint32Array(nClones);
    let tallest = 1;
    keep.forEach((i, k) => {
      const id = ids[i] as number;
      outRows[k] = rows[i] as number;
      clone[k] = id;
      rawX[k] = rank[id] as number;
      rawY[k] = stacked[id] as number;
      stacked[id] = (stacked[id] as number) + 1;
      if ((stacked[id] as number) > tallest) tallest = stacked[id] as number;
    });
    width = Math.max(1, nClones);
    height = tallest;
  } else {
    const present = new Set<number>();
    keep.forEach((i) => present.add(expansionOf(sizes[ids[i] as number] as number)));
    const tiers = [...present].sort((a, b) => a - b);
    const band = new Map<number, number>(tiers.map((t, b) => [t, b]));
    const filled = new Uint32Array(Math.max(1, tiers.length));
    let widest = 1;
    keep.forEach((i, k) => {
      const id = ids[i] as number;
      const b = band.get(expansionOf(sizes[id] as number)) as number;
      outRows[k] = rows[i] as number;
      clone[k] = id;
      rawX[k] = filled[b] as number;
      filled[b] = (filled[b] as number) + 1;
      if ((filled[b] as number) > widest) widest = filled[b] as number;
      rawY[k] = b + 0.1 + cellHash(rows[i] as number) * 0.8;
    });
    width = widest;
    height = Math.max(1, tiers.length);
    tiers.forEach((t, b) => bands.push({ label: (CLONE_BINS[t] as (typeof CLONE_BINS)[number]).level, y: (b + 0.5) / height }));
  }
  const xy = new Float32Array(n * 2);
  for (let k = 0; k < n; k++) {
    xy[k * 2] = ((rawX[k] as number) + 0.5) / width;
    xy[k * 2 + 1] = layout === "stack" ? ((rawY[k] as number) + 0.5) / height : (rawY[k] as number) / height;
  }
  const axes: CloneAxes =
    layout === "stack"
      ? { xlab: "clonotypes, ranked  (largest at left)", ylab: "cells stacked in clone  (expansion ↑)", bands }
      : { xlab: "cells in tier  (width ∝ count) →", ylab: "clonal expansion tier ↑", bands };
  return { rows: outRows, clone, xy, bounds: [[0, 1], [0, 1]], pointSize: Math.min(1 / width, 1 / height) * (layout === "stack" ? 0.9 : 1), axes, sizes, rank };
}

export interface ClonotypeRow {
  /** 1 for the largest clone. */
  rank: number;
  /** What the table calls the clone. */
  label: string;
  /** Cells of the clone in the selection, and in all. */
  selected: number;
  size: number;
  /** Share of the selection that has a clone. */
  percent: number;
  clone: number;
}

/** The clones the selection holds most of, and how many of the selected cells carry a clone at all. */
export function topClonotypes(layout: CloneLayoutResult, words: Uint32Array | null, limit: number): { rows: ClonotypeRow[]; withClone: number } {
  if (words === null) return { rows: [], withClone: 0 };
  const per = new Map<number, number>();
  let withClone = 0;
  for (let k = 0; k < layout.rows.length; k++) {
    const r = layout.rows[k] as number;
    if ((((words[r >>> 5] as number) >>> (r & 31)) & 1) === 0) continue;
    withClone++;
    const id = layout.clone[k] as number;
    per.set(id, (per.get(id) ?? 0) + 1);
  }
  const rows = [...per]
    .sort((a, b) => b[1] - a[1] || (layout.rank[a[0]] as number) - (layout.rank[b[0]] as number))
    .slice(0, limit)
    .map(([clone, selected]) => ({ rank: (layout.rank[clone] as number) + 1, label: `Clone ${(layout.rank[clone] as number) + 1}`, selected, size: layout.sizes[clone] as number, percent: withClone === 0 ? 0 : (selected / withClone) * 100, clone }));
  return { rows, withClone };
}

/** The cells of one clone as a selection bitmap over `n` cells. */
export function wordsOfClone(layout: CloneLayoutResult, clone: number, n: number): Uint32Array {
  const words = new Uint32Array(Math.ceil(n / 32));
  for (let k = 0; k < layout.rows.length; k++) {
    if (layout.clone[k] !== clone) continue;
    const r = layout.rows[k] as number;
    words[r >>> 5] = ((words[r >>> 5] as number) | (1 << (r & 31))) >>> 0;
  }
  return words;
}
