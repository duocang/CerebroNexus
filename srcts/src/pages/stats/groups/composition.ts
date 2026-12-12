// The composition of one grouping column by another (GRP-005 to GRP-008): the
// counts of every pair of levels, and from them the bars, the Sankey and the
// table. A cell whose level is the column's missing-value level is in no bar,
// no link and no row, but it is in the total its other level has: a percentage
// is a count over all cells of the first level (GRP-006).
import { crossCounts, sankeyOfCounts } from "@cnx/charts";
import type { BarSpec, SankeySpec } from "@cnx/charts";
import type { CategoricalColumn, Mask } from "@cnx/derive";

/** A grouping column as the composition needs it. */
export interface Axis {
  name: string;
  levels: readonly string[];
  /** The colour of every level. */
  colors: readonly string[];
  /** The level that stands for a missing value, or `null`. */
  naLevel: number | null;
  column: CategoricalColumn;
}

/** The cells in each pair of levels of two columns: `counts[i * second.levels.length + j]`. */
export interface Cross {
  first: Axis;
  second: Axis;
  counts: Uint32Array;
}

export function crossOf(first: Axis, second: Axis, mask?: Mask): Cross {
  return { first, second, counts: crossCounts(first.column, second.column, mask) };
}

const at = (c: Cross, i: number, j: number): number => c.counts[i * c.second.levels.length + j] as number;

/** All cells of each level of the first column, the ones whose second level is missing among them. */
export function firstTotals(c: Cross): number[] {
  const m = c.second.levels.length;
  return c.first.levels.map((_, i) => {
    let t = 0;
    for (let j = 0; j < m; j++) t += at(c, i, j);
    return t;
  });
}

/** The levels that are drawn: not the missing-value level, and with a cell that is not missing in the other column. */
function drawn(c: Cross): { rows: number[]; cols: number[] } {
  const n = c.first.levels.length;
  const m = c.second.levels.length;
  const rows: number[] = [];
  const cols: number[] = [];
  for (let i = 0; i < n; i++) {
    if (i === c.first.naLevel) continue;
    for (let j = 0; j < m; j++) if (j !== c.second.naLevel && at(c, i, j) > 0) { rows.push(i); break; }
  }
  for (let j = 0; j < m; j++) {
    if (j === c.second.naLevel) continue;
    for (let i = 0; i < n; i++) if (i !== c.first.naLevel && at(c, i, j) > 0) { cols.push(j); break; }
  }
  return { rows, cols };
}

/** One bar for each level of the first column, in segments by the second; heights are counts, or shares of all cells of the level. */
export function compositionBar(c: Cross, percent: boolean): BarSpec {
  const { rows, cols } = drawn(c);
  const totals = firstTotals(c);
  const raw = cols.map((j) => rows.map((i) => at(c, i, j)));
  return {
    kind: "bar",
    categories: rows.map((i) => c.first.levels[i] as string),
    series: cols.map((j) => c.second.levels[j] as string),
    colors: cols.map((j) => c.second.colors[j] ?? ""),
    values: percent ? raw.map((line) => line.map((v, k) => v / (totals[rows[k] as number] as number))) : raw,
    ...(percent ? { counts: raw } : {}),
    percent,
    yTitle: percent ? "Percent of cells" : "Number of cells",
    legendTitle: c.second.name,
  };
}

/** The same cells as two rows of nodes joined by links as wide as the cell counts. */
export function compositionSankey(c: Cross): SankeySpec {
  const { rows, cols } = drawn(c);
  const counts = new Uint32Array(rows.length * cols.length);
  rows.forEach((i, r) => cols.forEach((j, k) => (counts[r * cols.length + k] = at(c, i, j))));
  return sankeyOfCounts({
    firstLevels: rows.map((i) => c.first.levels[i] as string),
    secondLevels: cols.map((j) => c.second.levels[j] as string),
    counts,
    firstColors: rows.map((i) => c.first.colors[i] ?? ""),
    secondColors: cols.map((j) => c.second.colors[j] ?? ""),
    firstTitle: c.first.name,
    secondTitle: c.second.name,
  });
}

/** What the old long table holds: a row for each pair of levels with cells, first column major. Missing-value levels are left out. */
export interface Long {
  first: string[];
  second: string[];
  count: number[];
  total: number[];
}

export function longTable(c: Cross): Long {
  const totals = firstTotals(c);
  const out: Long = { first: [], second: [], count: [], total: [] };
  c.first.levels.forEach((a, i) => {
    if (i === c.first.naLevel) return;
    c.second.levels.forEach((b, j) => {
      const n = at(c, i, j);
      if (j === c.second.naLevel || n === 0) return;
      out.first.push(a);
      out.second.push(b);
      out.count.push(n);
      out.total.push(totals[i] as number);
    });
  });
  return out;
}

/** The table of the composition: a row for each level of the first column that has cells, `# of cells`, then a column for each level of the second. */
export interface Wide {
  columns: string[];
  /** One entry per row: the level, the cells of the level, and a value per column of the second column; counts, or shares between 0 and 1. */
  rows: Array<{ level: string; total: number; values: number[] }>;
  /** The names of the value columns, as `columns` without its first two. */
  levels: string[];
}

/** The phases of the cell cycle stand in their natural order when all three are columns. */
function cycleOrder(levels: string[]): string[] {
  if (!["G1", "G2M", "S"].every((p) => levels.includes(p))) return levels;
  return ["G1", "S", "G2M", ...levels.filter((l) => l !== "G1" && l !== "S" && l !== "G2M")];
}

export function wideTable(c: Cross, percent: boolean): Wide {
  const totals = firstTotals(c);
  const n = c.first.levels.length;
  const m = c.second.levels.length;
  const rows: number[] = [];
  for (let i = 0; i < n; i++) if (i !== c.first.naLevel && (totals[i] as number) > 0) rows.push(i);
  const cols: number[] = [];
  for (let j = 0; j < m; j++) {
    if (j === c.second.naLevel) continue;
    if (rows.some((i) => at(c, i, j) > 0)) cols.push(j);
  }
  const names = cycleOrder(cols.map((j) => c.second.levels[j] as string));
  const byName = new Map(cols.map((j) => [c.second.levels[j] as string, j]));
  return {
    columns: [c.first.name, "# of cells", ...names],
    levels: names,
    rows: rows.map((i) => ({
      level: c.first.levels[i] as string,
      total: totals[i] as number,
      values: names.map((name) => {
        const v = at(c, i, byName.get(name) as number);
        return percent ? v / (totals[i] as number) : v;
      }),
    })),
  };
}
