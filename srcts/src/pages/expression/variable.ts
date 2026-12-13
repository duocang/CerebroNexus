// The chart of the selected cells by a variable of the metadata (EXP-025, as
// PRJ-005): for a categorical column the number of selected cells in each
// level, for a numeric one the selected cells against the others as violins.
// The numbers come from columns the page already holds; nothing is asked of R.
import type { BarSpec, ViolinSpec } from "@cnx/charts";
import type { CategoricalColumn, Mask, Numbers } from "@cnx/derive";
import type { Selection } from "@cnx/state";
import type { GroupData } from "../projection/data";
import { assembleViolins, REST_COLOR, SELECTED_COLOR, SELECTED_LEVELS, selectedAgainstRest, violinOne } from "./summary";
import type { Made } from "./summary";

/** The variable as the chart needs it: levels with their codes, or numbers. */
export type Variable = { kind: "categorical"; name: string; group: GroupData } | { kind: "numeric"; name: string; values: Numbers };

const inSelection = (selection: Selection, i: number): boolean => (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1) === 1;

/** How many selected cells (that are drawn) are in each level of the column. */
export function countSelected(column: CategoricalColumn, selection: Selection, mask: Mask | null, n: number): number[] {
  const counts = new Array<number>(column.nLevels).fill(0);
  for (let i = 0; i < n; i++) {
    if (!inSelection(selection, i) || (mask !== null && mask[i] !== 1)) continue;
    const g = column.codes[i] as number;
    if (g < column.nLevels) counts[g]!++;
  }
  return counts;
}

/** Bars of the cells of each level of a categorical column that are selected; levels without a selected cell are left out. */
export function barsOfSelected(group: GroupData, selection: Selection, mask: Mask | null, n: number, title: string): Made<BarSpec> {
  const counts = countSelected(group.column, selection, mask, n);
  const kept = counts.flatMap((c, g) => (c > 0 ? [g] : []));
  const values = kept.map((g) => counts[g] as number);
  const spec: BarSpec = {
    kind: "bar",
    categories: kept.map((g) => group.levels[g] as string),
    series: ["Selected cells"],
    colors: [""],
    categoryColors: kept.map((g) => group.colors[g] ?? ""),
    values: [values],
    format: "integer",
    xTitle: title,
    yTitle: "Number of cells",
  };
  return {
    spec,
    probe: { id: "by_variable", kind: "bar", empty: kept.length === 0 ? "No cell" : null, panels: [{ title, categories: [...spec.categories], stats: { count: values } }] },
    height: 400,
  };
}

/** Violins of a numeric column: the selected cells against the others that are drawn. */
export function violinsOfSelected(name: string, values: Numbers, selection: Selection, mask: Mask | null, n: number): Made<ViolinSpec> {
  const input = { group: selectedAgainstRest(selection, n), levels: SELECTED_LEVELS, colors: [SELECTED_COLOR, REST_COLOR], mask };
  return assembleViolins([violinOne({ label: name, values: values as Float32Array, color: null }, input, false)], "by_variable", name);
}

/** The chart for the variable: bars for a categorical one, violins for a numeric one. */
export function chartOfVariable(v: Variable, selection: Selection, mask: Mask | null, n: number): Made<BarSpec> | Made<ViolinSpec> {
  return v.kind === "categorical" ? barsOfSelected(v.group, selection, mask, n, v.name) : violinsOfSelected(v.name, v.values, selection, mask, n);
}
