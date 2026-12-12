// Lines of y over x per series: filled (densities) or open, on a linear or log10 x axis.
import { axisValue, formatAs, logLabel, logTicks, tickDigits, ticks } from "./format";
import { estimateWidth, FONT_SIZE, maxOf, minOf, numberAxis, px, safeColor, svgOpen, valueAxis } from "./svg";
import type { ChartDrawing, DrawOptions, LinesSpec, Tip } from "./types";

const HOVER_RADIUS = 20;

export function drawLines(spec: LinesSpec, width: number, height: number, opts: DrawOptions): ChartDrawing {
  const style = opts.style;
  const measure = opts.measure ?? estimateWidth;
  const hidden = opts.hidden ?? new Set<number>();
  const interactive = opts.interactive === true;
  const log = spec.xLog === true;
  const tx = log ? (v: number) => (v > 0 ? Math.log10(v) : NaN) : (v: number) => v;
  const namePrefix = spec.namePrefix ?? "";
  const xs: number[] = [];
  const ys: number[] = [];
  spec.x.forEach((x, i) => {
    if (hidden.has(i)) return;
    const t = Array.from(x, tx).filter(Number.isFinite);
    xs.push(minOf(t, NaN), maxOf(t, NaN));
    ys.push(maxOf(spec.y[i] ?? [], 0));
  });
  const finiteXs = xs.filter(Number.isFinite);
  const range = spec.xRange !== undefined && spec.xRange[1] > spec.xRange[0] ? spec.xRange : null;
  let xlo = range !== null ? tx(range[0]) : minOf(finiteXs, 0);
  let xhi = range !== null ? tx(range[1]) : maxOf(finiteXs, 1);
  if (!Number.isFinite(xlo)) xlo = 0;
  if (!(xhi > xlo)) xhi = xlo + 1;
  let yhi = maxOf(ys, 0) * 1.05;
  if (!(yhi > 0)) yhi = 1;
  const yt = ticks(0, yhi, Math.max(2, Math.round((height - 70) / 55)));
  const yformat = (v: number) => axisValue(v, false, tickDigits(yt.step, false));
  const left = 34 + maxOf(yt.values.map((v) => measure(yformat(v), FONT_SIZE)), 10);
  const top = 12;
  const plotWidth = Math.max(10, width - left - 16);
  const plotHeight = Math.max(10, height - top - 46);
  const yaxis = valueAxis({ lo: 0, hi: yhi, top, height: plotHeight, left, width: plotWidth, ticks: yt, labels: yformat, title: spec.yTitle ?? "" }, style);
  const xcount = Math.max(2, Math.round(plotWidth / 90));
  const xaxis = numberAxis({ lo: xlo, hi: xhi, top, height: plotHeight, left, width: plotWidth, ticks: log ? logTicks(xlo, xhi, xcount) : ticks(xlo, xhi, xcount), labels: log ? logLabel : null, title: spec.xTitle ?? "" }, style);
  const out: string[] = [svgOpen(width, height, style, !interactive), yaxis.markup, xaxis.markup];
  const base = px(yaxis.y(0));
  const fill = spec.fill !== false;
  const lineWidth = spec.lineWidth !== undefined && spec.lineWidth > 0 ? spec.lineWidth : 1;
  const fillOpacity = spec.fillOpacity ?? 0.5;
  const colorOf = (i: number) => safeColor(spec.colors[i], style.fallback);
  // Screen positions of the drawn points, kept for the closest-point hover.
  const screen: { series: number; x: number[]; y: number[]; index: number[] }[] = [];
  spec.x.forEach((x, i) => {
    if (hidden.has(i)) return;
    const y = spec.y[i] ?? [];
    const sx: number[] = [];
    const sy: number[] = [];
    const index: number[] = [];
    for (let k = 0; k < x.length; k++) {
      const xx = xaxis.x(tx(x[k] as number));
      const yy = yaxis.y(y[k] as number);
      if (!Number.isFinite(xx) || !Number.isFinite(yy)) continue;
      sx.push(xx);
      sy.push(yy);
      index.push(k);
    }
    screen.push({ series: i, x: sx, y: sy, index });
    if (sx.length < 2) return;
    const points = sx.map((xx, k) => `${px(xx)},${px(sy[k] as number)}`);
    const stroke = spec.lineColor !== undefined ? safeColor(spec.lineColor, style.fallback) : colorOf(i);
    out.push(
      fill
        ? `<path d="M${px(sx[0] as number)},${base}L${points.join("L")}L${px(sx[sx.length - 1] as number)},${base}Z" fill="${colorOf(i)}" fill-opacity="${fillOpacity}" stroke="${stroke}" stroke-width="${lineWidth}"/>`
        : `<path d="M${points.join("L")}" fill="none" stroke="${stroke}" stroke-width="${lineWidth}" stroke-linejoin="round"/>`,
    );
  });
  out.push("</svg>");

  let hover: ChartDrawing["hover"] = null;
  const xFormat = spec.xFormat ?? 2;
  const yFormat = spec.yFormat ?? 2;
  const inside = (mx: number, my: number) => mx >= left && mx <= left + plotWidth && my >= top && my <= top + plotHeight;
  if (interactive && spec.hover === "closest") {
    hover = (mx, my) => {
      if (!inside(mx, my)) return null;
      let best: { series: number; k: number } | null = null;
      let bestDistance = HOVER_RADIUS * HOVER_RADIUS;
      for (const s of screen) {
        for (let k = 0; k < s.x.length; k++) {
          const dx = (s.x[k] as number) - mx;
          const dy = (s.y[k] as number) - my;
          const d = dx * dx + dy * dy;
          if (d < bestDistance) {
            bestDistance = d;
            best = { series: s.series, k: s.index[k] as number };
          }
        }
      }
      if (best === null) return null;
      const i = best.series;
      return {
        title: { text: namePrefix + (spec.series[i] as string), color: colorOf(i) },
        rows: [
          { label: spec.hoverX ?? spec.xTitle ?? "", value: formatAs(spec.x[i]?.[best.k] as number, xFormat) },
          { label: spec.hoverY ?? spec.yTitle ?? "", value: formatAs(spec.y[i]?.[best.k] as number, yFormat) },
        ],
      } satisfies Tip;
    };
  } else if (interactive) {
    hover = (mx, my) => {
      if (!inside(mx, my)) return null;
      let at = xlo + ((mx - left) / plotWidth) * (xhi - xlo);
      if (log) at = 10 ** at;
      const rows: Tip["rows"][number][] = [];
      spec.x.forEach((x, i) => {
        if (hidden.has(i) || x.length === 0) return;
        let lo = 0;
        let hi = x.length - 1;
        while (hi - lo > 1) {
          const mid = (lo + hi) >> 1;
          if ((x[mid] as number) < at) lo = mid;
          else hi = mid;
        }
        const k = Math.abs((x[lo] as number) - at) <= Math.abs((x[hi] as number) - at) ? lo : hi;
        rows.push({ label: namePrefix + (spec.series[i] as string), value: formatAs(spec.y[i]?.[k] as number, yFormat), color: colorOf(i) });
      });
      return rows.length === 0 ? null : { title: { text: `${spec.xTitle ?? ""}: ${formatAs(at, xFormat)}` }, rows, note: spec.yTitle ?? "" };
    };
  }
  return { svg: out.join(""), tips: [], hover, points: null };
}
