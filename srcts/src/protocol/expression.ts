// The expression of a feature space: the gene index, the chunk paths and the
// record of one gene in a chunk (spec 4.6).

import { splitPacked, undelta } from "./arrays";
import type { PackedPart } from "./arrays";
import { ProtocolError, typedArray } from "./dtype";
import type { TypedArray } from "./dtype";

/** The five arrays of `index.bin`, one entry per gene. */
export interface GeneIndex {
  /** The chunk that holds the gene. */
  chunk: Uint32Array;
  /** Byte offset of the gene's record in the inflated chunk. */
  offset: Uint32Array;
  /** Number of cells with a value. */
  nnz: Uint32Array;
  /** Largest value over all cells (zeros count). */
  max: Float32Array;
  /** Mean over all cells (zeros count). */
  mean: Float32Array;
}

export function readGeneIndex(bytes: Uint8Array, parts: readonly PackedPart[]): GeneIndex {
  return geneIndexOf(splitPacked(bytes, parts));
}

/** The gene index from the parts of `index.bin`, already split. */
export function geneIndexOf(p: Record<string, TypedArray>): GeneIndex {
  const need = (name: string) => {
    const a = p[name];
    if (a === undefined) throw new ProtocolError(`the gene index has no part ${name}`);
    return a;
  };
  return {
    chunk: need("chunk") as Uint32Array,
    offset: need("offset") as Uint32Array,
    nnz: need("nnz") as Uint32Array,
    max: need("max") as Float32Array,
    mean: need("mean") as Float32Array,
  };
}

/** The path of chunk `n` from the `chunk_path` template of a feature space. */
export function chunkPath(template: string, n: number): string {
  const d = String(Math.floor(n / 1000)).padStart(3, "0");
  const k = String(n).padStart(6, "0");
  return template.replace("{d}", d).replace("{n}", k);
}

/** The cells with a value and the values of one gene. */
export interface GeneRecord {
  /** 0-based rows, ascending. */
  rows: Uint32Array;
  values: Float32Array;
}

/**
 * The record of one gene in an inflated chunk: `nnz` rows coded as differences
 * and then `nnz` values. The arrays are copies, so the chunk can be dropped.
 */
export function readGeneRecord(chunk: Uint8Array, offset: number, nnz: number): GeneRecord {
  if (nnz === 0) return { rows: new Uint32Array(0), values: new Float32Array(0) };
  const end = offset + 8 * nnz;
  if (end > chunk.byteLength) {
    throw new ProtocolError("the chunk is shorter than the gene index says");
  }
  const rows = typedArray("u32", chunk.slice(offset, offset + 4 * nnz));
  const values = typedArray("f32", chunk.slice(offset + 4 * nnz, end));
  return { rows: undelta(rows), values };
}
