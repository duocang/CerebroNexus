// Stacked bars: one bar per category, one segment per series.
import { fixed, formatAs } from "./format";
import { estimateWidth, frame, hitRect, maxOf, px, safeColor, svgOpen, text, TITLE_SIZE, valueAxis, categoryLabels } from "./svg";
import type { BarSpec, ChartDrawing, DrawOptions, Tip } from "./types";

export function drawBar(spec: BarSpec, width: number, height: number, opts: DrawOptions): ChartDrawing {
  const style = opts.style;
  const measure = opts.measure ?? estimateWidth;
  const hidden = opts.hidden ?? new Set<number>();
  const interactive = opts.interactive === true;
  const percent = spec.percent === true;
  const format = spec.format ?? "integer";
  const { categories, series } = spec;
  const one = spec.categoryColors !== undefined;
  const value = (i: number, j: number): number => {
    const v = spec.values[i]?.[j] ?? 0;
    return Number.isFinite(v) ? v : 0;
  };
  const totals = categories.map((_, j) => {
    let sum = 0;
    for (let i = 0; i < series.length; i++) if (!hidden.has(i)) sum += value(i, j);
    return sum;
  });
  let hi = percent ? 1 : maxOf(totals, 0) * 1.05;
  if (!(hi > 0)) hi = 1;
  const f = frame({ x: 0, y: 0, width, height }, [0, hi], categories, percent, !percent && format === "integer", spec.xTitle ?? "", true, measure);
  const axis = valueAxis({ lo: 0, hi, top: f.top, height: f.height, left: f.left, width: f.width, ticks: f.ticks, labels: f.format, title: spec.yTitle ?? "" }, style);
  const out: string[] = [svgOpen(width, height, style, !interactive), axis.markup];
  const tips: Tip[] = [];
  const barWidth = Math.max(1, f.band * 0.8);
  const outline = spec.outline === undefined ? "" : ` stroke="${safeColor(spec.outline.color, style.fallback)}" stroke-width="${px(spec.outline.width)}"`;
  categories.forEach((category, j) => {
    let cumulative = 0;
    const x0 = f.x(j) - barWidth / 2;
    const rows: Tip["rows"][number][] = [];
    for (let i = 0; i < series.length; i++) {
      const v = value(i, j);
      if (hidden.has(i) || !(v > 0)) continue;
      const fill = safeColor(one ? spec.categoryColors?.[j] : spec.colors[i], style.fallback);
      const y1 = axis.y(cumulative);
      const y0 = axis.y(cumulative + v);
      out.push(`<rect x="${px(x0)}" y="${px(y0)}" width="${px(barWidth)}" height="${px(Math.max(0, y1 - y0))}" fill="${fill}"${outline}/>`);
      cumulative += v;
      const count = spec.counts?.[i]?.[j];
      rows.push({
        label: one ? category : (series[i] as string),
        value: formatAs(v, percent ? "percent" : format) + (count === undefined ? "" : ` (${fixed(count || 0, 0)})`),
        color: fill,
      });
    }
    if (interactive) {
      tips.push(one ? { rows: rows.length > 0 ? [rows[0] as Tip["rows"][number]] : [{ label: category, value: "0" }] } : { title: { text: category }, rows: rows.reverse() });
      out.push(hitRect(tips.length - 1, f.x(j) - f.band / 2, f.top, f.band, f.height));
    }
  });
  out.push(categoryLabels(f.axis, f.x, f.top + f.height, style));
  if (spec.xTitle !== undefined && spec.xTitle !== "") {
    out.push(text(f.left + f.width / 2, height - 6, spec.xTitle, ` text-anchor="middle" font-size="${TITLE_SIZE}" fill="${style.title}"`));
  }
  out.push("</svg>");
  return { svg: out.join(""), tips, hover: null, points: null };
}
