// The numbers behind the colours of the Gene expression page: the values of a
// gene for every cell, the mean of several, and the order the points are drawn
// in when the highest are to lie on top (EXP-011, EXP-017).
import type { GeneRecord } from "@cnx/protocol";

/** The value of every cell for one gene; the cells the record does not name have none, which is 0. */
export function denseValues(record: GeneRecord, n: number): Float32Array {
  const out = new Float32Array(n);
  for (let i = 0; i < record.rows.length; i++) out[record.rows[i] as number] = record.values[i] as number;
  return out;
}

/** The mean of several genes in every cell; a gene given twice counts twice. */
export function meanValues(columns: readonly Float32Array[], n: number): Float32Array {
  const out = new Float32Array(n);
  for (const c of columns) for (let i = 0; i < n; i++) out[i] = (out[i] as number) + (c[i] as number);
  const k = columns.length;
  if (k > 1) for (let i = 0; i < n; i++) out[i] = (out[i] as number) / k;
  return out;
}

/** The largest value; 0 for no cells. */
export function maxValue(values: Float32Array): number {
  let m = 0;
  for (let i = 0; i < values.length; i++) if ((values[i] as number) > m) m = values[i] as number;
  return m;
}

/** Cell numbers from the lowest value to the highest (ties keep the order of the cells), so that drawing in this order puts the highest on top. */
export function ascendingOrder(values: Float32Array, max: number): Uint32Array {
  const bins = 65536;
  const scale = max > 0 ? (bins - 1) / max : 0;
  const count = new Uint32Array(bins + 1);
  const bin = (v: number): number => Math.min(bins - 1, Math.max(0, Math.floor(v * scale)));
  for (let i = 0; i < values.length; i++) count[bin(values[i] as number) + 1]!++;
  for (let b = 0; b < bins; b++) count[b + 1] = (count[b + 1] as number) + (count[b] as number);
  const out = new Uint32Array(values.length);
  for (let i = 0; i < values.length; i++) out[count[bin(values[i] as number)]!++] = i;
  return out;
}
