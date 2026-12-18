// @vitest-environment happy-dom
// C-06: every kind of chart is drawn from its data and a style, a tip and a legend
// switch work, and the SVG and PNG files are made from the same picture.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  barOfCounts,
  Chart,
  ChartError,
  crossCounts,
  drawChart,
  exportPng,
  exportSvg,
  fixed,
  formatAs,
  isEmpty,
  legendOf,
  logTicks,
  quantile7,
  quantile8,
  sankeyOfCounts,
  significant,
  ticks,
  violinPanelOf,
  violinShape,
} from "@cnx/charts";
import type { BarSpec, ChartHost, ChartStyle, LinesSpec, PointPainter, SankeySpec, ScatterSpec, ViolinSpec } from "@cnx/charts";
import { pointsImage, svgToPng } from "@cnx/render";
import { chartStyleFrom, DEFAULT_CHART_STYLE } from "@cnx/ui";

const style: ChartStyle = DEFAULT_CHART_STYLE;
const interactive = { style, interactive: true };
const count = (text: string, part: string): number => text.split(part).length - 1;

const bar: BarSpec = {
  kind: "bar",
  categories: ["B cell", "T cell", "NK"],
  series: ["ctrl", "treated"],
  values: [
    [10, 20, 0],
    [5, 10, 8],
  ],
  colors: ["#123456", "#abcdef"],
  yTitle: "Number of cells",
  legendTitle: "condition",
};

const violin: ViolinSpec = {
  kind: "violin",
  mode: "integer",
  yTitle: "Number of transcripts",
  panels: [
    {
      groups: ["a", "b"],
      colors: ["#112233", "#445566"],
      n: [100, 50],
      mean: [10, 20],
      q1: [5, 15],
      median: [9, 19],
      q3: [14, 24],
      lowerFence: [1, 10],
      upperFence: [25, 35],
      min: [0, 8],
      max: [30, 40],
      approximate: [false, true],
      shapes: [{ lo: 0, hi: 30, density: [0.1, 0.5, 1, 0.5, 0.1] }, null],
    },
  ],
};

const lines: LinesSpec = {
  kind: "lines",
  series: ["s1", "s2"],
  colors: ["#aa0000", "#0000aa"],
  x: [
    [1, 10, 100, 1000],
    [1, 10, 100, 1000],
  ],
  y: [
    [0, 2, 4, 1],
    [0, 1, 1, 3],
  ],
  xLog: true,
  xTitle: "Length",
  yTitle: "Density",
  legendTitle: "Sample",
  namePrefix: "sample ",
};

/** Point i is at x = i, y = (7 i) mod 11; every third point has no group, the others alternate. */
function scatterOf(n: number): ScatterSpec {
  const x = new Float32Array(n);
  const y = new Float32Array(n);
  const group = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = i;
    y[i] = (i * 7) % 11;
    group[i] = i % 3 === 2 ? -1 : i % 2;
  }
  return { kind: "scatter", x, y, group, levels: ["g0", "g1"], colors: ["#e69f00", "#0072b2"], xTitle: "nUMI", yTitle: "nGene", groupTitle: "Group", size: 6, opacity: 0.7, hover: [{ name: "n", values: y }] };
}

const sankey: SankeySpec = {
  kind: "sankey",
  sources: ["A", "B"],
  targets: ["x", "y", "z"],
  sourceColors: ["#111111", "#222222"],
  targetColors: ["#333333", "#444444", "#555555"],
  links: [
    { source: 0, target: 0, value: 30 },
    { source: 0, target: 1, value: 10 },
    { source: 1, target: 1, value: 20 },
    { source: 1, target: 2, value: 40 },
    { source: 1, target: 0, value: 0 },
  ],
  firstTitle: "cluster",
  secondTitle: "sample",
};

/** A painter that records what the points layer does to it. */
function recorder() {
  const out = { fills: [] as string[], alphas: [] as number[], arcs: 0, rects: [] as number[][], fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1 };
  const g = {
    save: () => undefined,
    restore: () => undefined,
    beginPath: () => undefined,
    clip: () => undefined,
    moveTo: () => undefined,
    stroke: () => undefined,
    rect: (...a: number[]) => out.rects.push(a),
    arc: () => (out.arcs += 1),
    fill: () => {
      out.fills.push(out.fillStyle);
      out.alphas.push(out.globalAlpha);
    },
    get fillStyle() {
      return out.fillStyle;
    },
    set fillStyle(v: string) {
      out.fillStyle = v;
    },
    get strokeStyle() {
      return out.strokeStyle;
    },
    set strokeStyle(v: string) {
      out.strokeStyle = v;
    },
    get lineWidth() {
      return out.lineWidth;
    },
    set lineWidth(v: number) {
      out.lineWidth = v;
    },
    get globalAlpha() {
      return out.globalAlpha;
    },
    set globalAlpha(v: number) {
      out.globalAlpha = v;
    },
  };
  return { g: g as unknown as PointPainter, out };
}

describe("numbers", () => {
  it("writes counts with thousands, shares as percentages and three significant digits", () => {
    expect(fixed(1234567.4, 0)).toBe("1,234,567");
    expect(fixed(-0.001, 1)).toBe("0.0");
    expect(significant(0.123456)).toBe("0.123");
    expect(significant(12345.6)).toBe("12,346");
    expect(formatAs(0.1234, "percent")).toBe("12.3%");
    expect(formatAs(7.9, "integer")).toBe("8");
    expect(formatAs(3.14159, 2)).toBe("3.14");
  });
  it("makes round ticks, and log ticks at 1 to 9, 1-2-5 or 1 per decade, as many as fit", () => {
    expect(ticks(0, 100, 5).values).toEqual([0, 20, 40, 60, 80, 100]);
    expect(ticks(0, 1, 5, 1).step).toBe(1);
    expect(logTicks(0, 2, 30).values).toHaveLength(19);
    expect(logTicks(0, 3, 10).values).toHaveLength(10);
    expect(logTicks(0, 6, 4).values).toEqual([0, 2, 4, 6]);
  });
  it("takes quantiles the way R does", () => {
    const x = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    expect(quantile7(x, 0.25)).toBeCloseTo(3.25);
    expect(quantile7(x, 0.5)).toBe(5.5);
    expect(quantile8(x, 0.5)).toBe(5.5);
    expect(quantile8(x, 0.25)).toBeCloseTo(2.9166667, 6);
  });
});

describe("bar", () => {
  it("draws a segment per value in the colour of its series, on the background of the style", () => {
    const d = drawChart(bar, 400, 300, { style });
    expect(count(d.svg, 'fill="#123456"')).toBe(2);
    expect(count(d.svg, 'fill="#abcdef"')).toBe(3);
    expect(d.svg).toContain("Number of cells");
    expect(d.svg).toContain("B cell");
    expect(d.svg.startsWith("<svg")).toBe(true);
    expect(d.svg).toContain(`fill="${style.surface}"`);
    expect(d.tips).toHaveLength(0);
  });
  it("leaves a switched-off series out and has a tip per category on screen", () => {
    const d = drawChart(bar, 400, 300, { ...interactive, hidden: new Set([0]) });
    expect(count(d.svg, 'fill="#123456"')).toBe(0);
    expect(d.tips).toHaveLength(3);
    expect(count(d.svg, 'class="cnx-chart-hit"')).toBe(3);
    expect(d.tips[0]).toEqual({ title: { text: "B cell" }, rows: [{ label: "treated", value: "5", color: "#abcdef" }] });
    const both = drawChart(bar, 400, 300, interactive);
    expect(both.tips[1]?.rows.map((r) => r.label)).toEqual(["treated", "ctrl"]);
  });
  it("runs shares from 0 to 100 % and gives the counts in the tip", () => {
    const shares: BarSpec = {
      ...bar,
      values: [
        [0.5, 0.25, 0],
        [0.5, 0.75, 1],
      ],
      percent: true,
      counts: [
        [10, 5, 0],
        [10, 15, 8],
      ],
      yTitle: "Percent of cells",
    };
    const d = drawChart(shares, 400, 300, interactive);
    expect(d.svg).toContain(">100%<");
    expect(d.svg).toContain(">0%<");
    expect(d.tips[1]?.rows).toContainEqual({ label: "treated", value: "75.0% (15)", color: "#abcdef" });
  });
  it("gives each category its own colour when there is one series, with an outline and no legend", () => {
    const one: BarSpec = { kind: "bar", categories: ["a", "b"], series: ["n"], values: [[3, 4]], colors: [], categoryColors: ["#010203", "#040506"], outline: { color: "#000000", width: 2 } };
    const d = drawChart(one, 300, 200, interactive);
    expect(d.svg).toContain('fill="#010203"');
    expect(d.svg).toContain('fill="#040506"');
    expect(d.svg).toContain('stroke="#000000" stroke-width="2"');
    expect(legendOf(one, style)).toBeNull();
    expect(d.tips[0]).toEqual({ rows: [{ label: "a", value: "3", color: "#010203" }] });
  });
  it("takes colours as inputs: a bad one is the fallback and no markup gets through", () => {
    const d = drawChart({ ...bar, colors: ['"><script>', "#abcdef"], categories: ["<b>x</b>", "T", "NK"] }, 400, 300, { style });
    expect(d.svg).not.toContain("<script>");
    expect(d.svg).toContain(`fill="${style.fallback}"`);
    expect(d.svg).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
  it("is empty without categories", () => {
    expect(isEmpty({ ...bar, categories: [] })).toBe(true);
    expect(isEmpty(bar)).toBe(false);
  });
});

describe("violin", () => {
  it("draws a shape, a box and a mean line per group, and a line where there is no shape", () => {
    const d = drawChart(violin, 400, 300, interactive);
    expect(count(d.svg, "<path")).toBe(1);
    expect(d.svg).toContain('fill="#112233" fill-opacity="0.5"');
    expect(count(d.svg, 'stroke-dasharray="3,2"')).toBe(2);
    expect(d.svg).toContain(`stroke="${style.box}"`);
    expect(d.svg).toContain(">a<");
    expect(d.svg).toContain("Number of transcripts");
    expect(d.svg).toContain('stroke="#445566" stroke-width="2"');
  });
  it("tells n, the box, the fences and the extremes in the tip, and that a shape is approximate", () => {
    const d = drawChart(violin, 400, 300, interactive);
    expect(d.tips).toHaveLength(2);
    expect(d.tips[0]?.rows.map((r) => `${r.label}=${r.value}`)).toEqual(["n=100", "max=30", "upper fence=25", "q3=14", "mean=10", "median=9", "q1=5", "lower fence=1", "min=0"]);
    expect(d.tips[0]?.note).toBeUndefined();
    expect(d.tips[1]?.note).toBe("density: quantile approximation");
  });
  it("puts panels three to a row on one axis, a percent axis from 0 to 100 %", () => {
    const panel = violin.panels[0] as ViolinSpec["panels"][number];
    const four: ViolinSpec = { ...violin, mode: "percent", panels: [0, 1, 2, 3].map((i) => ({ ...panel, title: `p${i}` })) };
    const d = drawChart(four, 600, 400, { style });
    for (const i of [0, 1, 2, 3]) expect(d.svg).toContain(`>p${i}<`);
    // the first panel of each of the two rows has the axis labels
    expect(count(d.svg, ">100%<")).toBe(2);
  });
  it("is empty when no panel has a group", () => {
    expect(isEmpty({ ...violin, panels: [] })).toBe(true);
    expect(isEmpty(violin)).toBe(false);
  });
});

describe("lines", () => {
  it("fills each series to zero and labels a log axis at its powers", () => {
    const d = drawChart(lines, 500, 300, { style });
    expect(count(d.svg, "<path")).toBe(2);
    expect(d.svg).toContain('fill="#aa0000" fill-opacity="0.5"');
    expect(d.svg).toContain(">1,000<");
    expect(d.svg).toContain(">Length<");
  });
  it("draws open lines in one colour when asked to", () => {
    const d = drawChart({ ...lines, fill: false, lineColor: "#00ff00", lineWidth: 3, xLog: false }, 500, 300, { style });
    expect(count(d.svg, 'fill="none" stroke="#00ff00" stroke-width="3"')).toBe(2);
  });
  it("keeps the x range it is given", () => {
    const d = drawChart({ ...lines, xLog: false, xRange: [0, 2000] }, 500, 300, { style });
    expect(d.svg).toContain(">2,000<");
  });
  it("tells every series at the pointer's x, except one that is switched off", () => {
    const d = drawChart(lines, 500, 300, interactive);
    const at = d.hover?.(300, 100);
    expect(at?.rows).toHaveLength(2);
    expect(at?.title?.text.startsWith("Length: ")).toBe(true);
    expect(d.hover?.(1, 1)).toBeNull();
    const off = drawChart(lines, 500, 300, { ...interactive, hidden: new Set([1]) });
    expect(count(off.svg, "<path")).toBe(1);
    expect(off.hover?.(250, 100)?.rows.map((r) => r.label)).toEqual(["sample s1"]);
  });
  it("tells the nearest point in the closest mode", () => {
    const d = drawChart({ ...lines, hover: "closest", hoverX: "Length", hoverY: "Density" }, 500, 300, interactive);
    // the highest point of s1 is (100, 4): look for it under the pointer
    let found: ReturnType<NonNullable<typeof d.hover>> = null;
    for (let x = 40; x < 480 && found === null; x += 2) {
      for (let y = 12; y < 254; y += 2) {
        const t = d.hover?.(x, y) ?? null;
        if (t?.rows[1]?.value === "4.00") {
          found = t;
          break;
        }
      }
    }
    expect(found).toMatchObject({ title: { text: "sample s1" }, rows: [{ label: "Length", value: "100.00" }, { label: "Density", value: "4.00" }] });
  });
});

describe("scatter", () => {
  it("draws the axes as SVG and the points through a painter, by group, the ungrouped ones in the fallback colour", () => {
    const spec = scatterOf(30);
    const d = drawChart(spec, 400, 300, interactive);
    expect(d.svg).toContain("<!--cnx-points-->");
    expect(d.svg).toContain(">nUMI<");
    expect(d.points?.count).toBe(30);
    const r = recorder();
    d.points?.paint(r.g, 2);
    expect(r.out.fills).toEqual([style.fallback, "#e69f00", "#0072b2"]);
    expect(r.out.alphas).toEqual([0.7, 0.7, 0.7]);
    expect(r.out.arcs).toBe(30);
    expect(r.out.rects[0]).toEqual([0, 0, (d.points?.area.width ?? 0) * 2, (d.points?.area.height ?? 0) * 2]);
    const off = drawChart(spec, 400, 300, { ...interactive, hidden: new Set([0]) });
    const h = recorder();
    off.points?.paint(h.g, 1);
    expect(h.out.fills).toEqual([style.fallback, "#0072b2"]);
    expect(h.out.arcs).toBe(20);
  });
  it("paints tiny points as squares", () => {
    const d = drawChart({ ...scatterOf(10), size: 2 }, 400, 300, interactive);
    const r = recorder();
    d.points?.paint(r.g, 1);
    expect(r.out.arcs).toBe(0);
    // the clip and a square per point
    expect(r.out.rects).toHaveLength(1 + 10);
  });
  it("finds the point under the pointer and tells its columns", () => {
    const spec = scatterOf(30);
    const d = drawChart(spec, 400, 300, interactive);
    const area = d.points?.area as { x: number; y: number; width: number; height: number };
    // x runs 0 to 29 and y 0 to 10, each with a padding of 4 % and 6 % of its range on both sides
    const xlo = -29 * 0.04;
    const xspan = 29 * 1.08;
    const yhi = 10 * 1.06;
    const yspan = 10 * 1.12;
    // point 3 is in group g1 at y = 10
    const tip = d.hover?.(area.x + ((3 - xlo) / xspan) * area.width, area.y + ((yhi - 10) / yspan) * area.height);
    expect(tip?.title).toEqual({ text: "Group g1", color: "#0072b2" });
    expect(tip?.rows).toEqual([
      { label: "n", value: "10" },
      { label: "nUMI", value: "3.00" },
      { label: "nGene", value: "10" },
    ]);
    expect(d.hover?.(1, 1)).toBeNull();
  });
  it("writes the points as shapes into a vector picture, or as an image when told how to paint them", () => {
    const spec = scatterOf(30);
    const vector = exportSvg(spec, 400, 300, { style });
    expect(count(vector.svg, "<circle")).toBe(30);
    expect(vector.svg).not.toContain("<!--cnx-points-->");
    const raster = exportSvg(spec, 400, 300, { style, rasterize: () => "data:image/png;base64,AAAA" });
    expect(raster.svg).toContain('href="data:image/png;base64,AAAA"');
    expect(count(raster.svg, "<circle")).toBe(0);
    expect(() => exportSvg(scatterOf(20001), 400, 300, { style })).toThrow(ChartError);
  });
  it("draws the trend line", () => {
    const d = drawChart({ ...scatterOf(10), trend: { x: [0, 9], y: [0, 5], color: "#ff0000", width: 3 } }, 400, 300, interactive);
    expect(d.svg).toContain('stroke="#ff0000" stroke-width="3"');
  });
  it("is empty without points", () => {
    expect(isEmpty(scatterOf(0))).toBe(true);
  });
});

describe("sankey", () => {
  it("draws a link per positive value in the colour of its source, and a node per level, each with a tip", () => {
    const d = drawChart(sankey, 600, 400, interactive);
    expect(count(d.svg, 'class="cnx-chart-link"')).toBe(4);
    expect(count(d.svg, 'fill="#111111" fill-opacity="0.35"')).toBe(2);
    expect(count(d.svg, 'fill="#222222" fill-opacity="0.35"')).toBe(2);
    expect(d.tips).toHaveLength(9);
    expect(d.tips[0]?.rows).toEqual([
      { label: "cluster", value: "A" },
      { label: "sample", value: "x" },
      { label: "Number of cells", value: "30" },
    ]);
    expect(d.tips[4]).toEqual({ title: { text: "A" }, rows: [{ label: "cells", value: "40" }] });
    expect(d.tips[8]).toEqual({ title: { text: "z" }, rows: [{ label: "cells", value: "40" }] });
    expect(d.svg).toContain(">A<");
  });
  it("makes the width of a node proportional to its total", () => {
    const d = drawChart(sankey, 600, 400, { style });
    const widths = [...d.svg.matchAll(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="20" fill="#(?:111111|222222)"/g)].map((m) => Number(m[1]));
    expect(widths).toHaveLength(2);
    expect((widths[1] as number) / (widths[0] as number)).toBeCloseTo(60 / 40, 1);
  });
  it("is empty when no link has a value", () => {
    expect(isEmpty({ ...sankey, links: [{ source: 0, target: 0, value: 0 }] })).toBe(true);
  });
});

describe("summary", () => {
  const group = { kind: "categorical" as const, codes: new Uint8Array([0, 0, 0, 0, 0, 1, 1, 1, 2, 0]), nLevels: 3 };
  const values = new Float32Array([1, 2, 3, 4, 5, 10, 20, NaN, 7, 100]);
  it("takes n, the box, the fences and the extremes of every group from all finite values", () => {
    const p = violinPanelOf({ values, group, levels: ["a", "b", "c"], colors: ["#1", "#2", "#3"], title: "nUMI" });
    expect(p.groups).toEqual(["a", "b", "c"]);
    expect(p.n).toEqual([6, 2, 1]);
    expect(p.mean[0]).toBeCloseTo(115 / 6);
    expect(p.median[0]).toBe(3.5);
    expect(p.q1[0]).toBe(2.25);
    expect(p.q3[0]).toBe(4.75);
    // 100 is beyond q3 + 1.5 IQR = 8.5: the upper fence is the largest value within it
    expect(p.upperFence[0]).toBe(5);
    expect(p.lowerFence[0]).toBe(1);
    expect(p.min[0]).toBe(1);
    expect(p.max[0]).toBe(100);
    expect(p.title).toBe("nUMI");
    expect(p.shapes[0]?.density).toHaveLength(96);
    expect(Math.max(...Array.from(p.shapes[0]?.density ?? []))).toBe(1);
    expect(p.shapes[2]).toBeNull();
    expect(p.approximate).toEqual([false, false, false]);
  });
  it("leaves out missing values, the cells a mask hides and the groups without a value", () => {
    const mask = new Uint8Array([1, 1, 1, 1, 1, 0, 0, 0, 0, 0]);
    const p = violinPanelOf({ values, group, levels: ["a", "b", "c"], colors: [], mask });
    expect(p.groups).toEqual(["a"]);
    expect(p.n).toEqual([5]);
    const ints = violinPanelOf({ values: new Int32Array([1, -2147483648, 3]), group: { kind: "categorical", codes: new Uint8Array([0, 0, 0]), nLevels: 1 }, levels: ["x"], colors: ["#1"] });
    expect(ints.n).toEqual([2]);
  });
  it("makes the shape from mid quantiles when a group is large, and says so", () => {
    const n = 10000;
    const big = Float32Array.from({ length: n }, (_, i) => i);
    const g = { kind: "categorical" as const, codes: new Uint8Array(n), nLevels: 1 };
    const p = violinPanelOf({ values: big, group: g, levels: ["all"], colors: ["#1"], sample: 512 });
    expect(p.approximate).toEqual([true]);
    expect(p.n).toEqual([n]);
    expect(p.max).toEqual([n - 1]);
    expect(p.shapes[0]?.hi).toBe(n - 1);
  });
  it("gives no shape for a single value or equal values", () => {
    expect(violinShape([1], 1, 1)).toBeNull();
    expect(violinShape([2, 2, 2], 2, 2)).toBeNull();
    expect(violinShape([1, 2, 3, 4], 1, 4, 5)?.density).toHaveLength(5);
  });
  const first = { kind: "categorical" as const, codes: new Uint8Array([0, 0, 0, 1, 1, 2]), nLevels: 3 };
  const second = { kind: "categorical" as const, codes: new Uint8Array([0, 1, 1, 1, 1, 0]), nLevels: 2 };
  it("counts the cells of two columns, with or without a mask", () => {
    expect(Array.from(crossCounts(first, second))).toEqual([1, 2, 0, 2, 1, 0]);
    expect(Array.from(crossCounts(first, second, new Uint8Array([1, 1, 1, 0, 0, 1])))).toEqual([1, 2, 0, 0, 1, 0]);
    expect(() => crossCounts(first, { ...second, codes: new Uint8Array(2) })).toThrow(RangeError);
  });
  it("makes bars of counts or of shares of the cells of each bar, and a Sankey of the pairs that have cells", () => {
    const input = { firstLevels: ["u", "v", "w"], secondLevels: ["p", "q"], counts: crossCounts(first, second), firstColors: ["#1", "#2", "#3"], secondColors: ["#a", "#b"], firstTitle: "first", secondTitle: "second" };
    const n = barOfCounts(input, false);
    expect(n.values).toEqual([
      [1, 0, 1],
      [2, 2, 0],
    ]);
    expect(n.yTitle).toBe("Number of cells");
    expect(n.legendTitle).toBe("second");
    const p = barOfCounts(input, true);
    expect(p.values[0]).toEqual([1 / 3, 0, 1]);
    expect(p.values[1]).toEqual([2 / 3, 1, 0]);
    expect(p.counts).toEqual(n.values);
    expect(p.yTitle).toBe("Percent of cells");
    const s = sankeyOfCounts(input);
    expect(s.sources).toEqual(["u", "v", "w"]);
    expect(s.links).toHaveLength(4);
    expect(s.links.reduce((a, l) => a + l.value, 0)).toBe(6);
    expect(s.sourceColors).toEqual(["#1", "#2", "#3"]);
    const only = new Uint32Array([1, 2, 0, 0, 0, 0]);
    expect(sankeyOfCounts({ ...input, counts: only }).sources).toEqual(["u"]);
    expect(barOfCounts({ ...input, counts: only }, false).series).toEqual(["p", "q"]);
  });
});

describe("export", () => {
  it("puts the legend of a chart that has one on the right of the picture, a switched-off item dimmed", () => {
    const d = exportSvg(bar, 400, 300, { style, hidden: new Set([1]) });
    expect(d.width).toBeGreaterThan(400);
    expect(d.height).toBe(300);
    expect(d.svg).toContain(">condition<");
    expect(d.svg).toContain(">ctrl<");
    expect(d.svg).toContain('fill="#abcdef" fill-opacity="0.25"');
    expect(count(d.svg, '<rect width="100%"')).toBe(1);
    expect(d.svg.endsWith("</svg>")).toBe(true);
  });
  it("has no legend where the chart has none, and no tip or hit area", () => {
    for (const spec of [violin, sankey]) {
      const d = exportSvg(spec, 500, 300, { style });
      expect(d.width).toBe(500);
      expect(d.svg).not.toContain("data-tip");
      expect(d.svg).not.toContain("cnx-chart-hit");
    }
    expect(legendOf(violin, style)).toBeNull();
    expect(legendOf(scatterOf(3), style)?.items.map((i) => i.label)).toEqual(["g0", "g1"]);
    expect(legendOf(lines, style)?.title).toBe("Sample");
  });
  it("is a standalone SVG for every kind, as wide as it says", () => {
    for (const spec of [bar, violin, lines, scatterOf(20), sankey]) {
      const d = exportSvg(spec, 500, 300, { style });
      const doc = new DOMParser().parseFromString(d.svg, "image/svg+xml");
      expect(doc.documentElement.tagName).toBe("svg");
      expect(Number(doc.documentElement.getAttribute("width"))).toBeCloseTo(d.width, 1);
      expect(Number(doc.documentElement.getAttribute("height"))).toBeCloseTo(d.height, 1);
    }
  });
  it("makes the PNG of the SVG picture through the host at twice the size, and paints the points with it", async () => {
    const calls: unknown[][] = [];
    const host: ChartHost = {
      paintCanvas: () => undefined,
      pointsImage: (w, h, ratio, paint) => {
        paint(recorder().g);
        calls.push(["points", w, h, ratio]);
        return "data:image/png;base64,AAAA";
      },
      svgToPng: async (svg, w, h, ratio) => {
        calls.push(["png", svg.startsWith("<svg"), w, h, ratio]);
        return new Blob(["png"], { type: "image/png" });
      },
    };
    const blob = await exportPng(scatterOf(50), 400, 300, { style }, host);
    expect(blob.type).toBe("image/png");
    expect(calls[0]?.[0]).toBe("points");
    expect(calls[0]?.[3]).toBe(2);
    expect(calls[1]).toEqual(["png", true, expect.any(Number), 300, 2]);
    expect(Number(calls[1]?.[2])).toBeGreaterThan(400);
  });
});

describe("render: the image functions", () => {
  const fakeCanvas = () => {
    const ops: unknown[][] = [];
    const g = new Proxy({} as Record<string, unknown>, { get: (_t, k: string) => (...a: unknown[]) => ops.push([k, ...a]) });
    const canvas = { width: 0, height: 0, getContext: () => g, toBlob: (cb: (b: Blob) => void) => cb(new Blob(["x"], { type: "image/png" })), toDataURL: () => "data:image/png;base64,QQ==" };
    return { canvas: canvas as unknown as HTMLCanvasElement, ops };
  };
  it("draws the SVG at `ratio` times its size and saves a PNG", async () => {
    const made = fakeCanvas();
    const loaded: string[] = [];
    const png = await svgToPng(
      "<svg>é</svg>",
      100,
      50,
      2,
      async (url) => {
        loaded.push(url);
        return {} as CanvasImageSource;
      },
      () => made.canvas,
    );
    expect(png.type).toBe("image/png");
    expect(loaded[0]?.startsWith("data:image/svg+xml;charset=utf-8,")).toBe(true);
    expect(decodeURIComponent(loaded[0]?.split(",")[1] ?? "")).toBe("<svg>é</svg>");
    expect(made.ops.map((o) => o[0])).toEqual(["scale", "drawImage"]);
    expect(made.ops[0]).toEqual(["scale", 2, 2]);
    expect(made.ops[1]?.slice(2)).toEqual([0, 0, 100, 50]);
  });
  it("paints a picture of the size at the ratio and gives it as an address", () => {
    const made = fakeCanvas();
    let sized: number[] = [];
    const url = pointsImage(
      10.2,
      5,
      2,
      (g) => g.fillRect(0, 0, 1, 1),
      (w, h) => {
        sized = [w, h];
        return made.canvas;
      },
    );
    expect(url).toBe("data:image/png;base64,QQ==");
    expect(sized).toEqual([21, 10]);
    expect(made.ops).toEqual([["fillRect", 0, 0, 1, 1]]);
  });
});

describe("the style of the charts", () => {
  it("is read from the variables of the stylesheet, the default where one is missing", () => {
    const s = chartStyleFrom((v) => (v === "--cnx-color-border-soft" ? " #101010 " : v === "--cnx-font-family" ? "Arial" : ""));
    expect(s.grid).toBe("#101010");
    expect(s.font).toBe("Arial");
    expect(s.axis).toBe(DEFAULT_CHART_STYLE.axis);
  });
});

// ---- the component ----

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});
function mount(vnode: preact.VNode): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(vnode, host as HTMLElement));
  return host;
}
const click = (el: Element) => act(() => (el as HTMLElement).click());
const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T => {
  const el = root.querySelector<T>(sel);
  if (el === null) throw new Error(`no element for ${sel}`);
  return el;
};
function fakeHost() {
  const painted: number[] = [];
  const png: Array<[number, number, number]> = [];
  const h: ChartHost = {
    paintCanvas: (canvas, paint) => {
      painted.push(canvas.width);
      paint(recorder().g);
    },
    pointsImage: () => "data:image/png;base64,AAAA",
    svgToPng: async (_svg, w, hh, r) => {
      png.push([w, hh, r]);
      return new Blob(["png"], { type: "image/png" });
    },
  };
  return { h, painted, png };
}

describe("Chart", () => {
  it("draws the chart at the size it is given, with a legend whose items switch series off and on", () => {
    const f = fakeHost();
    const el = mount(<Chart spec={bar} style={style} host={f.h} width={400} height={300} filename="x" />);
    expect(q(el, ".cnx-chart").getAttribute("data-kind")).toBe("bar");
    expect(q(el, "svg").getAttribute("width")).toBe("400");
    expect(count(el.innerHTML, 'fill="#123456"')).toBeGreaterThan(0);
    const items = [...el.querySelectorAll<HTMLButtonElement>(".cnx-chart-legend button")];
    expect(items.map((b) => b.textContent)).toEqual(["ctrl", "treated"]);
    expect(items.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "true"]);
    click(items[0] as Element);
    expect(el.querySelector('.cnx-chart-drawing rect[fill="#123456"]')).toBeNull();
    expect(q(el, '.cnx-chart-legend button[data-series="0"]').getAttribute("aria-pressed")).toBe("false");
    click(q(el, '.cnx-chart-legend button[data-series="0"]'));
    expect(el.querySelector('.cnx-chart-drawing rect[fill="#123456"]')).not.toBeNull();
  });
  it("says what it is told when there is nothing to draw", () => {
    const f = fakeHost();
    const el = mount(<Chart spec={{ ...bar, categories: [] }} style={style} host={f.h} width={400} height={300} filename="x" empty="Nothing here." />);
    expect(el.textContent).toBe("Nothing here.");
    expect(el.querySelector("svg")).toBeNull();
  });
  it("draws one of each kind", () => {
    const f = fakeHost();
    for (const spec of [bar, violin, lines, scatterOf(40), sankey]) {
      const el = mount(<Chart spec={spec} style={style} host={f.h} width={500} height={300} filename="x" />);
      expect(q(el, ".cnx-chart").getAttribute("data-kind")).toBe(spec.kind);
      expect(el.querySelectorAll(".cnx-chart-drawing svg")).toHaveLength(1);
      render(null, el);
      el.remove();
      host = null;
    }
  });
  it("paints the points of a scatter chart on a canvas of the size of the plot area through the host", () => {
    const f = fakeHost();
    const el = mount(<Chart spec={scatterOf(40)} style={style} host={f.h} width={500} height={300} filename="x" />);
    const canvas = q<HTMLCanvasElement>(el, "canvas.cnx-chart-canvas");
    expect(f.painted.length).toBeGreaterThan(0);
    expect(canvas.width).toBe(Math.ceil(parseFloat(canvas.style.width) * (typeof devicePixelRatio === "number" ? devicePixelRatio : 1)));
  });
  it("shows the tip of the shape under the pointer", () => {
    const f = fakeHost();
    const el = mount(<Chart spec={bar} style={style} host={f.h} width={400} height={300} filename="x" />);
    expect(el.querySelector(".cnx-chart-tip")).toBeNull();
    act(() => {
      q(el, ".cnx-chart-hit").dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 60, clientY: 60 }));
    });
    const tip = q(el, ".cnx-chart-tip");
    expect(tip.textContent).toContain("B cell");
    expect(tip.textContent).toContain("treated: 5");
    act(() => {
      q(el, ".cnx-chart-plot").dispatchEvent(new MouseEvent("mouseleave", { bubbles: true }));
    });
    expect(el.querySelector(".cnx-chart-tip")).toBeNull();
  });
  it("saves the SVG and the PNG of what is shown", async () => {
    const f = fakeHost();
    const saved: Array<[Blob, string]> = [];
    const el = mount(<Chart spec={bar} style={style} host={f.h} width={400} height={300} filename="composition" save={(b, n) => saved.push([b, n])} />);
    click(q(el, '[data-action="svg"]'));
    expect(saved[0]?.[1]).toBe("composition.svg");
    const svg = await (saved[0]?.[0] as Blob).text();
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain(">condition<");
    click(q(el, '[data-action="png"]'));
    await vi.waitFor(() => expect(saved).toHaveLength(2));
    expect(saved[1]?.[1]).toBe("composition.png");
    expect(f.png[0]?.[1]).toBe(300);
    expect(f.png[0]?.[2]).toBe(2);
  });
  it("tells why a picture could not be saved", async () => {
    const f = fakeHost();
    f.h.svgToPng = () => Promise.reject(new Error("no picture"));
    const el = mount(<Chart spec={bar} style={style} host={f.h} width={400} height={300} filename="x" save={() => undefined} />);
    click(q(el, '[data-action="png"]'));
    await vi.waitFor(() => expect(el.querySelector('[role="alert"]')?.textContent).toBe("no picture"));
  });
});

it("keeps signed zeros, negative values and exact duplicate weights in grouped violins", () => {
  const values = new Float32Array([0, -0, -2, 0, 0, 3, 0, -1, 0, 0, 0, 0]);
  const group = { kind: "categorical" as const, codes: new Uint8Array(values.length), nLevels: 1 };
  const panel = violinPanelOf({ values, group, levels: ["x"], colors: ["#000"] });
  expect(panel.n).toEqual([12]);
  expect(panel.mean).toEqual([0]);
  expect(panel.min).toEqual([-2]);
  expect(panel.max).toEqual([3]);
  expect(panel.median).toEqual([0]);
  expect(panel.shapes[0]).toEqual(violinShape(Float64Array.from(values).sort(), -2, 3));
});
