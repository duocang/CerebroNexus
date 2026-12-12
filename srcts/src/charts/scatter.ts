// Scatter points: the axes are SVG, the points are painted on a canvas under it
// (or written as shapes into a vector picture).
import { axisValue, fixed, significant, tickDigits, ticks } from "./format";
import { estimateWidth, FONT_SIZE, maxOf, numberAxis, px, safeColor, svgOpen, valueAxis } from "./svg";
import type { ChartDrawing, DrawOptions, PointPainter, PointsLayer, ScatterSpec, Tip } from "./types";

/** Where the points go in the picture of the chart; `exportSvg` puts them there. */
export const POINTS_MARKER = "<!--cnx-points-->";

const CELL = 8;
const HOVER_RADIUS = 8;
const OUTLINE_LIMIT = 20000;

interface Order {
  /** The points by group: ungrouped first, then level 0, 1, ... */
  sorted: Int32Array;
  /** Start of each bucket in `sorted`; bucket 0 holds the ungrouped. */
  offsets: Int32Array;
}

const orders = new WeakMap<ScatterSpec, Order>();

function orderOf(spec: ScatterSpec): Order {
  const known = orders.get(spec);
  if (known !== undefined) return known;
  const n = spec.x.length;
  const levels = spec.levels.length;
  const bucket = (p: number) => {
    const g = spec.group[p] as number;
    return g >= 0 && g < levels ? g + 1 : 0;
  };
  const offsets = new Int32Array(levels + 2);
  for (let p = 0; p < n; p++) {
    const b = bucket(p) + 1;
    offsets[b] = (offsets[b] as number) + 1;
  }
  for (let g = 0; g <= levels; g++) offsets[g + 1] = (offsets[g + 1] as number) + (offsets[g] as number);
  const cursor = offsets.slice(0, levels + 1);
  const sorted = new Int32Array(n);
  for (let p = 0; p < n; p++) {
    const b = bucket(p);
    sorted[cursor[b] as number] = p;
    cursor[b] = (cursor[b] as number) + 1;
  }
  const order = { sorted, offsets };
  orders.set(spec, order);
  return order;
}

function extent(values: ArrayLike<number>): [number, number] {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < values.length; i++) {
    const v = values[i] as number;
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  return hi >= lo ? [lo, hi] : [0, 1];
}

function tipOf(spec: ScatterSpec, p: number, colorOf: (g: number) => string): Tip {
  const g = spec.group[p] as number;
  const rows: Tip["rows"][number][] = [];
  for (const l of spec.labels ?? []) rows.push({ label: l.name, value: l.values[p] ?? "" });
  for (const h of spec.hover ?? []) {
    const v = h.values[p] as number;
    rows.push({ label: h.name, value: Math.round(v) === v ? fixed(v, 0) : significant(v) });
  }
  rows.push({ label: spec.xTitle ?? "x", value: fixed(spec.x[p] as number, 2) });
  rows.push({ label: spec.yTitle ?? "y", value: significant(spec.y[p] as number) });
  const level = g >= 0 ? (spec.levels[g] ?? "") : "";
  const title = g >= 0 ? { text: spec.groupTitle !== undefined && spec.groupTitle !== "" ? `${spec.groupTitle} ${level}` : level, color: colorOf(g) } : undefined;
  return { ...(title === undefined ? {} : { title }), rows };
}

export function drawScatter(spec: ScatterSpec, width: number, height: number, opts: DrawOptions): ChartDrawing {
  const style = opts.style;
  const measure = opts.measure ?? estimateWidth;
  const hidden = opts.hidden ?? new Set<number>();
  const interactive = opts.interactive === true;
  const n = Math.min(spec.x.length, spec.y.length);
  let [xlo, xhi] = extent(spec.x);
  let [ylo, yhi] = extent(spec.y);
  const xpad = (xhi - xlo || 1) * 0.04;
  const ypad = (yhi - ylo || 1) * 0.06;
  xlo -= xpad;
  xhi += xpad;
  ylo -= ypad;
  yhi += ypad;
  const yt = ticks(ylo, yhi, Math.max(2, Math.round((height - 70) / 55)));
  const yformat = (v: number) => axisValue(v, false, tickDigits(yt.step, false));
  const left = 34 + maxOf(yt.values.map((v) => measure(yformat(v), FONT_SIZE)), 10);
  const top = 12;
  const plotWidth = Math.max(10, width - left - 16);
  const plotHeight = Math.max(10, height - top - 46);
  const yaxis = valueAxis({ lo: ylo, hi: yhi, top, height: plotHeight, left, width: plotWidth, ticks: yt, labels: yformat, title: spec.yTitle ?? "" }, style);
  const xaxis = numberAxis({ lo: xlo, hi: xhi, top, height: plotHeight, left, width: plotWidth, ticks: ticks(xlo, xhi, Math.max(2, Math.round(plotWidth / 90))), labels: null, title: spec.xTitle ?? "" }, style);
  const out: string[] = [svgOpen(width, height, style, !interactive), yaxis.markup, xaxis.markup, POINTS_MARKER];
  if (spec.trend !== undefined && spec.trend.x.length > 1) {
    const points: string[] = [];
    for (let k = 0; k < spec.trend.x.length; k++) {
      const ty = spec.trend.y[k] as number;
      if (Number.isFinite(ty)) points.push(`${px(xaxis.x(spec.trend.x[k] as number))},${px(yaxis.y(ty))}`);
    }
    if (points.length > 1) out.push(`<path d="M${points.join("L")}" fill="none" stroke="${safeColor(spec.trend.color, style.fallback)}" stroke-width="${spec.trend.width ?? 2}"/>`);
  }
  out.push("</svg>");

  const colorOf = (g: number) => safeColor(spec.colors[g], style.fallback);
  const { sorted, offsets } = orderOf(spec);
  const radius = Math.max(0.5, (spec.size ?? 5) / 2);
  const opacity = spec.opacity ?? 1;
  /** The shown buckets as [colour, start, end]. */
  const buckets: [string, number, number][] = [];
  for (let b = 0; b <= spec.levels.length; b++) {
    const g = b - 1;
    if (g >= 0 && hidden.has(g)) continue;
    const from = offsets[b] as number;
    const to = offsets[b + 1] as number;
    if (to > from) buckets.push([g >= 0 ? colorOf(g) : style.fallback, from, to]);
  }
  const area = { x: left, y: top, width: plotWidth, height: plotHeight };
  const points: PointsLayer = {
    area,
    count: n,
    paint(g: PointPainter, ratio: number) {
      const r = radius * ratio;
      g.save();
      g.beginPath();
      g.rect(0, 0, plotWidth * ratio, plotHeight * ratio);
      g.clip();
      g.globalAlpha = opacity;
      g.lineWidth = ratio;
      g.strokeStyle = style.axis;
      for (const [color, from, to] of buckets) {
        g.fillStyle = color;
        g.beginPath();
        for (let k = from; k < to; k++) {
          const p = sorted[k] as number;
          const cx = (xaxis.x(spec.x[p] as number) - left) * ratio;
          const cy = (yaxis.y(spec.y[p] as number) - top) * ratio;
          if (r <= 1.5) {
            g.rect(cx - r, cy - r, r * 2, r * 2);
          } else {
            g.moveTo(cx + r, cy);
            g.arc(cx, cy, r, 0, 2 * Math.PI);
          }
        }
        g.fill();
        if (n <= OUTLINE_LIMIT && r > 1.5) g.stroke();
      }
      g.restore();
    },
    vector() {
      // A nested svg clips what falls outside the plot area.
      const parts: string[] = [`<svg x="${px(left)}" y="${px(top)}" width="${px(plotWidth)}" height="${px(plotHeight)}" viewBox="${px(left)} ${px(top)} ${px(plotWidth)} ${px(plotHeight)}" fill-opacity="${opacity}">`];
      for (const [color, from, to] of buckets) {
        parts.push(`<g fill="${color}" stroke="${n <= OUTLINE_LIMIT && radius > 1.5 ? style.axis : "none"}" stroke-width="1">`);
        for (let k = from; k < to; k++) {
          const p = sorted[k] as number;
          const cx = xaxis.x(spec.x[p] as number);
          const cy = yaxis.y(spec.y[p] as number);
          if (!Number.isFinite(cx) || !Number.isFinite(cy)) continue;
          parts.push(radius <= 1.5 ? `<rect x="${px(cx - radius)}" y="${px(cy - radius)}" width="${px(radius * 2)}" height="${px(radius * 2)}"/>` : `<circle cx="${px(cx)}" cy="${px(cy)}" r="${px(radius)}"/>`);
        }
        parts.push("</g>");
      }
      parts.push("</svg>");
      return parts.join("");
    },
  };

  let hover: ChartDrawing["hover"] = null;
  if (interactive) {
    let grid: { head: Int32Array; next: Int32Array; columns: number; rows: number } | null = null;
    const build = () => {
      const columns = Math.ceil(plotWidth / CELL) + 1;
      const rows = Math.ceil(plotHeight / CELL) + 1;
      const head = new Int32Array(columns * rows).fill(-1);
      const next = new Int32Array(n);
      for (let p = 0; p < n; p++) {
        const g = spec.group[p] as number;
        if (g >= 0 && hidden.has(g)) {
          next[p] = -1;
          continue;
        }
        const c = Math.floor((xaxis.x(spec.x[p] as number) - left) / CELL);
        const r = Math.floor((yaxis.y(spec.y[p] as number) - top) / CELL);
        if (c < 0 || r < 0 || c >= columns || r >= rows) {
          next[p] = -1;
          continue;
        }
        next[p] = head[r * columns + c] as number;
        head[r * columns + c] = p;
      }
      return { head, next, columns, rows };
    };
    hover = (mx, my) => {
      if (mx < left || mx > left + plotWidth || my < top || my > top + plotHeight) return null;
      grid ??= build();
      const c0 = Math.floor((mx - left) / CELL);
      const r0 = Math.floor((my - top) / CELL);
      let best = -1;
      let bestDistance = HOVER_RADIUS * HOVER_RADIUS;
      for (let r = r0 - 1; r <= r0 + 1; r++) {
        for (let c = c0 - 1; c <= c0 + 1; c++) {
          if (r < 0 || c < 0 || r >= grid.rows || c >= grid.columns) continue;
          for (let p = grid.head[r * grid.columns + c] as number; p >= 0; p = grid.next[p] as number) {
            const dx = xaxis.x(spec.x[p] as number) - mx;
            const dy = yaxis.y(spec.y[p] as number) - my;
            const d = dx * dx + dy * dy;
            if (d < bestDistance) {
              bestDistance = d;
              best = p;
            }
          }
        }
      }
      return best < 0 ? null : tipOf(spec, best, colorOf);
    };
  }
  return { svg: out.join(""), tips: [], hover, points };
}
