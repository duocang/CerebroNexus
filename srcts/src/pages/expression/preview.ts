// The small card that shows a gene of the list before it is chosen (EXP-005):
// how the gene is spread over the cells that are drawn. It is made from the
// gene's own record, so nothing about the picture changes and nothing but that
// one gene's block is read (and a block read before is not read again).
import type { BarSpec } from "@cnx/charts";
import type { Mask } from "@cnx/derive";
import type { GeneRecord } from "@cnx/protocol";

/** Bars in the histogram of the values above zero. */
export const PREVIEW_BINS = 8;

export interface Preview {
  gene: string;
  /** Cells that are drawn. */
  n: number;
  /** Of them, the cells with a value above zero. */
  nonzero: number;
  /** The largest value over the cells that are drawn. */
  max: number;
  /** Mean over the cells that are drawn (zeros count). */
  mean: number;
  /** Cells whose value falls in each of `PREVIEW_BINS` equal steps from 0 (not included) to `max`. */
  bins: number[];
}

/** The spread of a gene over the cells that are drawn (`mask` keeps the cells drawn; `drawn` is how many). */
export function previewOf(gene: string, record: GeneRecord, mask: Mask | null, drawn: number): Preview {
  let nonzero = 0;
  let max = 0;
  let sum = 0;
  for (let i = 0; i < record.rows.length; i++) {
    if (mask !== null && mask[record.rows[i] as number] !== 1) continue;
    const v = record.values[i] as number;
    if (!(v > 0)) continue;
    nonzero++;
    sum += v;
    if (v > max) max = v;
  }
  const bins = new Array<number>(PREVIEW_BINS).fill(0);
  if (max > 0) {
    for (let i = 0; i < record.rows.length; i++) {
      if (mask !== null && mask[record.rows[i] as number] !== 1) continue;
      const v = record.values[i] as number;
      if (v > 0) bins[Math.min(PREVIEW_BINS - 1, Math.floor((v / max) * PREVIEW_BINS))]!++;
    }
  }
  return { gene, n: drawn, nonzero, max, mean: drawn === 0 ? 0 : sum / drawn, bins };
}

/** The histogram as a bar chart, to be drawn by the charts module; the bars are as high as the number of cells. */
export function previewBars(p: Preview, color: string): BarSpec {
  return {
    kind: "bar",
    categories: p.bins.map((_, i) => String(Number(((p.max * (i + 1)) / PREVIEW_BINS).toPrecision(2)))),
    series: ["Cells"],
    colors: [color],
    values: [p.bins],
    format: "integer",
  };
}
