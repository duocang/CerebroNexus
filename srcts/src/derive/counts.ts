// Counts for the legend, the selection and the colour range.
import type { Selection } from "@cnx/state";
import { DeriveError } from "./columns";
import type { CategoricalColumn, Numbers } from "./columns";
import type { Mask } from "./mask";
import { memoize } from "./memo";

/** Cells in each level; with a mask, the cells that are shown. */
export function levelCounts(col: CategoricalColumn, mask?: Mask): Uint32Array {
  const out = new Uint32Array(col.nLevels);
  const codes = col.codes;
  if (mask !== undefined && mask.length !== codes.length) {
    throw new DeriveError(`the mask has ${mask.length} cells and the column ${codes.length}`);
  }
  for (let i = 0; i < codes.length; i++) {
    if (mask === undefined || mask[i] === 1) {
      const c = codes[i] as number;
      out[c] = (out[c] as number) + 1;
    }
  }
  return out;
}

/** The legend of a column: its levels' counts among the cells shown. */
export const legendCounts = memoize((col: CategoricalColumn, mask: Mask): Uint32Array => levelCounts(col, mask));

/** Cells of the selection in each level. */
export function selectionLevelCounts(col: CategoricalColumn, sel: Selection): Uint32Array {
  const out = new Uint32Array(col.nLevels);
  const codes = col.codes;
  if (sel.n !== codes.length) throw new DeriveError(`the selection has ${sel.n} cells and the column ${codes.length}`);
  for (let w = 0; w < sel.words.length; w++) {
    let bits = sel.words[w] as number;
    while (bits !== 0) {
      const low = bits & -bits;
      const row = (w << 5) + (31 - Math.clz32(low));
      const c = codes[row] as number;
      out[c] = (out[c] as number) + 1;
      bits ^= low;
    }
  }
  return out;
}

export interface Range {
  /** `null` when there is no value to take it from. */
  min: number | null;
  max: number | null;
  /** Values that were missing or infinite and not counted. */
  skipped: number;
}

/** The smallest and the largest value, over the cells shown if a mask is given; missing values are left out. */
export function valueRange(values: Numbers, mask?: Mask): Range {
  let min = Infinity;
  let max = -Infinity;
  let skipped = 0;
  for (let i = 0; i < values.length; i++) {
    if (mask !== undefined && mask[i] !== 1) continue;
    const v = values[i] as number;
    if (!Number.isFinite(v) || (values instanceof Int32Array && v === -2147483648)) {
      skipped++;
    } else {
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  return min === Infinity ? { min: null, max: null, skipped } : { min, max, skipped };
}

/** `valueRange` that is not done again for the same objects. */
export const colorRange = memoize((values: Numbers, mask: Mask): Range => valueRange(values, mask));

export interface SelectionSummary {
  /** Cells selected that have a value. */
  n: number;
  mean: number | null;
  min: number | null;
  max: number | null;
}

/** What a numeric column holds over the selected cells. */
export function selectionSummary(values: Numbers, sel: Selection): SelectionSummary {
  if (sel.n !== values.length) throw new DeriveError(`the selection has ${sel.n} cells and the column ${values.length}`);
  let n = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let w = 0; w < sel.words.length; w++) {
    let bits = sel.words[w] as number;
    while (bits !== 0) {
      const low = bits & -bits;
      const v = values[(w << 5) + (31 - Math.clz32(low))] as number;
      bits ^= low;
      if (!Number.isFinite(v) || (values instanceof Int32Array && v === -2147483648)) continue;
      n++;
      sum += v;
      if (v < min) min = v;
      if (v > max) max = v;
    }
  }
  return n === 0 ? { n, mean: null, min: null, max: null } : { n, mean: sum / n, min, max };
}
