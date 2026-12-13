// The numbers behind the three summary charts of the Gene expression page
// (EXP-021 to EXP-023): a bar for each gene, a violin for each level of a
// grouping column, and the selected cells against the rest. The drawing is the
// charts module's; this file only turns what the page holds into its inputs.
import { violinPanelOf } from "@cnx/charts";
import type { BarSpec, ViolinPanel, ViolinSpec } from "@cnx/charts";
import type { ProbeChart, ProbeChartPanel } from "@cnx/bridge";
import type { CategoricalColumn, Mask } from "@cnx/derive";
import type { GeneRecord } from "@cnx/protocol";
import { rampColor } from "@cnx/render";
import type { Selection } from "@cnx/state";

/** Most genes the bar chart shows (EXP-022). */
export const MOST_BARS = 50;
/** The colour of a violin of the selected cells and of the others (EXP-023). */
export const SELECTED_COLOR = "#d55e00";
export const REST_COLOR = "#9ca3af";
export const SELECTED_LEVELS = ["selected", "not selected"] as const;
/** The red, green and blue channels of the RGB mode, as their series are coloured. */
export const CHANNEL_COLORS = ["#dc2626", "#16a34a", "#2563eb"] as const;
export const VALUE_TITLE = "Expression level";

/** One violin panel's worth of values: a value for every cell, as the picture colours it. */
export interface Series {
  label: string;
  values: Float32Array;
  /** The colour of a channel; `null` for the others. */
  color: string | null;
}

/** A chart ready to draw, with the numbers a test reads. */
export interface Made<S> {
  spec: S;
  probe: ProbeChart;
  /** Pixels tall: three panels to a row. */
  height: number;
}

/** The height of a chart of `panels` violin panels, three to a row (400 at least). */
export const violinHeight = (panels: number): number => Math.max(400, Math.ceil(panels / 3) * 300);

/** The `n` genes with the highest values, highest first (ties keep the order given). */
export function topGenes(genes: readonly string[], means: ArrayLike<number>, n = MOST_BARS): Array<{ gene: string; mean: number }> {
  return genes
    .map((gene, i) => ({ gene, mean: means[i] as number, i }))
    .sort((a, b) => b.mean - a.mean || a.i - b.i)
    .slice(0, n)
    .map(({ gene, mean }) => ({ gene, mean }));
}

/** Bars of the mean of each gene, coloured by the mean on the colour ramp of the picture (EXP-022). */
export function barsOfMeans(top: ReadonlyArray<{ gene: string; mean: number }>, ramp: Parameters<typeof rampColor>[0]): Made<BarSpec> {
  const high = top.reduce((m, t) => Math.max(m, t.mean), 0);
  const values = top.map((t) => t.mean);
  const spec: BarSpec = {
    kind: "bar",
    categories: top.map((t) => t.gene),
    series: [VALUE_TITLE],
    colors: [""],
    categoryColors: top.map((t) => rampColor(ramp, t.mean, 0, high)),
    values: [values],
    format: "number",
    yTitle: VALUE_TITLE,
  };
  return { spec, probe: { id: "by_gene", kind: "bar", empty: top.length === 0 ? "No gene" : null, panels: [{ title: "", categories: [...spec.categories], stats: { mean: values } }] }, height: 400 };
}

/** The sum over the cells that are drawn divided by how many are, for each gene, from its sparse record; a gene without a record has the mean 0. */
export function meansOverMask(records: ReadonlyArray<GeneRecord | null>, mask: Mask | null, drawn: number): number[] {
  return records.map((r) => {
    if (r === null || drawn === 0) return 0;
    let sum = 0;
    for (let i = 0; i < r.rows.length; i++) if (mask === null || mask[r.rows[i] as number] === 1) sum += r.values[i] as number;
    return sum / drawn;
  });
}

/** The share of the cells of each level (those the mask keeps) whose value is above zero, in percent; levels with no cell give `NaN`. */
function nonzeroShare(values: Float32Array, group: CategoricalColumn, mask: Mask | null): number[] {
  const total = new Float64Array(group.nLevels);
  const some = new Float64Array(group.nLevels);
  for (let i = 0; i < values.length; i++) {
    if (mask !== null && mask[i] !== 1) continue;
    const g = group.codes[i] as number;
    if (g >= group.nLevels) continue;
    total[g]!++;
    if ((values[i] as number) > 0) some[g]!++;
  }
  return Array.from(total, (t, g) => (t === 0 ? Number.NaN : ((some[g] as number) / t) * 100));
}

function probePanel(panel: ViolinPanel, levels: readonly string[], share: readonly number[]): ProbeChartPanel {
  // the panel lists the levels that have cells, in the order of the levels
  const kept = [...share.keys()].filter((g) => !Number.isNaN(share[g] as number));
  const pick = (a: ArrayLike<number>): number[] => Array.from(a);
  return {
    title: panel.title ?? "",
    categories: kept.map((g) => levels[g] as string),
    stats: { n: pick(panel.n), mean: pick(panel.mean), q1: pick(panel.q1), median: pick(panel.median), q3: pick(panel.q3), pct: kept.map((g) => share[g] as number) },
  };
}

/** What every violin panel of one chart has the same: the column, the levels and their colours, the cells drawn. */
export interface ViolinsInput {
  group: CategoricalColumn;
  levels: readonly string[];
  /** One colour for each level. */
  colors: readonly string[];
  mask: Mask | null;
}

/** One violin panel: a violin for each level of the group that has cells (EXP-021, EXP-023). */
export function violinOne(s: Series, input: ViolinsInput, titled: boolean): { panel: ViolinPanel; probe: ProbeChartPanel } {
  const colors = s.color === null ? input.colors : input.levels.map(() => s.color as string);
  const panel = violinPanelOf({ values: s.values, group: input.group, levels: input.levels, colors, ...(input.mask === null ? {} : { mask: input.mask }), ...(titled ? { title: s.label } : {}) });
  return { panel, probe: probePanel(panel, input.levels, nonzeroShare(s.values, input.group, input.mask)) };
}

/** The violin panels of the series put together, three to a row. */
export function assembleViolins(parts: ReadonlyArray<{ panel: ViolinPanel; probe: ProbeChartPanel }>, id: string, yTitle: string = VALUE_TITLE): Made<ViolinSpec> {
  const spec: ViolinSpec = { kind: "violin", panels: parts.map((p) => p.panel), mode: "number", yTitle };
  return { spec, probe: { id, kind: "violin", empty: parts.every((p) => p.panel.groups.length === 0) ? "No cell" : null, panels: parts.map((p) => p.probe) }, height: violinHeight(parts.length) };
}

/** `violinOne` for every series at once. */
export function violinsOf(series: readonly Series[], input: ViolinsInput, id: string): Made<ViolinSpec> {
  return assembleViolins(series.map((s) => violinOne(s, input, series.length > 1)), id);
}

/** The selected cells (code 0) against the others (code 1); the cells that are not drawn are in neither. */
export function selectedAgainstRest(selection: Selection, n: number): CategoricalColumn {
  const codes = new Uint8Array(n).fill(1);
  for (let i = 0; i < n; i++) if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1) codes[i] = 0;
  return { kind: "categorical", codes, nLevels: 2 };
}
