// Which cells are shown: not hidden by a level, inside every filter, and
// within the share of cells the display asks for.
import type { Appearance, Filter } from "@cnx/state";
import { DeriveError } from "./columns";
import type { CategoricalColumn, Columns, NumericColumn } from "./columns";
import { memoize } from "./memo";

/** One byte per cell: 1 shown, 0 not. */
export type Mask = Uint8Array;

function categorical(columns: Columns, name: string): CategoricalColumn {
  const c = columns.get(name);
  if (c === undefined) throw new DeriveError(`column ${name} is not loaded`);
  if (c.kind !== "categorical") throw new DeriveError(`column ${name} is ${c.kind}, not categorical`);
  return c;
}

function numeric(columns: Columns, name: string): NumericColumn {
  const c = columns.get(name);
  if (c === undefined) throw new DeriveError(`column ${name} is not loaded`);
  if (c.kind !== "numeric") throw new DeriveError(`column ${name} is ${c.kind}, not numeric`);
  return c;
}

/**
 * The mask of `n` cells.
 * - `hidden`: levels of categorical columns that are hidden;
 * - `filters`: a categorical filter keeps the cells whose level it lists; a
 *   numeric one keeps `min <= value <= max` (a missing bound is open, a missing
 *   value never passes);
 * - `appearance.pct` of the cells in the fixed random order (`rank`) stay.
 */
export function computeMask(
  n: number,
  hidden: Readonly<Record<string, readonly number[]>>,
  filters: readonly Filter[],
  appearance: Pick<Appearance, "pct">,
  columns: Columns,
  rank?: Uint32Array,
): Mask {
  const mask = new Uint8Array(n).fill(1);
  if (rank !== undefined && rank.length !== n) throw new DeriveError(`the random order has ${rank.length} cells, not ${n}`);
  const limit = Math.round((n * Math.min(100, Math.max(0, appearance.pct))) / 100);
  if (limit < n) {
    if (rank === undefined) throw new DeriveError("a random order is needed to sample the cells");
    for (let i = 0; i < n; i++) if ((rank[i] as number) >= limit) mask[i] = 0;
  }
  for (const [name, levels] of Object.entries(hidden)) {
    if (levels.length === 0) continue;
    const col = categorical(columns, name);
    const gone = new Uint8Array(col.nLevels);
    for (const l of levels) if (l >= 0 && l < col.nLevels) gone[l] = 1;
    const codes = col.codes;
    for (let i = 0; i < n; i++) if (gone[codes[i] as number] === 1) mask[i] = 0;
  }
  for (const f of filters) {
    if (f.kind === "categorical") {
      const col = categorical(columns, f.column);
      const keep = new Uint8Array(col.nLevels);
      for (const l of f.levels) if (l >= 0 && l < col.nLevels) keep[l] = 1;
      const codes = col.codes;
      for (let i = 0; i < n; i++) if (keep[codes[i] as number] !== 1) mask[i] = 0;
    } else {
      const col = numeric(columns, f.column);
      const lo = f.min ?? -Infinity;
      const hi = f.max ?? Infinity;
      if (f.min === null && f.max === null) continue;
      const v = col.values;
      for (let i = 0; i < n; i++) {
        const x = v[i] as number;
        if (!(x >= lo && x <= hi)) mask[i] = 0;
      }
    }
  }
  return mask;
}

/** `computeMask` that is not done again for the same objects. The inputs are the objects of the view state. */
export const visibleMask = memoize(
  (
    hidden: Readonly<Record<string, readonly number[]>>,
    filters: readonly Filter[],
    appearance: Appearance,
    columns: Columns,
    rank: Uint32Array,
  ): Mask => computeMask(rank.length, hidden, filters, appearance, columns, rank),
);

export function countShown(mask: Mask): number {
  let n = 0;
  for (let i = 0; i < mask.length; i++) n += mask[i] as number;
  return n;
}
