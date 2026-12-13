// What the Clonal UMAP takes from a data set (IMR-007 to IMR-009): the cells that have a receptor, the clone of
// each of them under one clone definition, the size of every clone and from it the expansion level of every cell.
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { ProtocolError } from "@cnx/protocol";
import { expansionOf, OTHER_CODE } from "./bins";

export type Receptor = NonNullable<Manifest["immune"]>["receptors"][number];
export type Definition = "gene" | "nt" | "aa" | "strict";

/** The four ways to tell two clones apart, in the order the page lists them (IMR-005). */
export const DEFINITIONS: ReadonlyArray<{ value: Definition; label: string }> = [
  { value: "gene", label: "Gene (V and J genes)" },
  { value: "nt", label: "Nucleotide sequence" },
  { value: "aa", label: "Amino acid sequence" },
  { value: "strict", label: "Strict (genes and nucleotides)" },
];
export const DEFAULT_DEFINITION: Definition = "gene";

/** A missing clone in an `i32` column. */
export const NO_CLONE = -2147483648;

/** The receptors the data set has, TCR first. */
export function receptorsOf(m: Manifest): Receptor[] {
  return m.immune === null || m.immune === undefined ? [] : [...m.immune.receptors];
}

export interface ClonalCells {
  /** Expansion level of every cell of the data set: 0 to 4, or `OTHER_CODE` when the cell has no clone. */
  level: Uint8Array;
  /** The clone of every cell, or -1. */
  clone: Int32Array;
  /** The cells in each level, `OTHER_CODE` last. */
  counts: Uint32Array;
  /** Cells that have a clone. */
  withClone: number;
}

/** The size of every clone: how many of the receptor's cells carry it. */
export function cloneSizes(ids: Int32Array, nClones: number): Uint32Array {
  const sizes = new Uint32Array(nClones);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i] as number;
    if (id !== NO_CLONE && id >= 0 && id < nClones) sizes[id] = (sizes[id] as number) + 1;
  }
  return sizes;
}

/** Every cell of the data set with its expansion level; a cell without a clone under this definition is background. */
export function cellsOf(total: number, rows: Uint32Array, ids: Int32Array, nClones: number): ClonalCells {
  const sizes = cloneSizes(ids, nClones);
  const level = new Uint8Array(total).fill(OTHER_CODE);
  const clone = new Int32Array(total).fill(-1);
  const counts = new Uint32Array(OTHER_CODE + 1);
  let withClone = 0;
  for (let i = 0; i < rows.length; i++) {
    const id = ids[i] as number;
    if (id === NO_CLONE || id < 0 || id >= nClones) continue;
    const row = rows[i] as number;
    level[row] = expansionOf(sizes[id] as number);
    clone[row] = id;
    withClone++;
  }
  for (let r = 0; r < total; r++) counts[level[r] as number] = (counts[level[r] as number] as number) + 1;
  return { level, clone, counts, withClone };
}

export interface LoadedReceptor {
  rows: Uint32Array;
  ids: Int32Array;
}

/** The receptor's cells and their clones under a definition: two small files, read once each. */
export async function loadReceptor(ds: Dataset, r: Receptor, definition: Definition): Promise<LoadedReceptor> {
  const [rows, ids] = await Promise.all([ds.array(r.rows) as Promise<Uint32Array>, ds.array(r.clones[definition]) as Promise<Int32Array>]);
  if (rows.length !== r.n || ids.length !== r.n) throw new ProtocolError(`receptor ${r.receptor} has ${rows.length} cells and ${ids.length} clones for ${r.n} rows`);
  return { rows, ids };
}
