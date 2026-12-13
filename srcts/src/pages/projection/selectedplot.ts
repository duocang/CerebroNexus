// What "Plot of selected cells" draws (CP-06): for a variable of categories the
// bars of the groups in the selected cells; for a number the violins of the
// selected cells against the others (cell_views.js's selectionBarChart and
// selectionViolinChart).
import { violinPanelOf } from "@cnx/charts";
import type { BarSpec, ChartSpec } from "@cnx/charts";
import { selectionLevelCounts } from "@cnx/derive";
import type { Mask } from "@cnx/derive";
import type { Selection } from "@cnx/state";
import type { TypedColumn } from "./columnreader";

/** The colours of the selected cells and of the others (the old Viewer's). */
export const SELECTION_COLORS: readonly [string, string] = ["#e74c3c", "#7f8c8d"];
const BAR_TITLE = "Number of cells";

/** The bars: the levels that have a selected cell, with their colours and counts. */
export function selectionBars(column: Extract<TypedColumn, { kind: "categorical" }>, selection: Selection): BarSpec {

  const counts = selectionLevelCounts({ kind: "categorical", codes: column.codes as Uint8Array, nLevels: column.levels.length }, selection);
  const keep = Array.from(counts, (c, i) => i).filter((i) => (counts[i] as number) > 0);
  return {
    kind: "bar",
    categories: keep.map((i) => column.levels[i] as string),
    series: [BAR_TITLE],
    values: [keep.map((i) => counts[i] as number)],
    colors: [SELECTION_COLORS[1]],
    categoryColors: keep.map((i) => column.colors[i] as string),
    format: "integer",
    yTitle: BAR_TITLE,
  };
}

/** The violins of a number: the selected cells and the others that are drawn, a group with no value left out. */
export function selectionViolins(values: Float32Array | Int32Array, name: string, selection: Selection, drawn: Mask | null): ChartSpec {
  const codes = new Uint8Array(values.length).fill(1);
  for (let i = 0; i < selection.n && i < codes.length; i++) if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1) codes[i] = 0;
  const panel = violinPanelOf({ values, group: { kind: "categorical", codes, nLevels: 2 }, levels: ["selected", "not selected"], colors: SELECTION_COLORS, ...(drawn === null ? {} : { mask: drawn }) });
  return { kind: "violin", panels: [panel], mode: "number", yTitle: name };
}

/** The plot of one column for a selection; `null` while the column is not here. */
export function selectionPlot(column: TypedColumn | null, name: string, selection: Selection, drawn: Mask | null): ChartSpec | null {
  if (column === null) return null;
  if (column.kind === "categorical") return selectionBars(column, selection);
  return selectionViolins(column.values as Float32Array | Int32Array, name, selection, drawn);
}
