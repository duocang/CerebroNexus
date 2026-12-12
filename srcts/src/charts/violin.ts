// Violins: a shape per group with the box, whiskers and mean drawn exactly.
import { fixed, formatAs } from "./format";
import { categoryLabels, estimateWidth, frame, hitRect, line, maxOf, minOf, px, safeColor, svgOpen, text, TITLE_SIZE, valueAxis } from "./svg";
import type { ChartDrawing, DrawOptions, Tip, ViolinPanel, ViolinSpec } from "./types";

const COLUMNS = 3;

function finite(values: ArrayLike<number>): number[] {
  return Array.from(values).filter(Number.isFinite);
}

function violinTip(panel: ViolinPanel, mode: ViolinSpec["mode"], i: number, color: string): Tip {
  const f = (a: ArrayLike<number>) => formatAs(a[i] as number, mode);
  const title = (panel.groups[i] as string) + (panel.title !== undefined && panel.title !== "" ? ` · ${panel.title}` : "");
  return {
    title: { text: title, color },
    rows: [
      { label: "n", value: fixed(panel.n[i] as number, 0) },
      { label: "max", value: f(panel.max) },
      { label: "upper fence", value: f(panel.upperFence) },
      { label: "q3", value: f(panel.q3) },
      { label: "mean", value: f(panel.mean) },
      { label: "median", value: f(panel.median) },
      { label: "q1", value: f(panel.q1) },
      { label: "lower fence", value: f(panel.lowerFence) },
      { label: "min", value: f(panel.min) },
    ],
    ...(panel.approximate[i] === true ? { note: "density: quantile approximation" } : {}),
  };
}

function drawPanel(panel: ViolinPanel, box: { x: number; y: number; width: number; height: number }, lo: number, hi: number, spec: ViolinSpec, opts: DrawOptions, tips: Tip[], first: boolean): string {
  const style = opts.style;
  const measure = opts.measure ?? estimateWidth;
  const percent = spec.mode === "percent";
  const title = panel.title ?? "";
  const f = frame(box, [lo, hi], panel.groups, percent, spec.mode === "integer" && hi - lo > 4, title, first, measure);
  const axis = valueAxis({ lo, hi, top: f.top, height: f.height, left: f.left, width: f.width, titleX: f.titleX, ticks: f.ticks, labels: first ? f.format : null, title: first ? (spec.yTitle ?? "") : "" }, style);
  const out = [axis.markup];
  const half = Math.min(f.band * 0.42, 90);
  const boxHalf = Math.max(2, Math.min(f.band * 0.06, 12));
  const ink = style.box;
  panel.groups.forEach((_, i) => {
    const cx = f.x(i);
    const fill = safeColor(panel.colors[i], style.fallback);
    const shape = panel.shapes[i];
    if (shape !== null && shape !== undefined && shape.density.length > 1 && Number.isFinite(shape.lo)) {
      const count = shape.density.length;
      const right: string[] = [];
      const left: string[] = [];
      for (let k = 0; k < count; k++) {
        const yy = px(axis.y(shape.lo + ((shape.hi - shape.lo) * k) / (count - 1)));
        const w = ((shape.density[k] as number) || 0) * half;
        right.push(`${px(cx + w)},${yy}`);
        left.unshift(`${px(cx - w)},${yy}`);
      }
      out.push(`<path d="M${right.join("L")}L${left.join("L")}Z" fill="${fill}" fill-opacity="0.5" stroke="${fill}" stroke-width="1.5" stroke-linejoin="round"/>`);
    } else {
      const only = panel.min[i] as number;
      if (Number.isFinite(only)) out.push(line(cx - half, axis.y(only), cx + half, axis.y(only), fill, ' stroke-width="2"'));
    }
    const q1 = axis.y(panel.q1[i] as number);
    const q3 = axis.y(panel.q3[i] as number);
    const upper = axis.y(panel.upperFence[i] as number);
    const lower = axis.y(panel.lowerFence[i] as number);
    if ([q1, q3, upper, lower].every(Number.isFinite)) {
      out.push(line(cx, q3, cx, upper, ink), line(cx, q1, cx, lower, ink));
      out.push(line(cx - boxHalf / 2, upper, cx + boxHalf / 2, upper, ink));
      out.push(line(cx - boxHalf / 2, lower, cx + boxHalf / 2, lower, ink));
      out.push(`<rect x="${px(cx - boxHalf)}" y="${px(q3)}" width="${px(boxHalf * 2)}" height="${px(Math.max(0.5, q1 - q3))}" fill="${style.surface}" fill-opacity="0.5" stroke="${ink}"/>`);
      const median = axis.y(panel.median[i] as number);
      out.push(line(cx - boxHalf, median, cx + boxHalf, median, ink, ' stroke-width="2"'));
      if (Number.isFinite(panel.mean[i])) {
        const mean = axis.y(panel.mean[i] as number);
        out.push(line(cx - boxHalf, mean, cx + boxHalf, mean, ink, ' stroke-dasharray="3,2"'));
      }
    }
    if (opts.interactive === true) {
      tips.push(violinTip(panel, spec.mode, i, fill));
      out.push(hitRect(tips.length - 1, cx - f.band / 2, f.top, f.band, f.height));
    }
  });
  out.push(categoryLabels(f.axis, f.x, f.top + f.height, style));
  if (title !== "") out.push(text(f.left + f.width / 2, box.y + box.height - 6, title, ` text-anchor="middle" font-size="${TITLE_SIZE}" fill="${style.title}"`));
  return out.join("");
}

export function drawViolin(spec: ViolinSpec, width: number, height: number, opts: DrawOptions): ChartDrawing {
  const panels = spec.panels.filter((p) => p.groups.length > 0);
  let lo = 0;
  let hi = 1;
  if (spec.mode !== "percent") {
    const mins = panels.flatMap((p) => finite(p.min));
    const maxs = panels.flatMap((p) => finite(p.max));
    lo = minOf(mins, NaN);
    hi = maxOf(maxs, NaN);
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      lo = 0;
      hi = 1;
    }
    const pad = hi > lo ? (hi - lo) * 0.05 : 1;
    lo -= pad;
    hi += pad;
  }
  const columns = Math.max(1, Math.min(COLUMNS, panels.length));
  const rows = Math.max(1, Math.ceil(panels.length / columns));
  const out = [svgOpen(width, height, opts.style, opts.interactive !== true)];
  const tips: Tip[] = [];
  const cellWidth = width / columns;
  const cellHeight = height / rows;
  panels.forEach((panel, p) => {
    const box = { x: (p % columns) * cellWidth, y: Math.floor(p / columns) * cellHeight, width: cellWidth, height: cellHeight };
    out.push(drawPanel(panel, box, lo, hi, spec, opts, tips, p % columns === 0));
  });
  out.push("</svg>");
  return { svg: out.join(""), tips, hover: null, points: null };
}
