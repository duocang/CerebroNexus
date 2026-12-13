// The two pictures of "Distribution along pseudotime" (TRJ-011) as chart specs: a density curve for each
// level of a grouping variable, or the points of a number by pseudotime with a smoothed line through them.
import type { LinesSpec, ScatterSpec } from "@cnx/charts";
import { gaussianDensity, kernelSmooth } from "./distribution";
import type { Curve } from "./distribution";
import type { CategoryVariable, NumberVariable } from "./variables";

/** Cells of a level that are needed for a curve of it (the old page drew the levels with more than one). */
export const MIN_CELLS = 2;

export interface DensityLine {
  level: string;
  color: string;
  /** Cells of the level. */
  n: number;
  curve: Curve;
}

/** The curve of every level that has at least two cells, in the order of the levels; a missing-value level has none. */
export function densityLines(v: CategoryVariable, pseudotime: ArrayLike<number>): DensityLine[] {
  const counts = new Uint32Array(v.levels.length);
  for (let i = 0; i < v.codes.length; i++) counts[v.codes[i] as number] = (counts[v.codes[i] as number] as number) + 1;
  const out: DensityLine[] = [];
  v.levels.forEach((level, k) => {
    const n = counts[k] as number;
    if (k === v.naLevel || n < MIN_CELLS) return;
    const values = new Float64Array(n);
    let at = 0;
    for (let i = 0; i < v.codes.length; i++) if (v.codes[i] === k) values[at++] = pseudotime[i] as number;
    out.push({ level, color: v.colors[k] ?? "", n, curve: gaussianDensity(values) });
  });
  return out;
}

/** The curves cut to the range of the pseudotime of all cells, as the old page's x axis did. */
function within(curve: Curve, range: readonly [number, number]): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  for (let k = 0; k < curve.x.length; k++) {
    const v = curve.x[k] as number;
    if (v >= range[0] && v <= range[1]) {
      x.push(v);
      y.push(curve.y[k] as number);
    }
  }
  return { x, y };
}

export function densitySpec(lines: readonly DensityLine[], range: readonly [number, number], opacity: number, groupTitle: string): LinesSpec {
  const cut = lines.map((l) => within(l.curve, range));
  return {
    kind: "lines",
    series: lines.map((l) => l.level),
    colors: lines.map((l) => l.color),
    x: cut.map((c) => c.x),
    y: cut.map((c) => c.y),
    xRange: range,
    fill: true,
    fillOpacity: opacity,
    hover: "x",
    xTitle: "Pseudotime",
    yTitle: "Density",
    legendTitle: groupTitle,
  };
}

export interface PointOptions {
  size: number;
  opacity: number;
  trend: boolean;
  bandwidth: number;
  width: number;
  trendColor: string;
  states: { codes: ArrayLike<number>; levels: readonly string[]; colors: readonly string[] };
  /** Number of transcripts and of expressed genes of every point, when the data set has them. */
  hover: ReadonlyArray<{ name: string; values: ArrayLike<number> }>;
  /** The names of the cells, when there are few enough to show. */
  names: ReadonlyArray<string> | null;
}

export function scatterSpec(v: NumberVariable, pseudotime: ArrayLike<number>, o: PointOptions): ScatterSpec {
  const smooth = o.trend ? kernelSmooth(pseudotime, v.values, o.bandwidth) : null;
  return {
    kind: "scatter",
    x: pseudotime,
    y: v.values,
    group: o.states.codes,
    levels: o.states.levels,
    colors: o.states.colors,
    xTitle: "Pseudotime",
    yTitle: v.name,
    groupTitle: "State",
    size: o.size,
    opacity: o.opacity,
    hover: o.hover,
    ...(o.names === null ? {} : { labels: [{ name: "Cell", values: o.names }] }),
    ...(smooth === null ? {} : { trend: { x: smooth.x, y: smooth.y, color: o.trendColor, width: o.width } }),
  };
}
