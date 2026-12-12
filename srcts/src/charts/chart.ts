// One entry for the five kinds: drawing, the legend and the pictures for a file.
import { drawBar } from "./bar";
import { drawLines } from "./lines";
import { drawSankey } from "./sankey";
import { drawScatter, POINTS_MARKER } from "./scatter";
import { esc, estimateWidth, maxOf, px, safeColor, svgOpen, text, clip } from "./svg";
import { drawViolin } from "./violin";
import { ChartError } from "./types";
import type { ChartDrawing, ChartSpec, ChartStyle, DrawOptions, Measure, PointPainter, PointsLayer } from "./types";

/** Up to this many points are written as shapes into a vector picture; more need `rasterize`. */
export const VECTOR_POINTS_MAX = 20000;

/** The drawing of a chart of `width` x `height` CSS pixels. */
export function drawChart(spec: ChartSpec, width: number, height: number, opts: DrawOptions): ChartDrawing {
  switch (spec.kind) {
    case "bar":
      return drawBar(spec, width, height, opts);
    case "violin":
      return drawViolin(spec, width, height, opts);
    case "lines":
      return drawLines(spec, width, height, opts);
    case "scatter":
      return drawScatter(spec, width, height, opts);
    case "sankey":
      return drawSankey(spec, width, height, opts);
  }
}

export interface ChartLegend {
  title: string;
  items: ReadonlyArray<{ label: string; color: string }>;
}

/** The legend of a chart that has one: bar series, lines, scatter levels. Switching an item off is by its index. */
export function legendOf(spec: ChartSpec, style: ChartStyle): ChartLegend | null {
  const items = (labels: readonly string[], colors: readonly string[]) => labels.map((label, i) => ({ label, color: safeColor(colors[i], style.fallback) }));
  if (spec.kind === "bar" && spec.categoryColors === undefined) return { title: spec.legendTitle ?? "", items: items(spec.series, spec.colors) };
  if (spec.kind === "lines") return { title: spec.legendTitle ?? "", items: items(spec.series, spec.colors) };
  if (spec.kind === "scatter" && spec.levels.length > 0) return { title: spec.groupTitle ?? "", items: items(spec.levels, spec.colors) };
  return null;
}

/** Whether there is nothing to draw: no category, no group, no point, no link, no series. */
export function isEmpty(spec: ChartSpec): boolean {
  switch (spec.kind) {
    case "bar":
      return spec.categories.length === 0 || spec.series.length === 0;
    case "violin":
      return spec.panels.every((p) => p.groups.length === 0);
    case "lines":
      return spec.series.length === 0;
    case "scatter":
      return spec.x.length === 0;
    case "sankey":
      return !spec.links.some((l) => l.value > 0);
  }
}

function legendSvg(legend: ChartLegend, hidden: ReadonlySet<number>, x: number, style: ChartStyle, measure: Measure): { markup: string; width: number; height: number } {
  const out: string[] = [];
  let y = 18;
  if (legend.title !== "") {
    out.push(text(x, y, legend.title, ` font-weight="600" fill="${style.title}"`));
    y += 20;
  }
  legend.items.forEach((item, i) => {
    out.push(`<rect x="${px(x)}" y="${px(y - 10)}" width="12" height="12" rx="2" fill="${item.color}"${hidden.has(i) ? ' fill-opacity="0.25"' : ""}/>`);
    out.push(text(x + 18, y, clip(item.label, 32), ` fill="${hidden.has(i) ? style.tick : style.title}"`));
    y += 18;
  });
  const widest = 26 + maxOf(legend.items.map((it) => measure(clip(it.label, 32), 12)), 0);
  return { markup: out.join(""), width: Math.max(widest, legend.title !== "" ? measure(legend.title, 12) : 0) + 12, height: y };
}

export interface ExportOptions {
  style: ChartStyle;
  hidden?: ReadonlySet<number>;
  measure?: Measure;
  /** Paints the scatter points into a picture and gives its `data:` address; without it the points are written as shapes. */
  rasterize?: (points: PointsLayer) => string;
}

export interface ChartPicture {
  svg: string;
  width: number;
  height: number;
}

/** The chart of `width` x `height` as a standalone SVG picture with its legend, if it has one, on the right. */
export function exportSvg(spec: ChartSpec, width: number, height: number, opts: ExportOptions): ChartPicture {
  const measure = opts.measure ?? estimateWidth;
  const drawing = drawChart(spec, width, height, { style: opts.style, measure, ...(opts.hidden === undefined ? {} : { hidden: opts.hidden }), interactive: false });
  let body = drawing.svg.replace(/^<svg[^>]*>(<rect width="100%"[^>]*\/>)?/, "").replace(/<\/svg>$/, "");
  if (drawing.points !== null) {
    const p = drawing.points;
    let layer: string;
    if (opts.rasterize !== undefined) {
      layer = `<image x="${px(p.area.x)}" y="${px(p.area.y)}" width="${px(p.area.width)}" height="${px(p.area.height)}" href="${esc(opts.rasterize(p))}"/>`;
    } else if (p.count <= VECTOR_POINTS_MAX) {
      layer = p.vector();
    } else {
      throw new ChartError(`${p.count} points are too many for a vector picture: give \`rasterize\``);
    }
    body = body.replace(POINTS_MARKER, layer);
  }
  const legend = legendOf(spec, opts.style);
  if (legend === null) return { svg: svgOpen(width, height, opts.style, true) + body + "</svg>", width, height };
  const side = legendSvg(legend, opts.hidden ?? new Set<number>(), width + 8, opts.style, measure);
  const full = width + side.width + 8;
  const tall = Math.max(height, side.height);
  return { svg: svgOpen(full, tall, opts.style, true) + body + side.markup + "</svg>", width: full, height: tall };
}

/** What the page gives the charts from the `render` module: the only code that may touch a canvas. */
export interface ChartHost {
  /** Paints into the canvas element with the points painter (device pixels = CSS pixels x `ratio`). */
  paintCanvas(canvas: HTMLCanvasElement, paint: (g: PointPainter) => void): void;
  /** A picture of `width` x `height` CSS pixels painted at `ratio`, as a `data:image/png` address. */
  pointsImage(width: number, height: number, ratio: number, paint: (g: PointPainter) => void): string;
  /** The PNG of an SVG picture, `ratio` pixels per CSS pixel. */
  svgToPng(svg: string, width: number, height: number, ratio: number): Promise<Blob>;
}

/** Pixels per CSS pixel of an exported PNG. */
export const PNG_RATIO = 2;

/** The PNG of a chart with its legend. */
export async function exportPng(spec: ChartSpec, width: number, height: number, opts: Omit<ExportOptions, "rasterize">, host: ChartHost): Promise<Blob> {
  const picture = exportSvg(spec, width, height, { ...opts, rasterize: (p) => host.pointsImage(p.area.width, p.area.height, PNG_RATIO, (g) => p.paint(g, PNG_RATIO)) });
  return host.svgToPng(picture.svg, picture.width, picture.height, PNG_RATIO);
}
