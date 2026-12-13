// The expression metrics of the Groups page (GRP-012 to GRP-014): which metric
// columns a data set has, and the violins of one by the levels of a grouping
// column.
import { violinPanelOf } from "@cnx/charts";
import type { ViolinPanel } from "@cnx/charts";
import type { Mask, Numbers } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { Axis } from "./composition";

export type MetricKey = "nUMI" | "nGene" | "mito" | "ribo";

export interface MetricSpec {
  key: MetricKey;
  /** The name of the tab and of the chart's header. */
  title: string;
  yTitle: string;
  /** `percent`: the values are shares between 0 and 1. */
  mode: "integer" | "percent";
}

export const METRICS: readonly MetricSpec[] = [
  { key: "nUMI", title: "Number of transcripts", yTitle: "Number of transcripts", mode: "integer" },
  { key: "nGene", title: "Number of expressed genes", yTitle: "Number of expressed genes", mode: "integer" },
  { key: "mito", title: "Mitochondrial gene expression", yTitle: "Percentage of transcripts", mode: "percent" },
  { key: "ribo", title: "Ribosomal gene expression", yTitle: "Percentage of transcripts", mode: "percent" },
];

export interface MetricColumn extends MetricSpec {
  /** The numeric column of the data set that holds it. */
  column: string;
}

/** The metrics the data set names (`defaults.metrics`) whose column is there and numeric, in the order of the page. */
export function availableMetrics(m: Manifest): MetricColumn[] {
  const named = m.defaults?.metrics;
  if (named === null || named === undefined) return [];
  const out: MetricColumn[] = [];
  for (const spec of METRICS) {
    const column = named[spec.key];
    if (typeof column === "string" && m.meta.some((c) => c.name === column && c.kind === "numeric")) out.push({ ...spec, column });
  }
  return out;
}

/** The violins of `values` by the levels of `group`, a group without a cell with a value left out; the level that stands for a missing value is not a group. */
export function metricPanel(values: Numbers, group: Axis, mask?: Mask, title?: string): ViolinPanel {
  const panel = violinPanelOf({
    values,
    group: group.column,
    levels: group.levels,
    colors: group.colors,
    ...(mask === undefined ? {} : { mask }),
    ...(title === undefined ? {} : { title }),
  });
  const na = group.naLevel === null ? undefined : group.levels[group.naLevel];
  const drop = na === undefined ? -1 : panel.groups.indexOf(na);
  if (drop < 0) return panel;
  const keep = <T>(list: ArrayLike<T>): T[] => Array.from(list).filter((_, i) => i !== drop);
  return {
    ...(panel.title === undefined ? {} : { title: panel.title }),
    groups: keep(panel.groups),
    colors: keep(panel.colors),
    n: keep(panel.n),
    mean: keep(panel.mean),
    q1: keep(panel.q1),
    median: keep(panel.median),
    q3: keep(panel.q3),
    lowerFence: keep(panel.lowerFence),
    upperFence: keep(panel.upperFence),
    min: keep(panel.min),
    max: keep(panel.max),
    approximate: keep(panel.approximate),
    shapes: keep(panel.shapes),
  };
}
