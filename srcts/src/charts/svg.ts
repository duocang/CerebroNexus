// The pieces the charts share: escaping, shapes, axes and the frame of a plot.
import { axisValue, fixed, tickDigits, ticks } from "./format";
import type { Ticks } from "./format";
import type { Area, ChartStyle, Measure } from "./types";

export function esc(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
}

/** Two decimals. */
export function px(value: number): string {
  return String(Math.round(value * 100) / 100);
}

const COLOR = /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s%]+\)|[a-z]{3,20})$/i;

/** A colour that is safe in an attribute, or `fallback`. */
export function safeColor(value: unknown, fallback: string): string {
  const text = String(value ?? "").trim();
  return COLOR.test(text) ? text : fallback;
}

export function maxOf(values: ArrayLike<number>, fallback: number): number {
  let out = -Infinity;
  for (let i = 0; i < values.length; i++) if ((values[i] as number) > out) out = values[i] as number;
  return out === -Infinity ? fallback : out;
}

export function minOf(values: ArrayLike<number>, fallback: number): number {
  let out = Infinity;
  for (let i = 0; i < values.length; i++) if ((values[i] as number) < out) out = values[i] as number;
  return out === Infinity ? fallback : out;
}

export function clip(label: string, max: number): string {
  return label.length > max ? `${label.slice(0, max - 1)}…` : label;
}

/** The width of a text when nothing measures it. */
export const estimateWidth: Measure = (text, size) => text.length * size * 0.56;

export const FONT_SIZE = 12;
export const TITLE_SIZE = 13;

export function svgOpen(width: number, height: number, style: ChartStyle, background: boolean): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" class="cnx-chart-svg" width="${px(width)}" height="${px(height)}" viewBox="0 0 ${px(width)} ${px(height)}" ` +
    `font-family="${esc(style.font)}" font-size="${FONT_SIZE}">` +
    (background ? `<rect width="100%" height="100%" fill="${style.surface}"/>` : "")
  );
}

export function line(x1: number, y1: number, x2: number, y2: number, stroke: string, extra = ""): string {
  return `<line x1="${px(x1)}" y1="${px(y1)}" x2="${px(x2)}" y2="${px(y2)}" stroke="${stroke}"${extra}/>`;
}

export function text(x: number, y: number, content: string, attributes = ""): string {
  return `<text x="${px(x)}" y="${px(y)}"${attributes}>${esc(content)}</text>`;
}

/** A transparent shape that the pointer finds; `index` is the tip it shows. */
export function hitRect(index: number, x: number, y: number, width: number, height: number): string {
  return `<rect class="cnx-chart-hit" data-tip="${index}" x="${px(x)}" y="${px(y)}" width="${px(width)}" height="${px(height)}" fill="transparent"/>`;
}

export interface ValueAxisSpec {
  lo: number;
  hi: number;
  top: number;
  height: number;
  left: number;
  width: number;
  ticks: Ticks;
  labels: ((v: number) => string) | null;
  title: string;
  titleX?: number;
}

/** The vertical value axis with its grid lines; returns the scale and the markup. */
export function valueAxis(spec: ValueAxisSpec, style: ChartStyle): { y: (v: number) => number; markup: string } {
  const span = spec.hi - spec.lo;
  const y = (v: number) => spec.top + ((spec.hi - v) / span) * spec.height;
  const out: string[] = [];
  for (const v of spec.ticks.values) {
    const yy = y(v);
    out.push(line(spec.left, yy, spec.left + spec.width, yy, style.grid, ' stroke-width="1"'));
    if (spec.labels !== null) out.push(text(spec.left - 6, yy + 4, spec.labels(v), ` text-anchor="end" fill="${style.tick}"`));
  }
  out.push(line(spec.left, spec.top, spec.left, spec.top + spec.height, style.axis));
  out.push(line(spec.left, spec.top + spec.height, spec.left + spec.width, spec.top + spec.height, style.axis));
  if (spec.title !== "") {
    const cx = spec.titleX ?? 14;
    const cy = spec.top + spec.height / 2;
    out.push(text(cx, cy, spec.title, ` text-anchor="middle" font-size="${TITLE_SIZE}" fill="${style.title}" transform="rotate(-90 ${px(cx)} ${px(cy)})"`));
  }
  return { y, markup: out.join("") };
}

export interface NumberAxisSpec {
  lo: number;
  hi: number;
  top: number;
  height: number;
  left: number;
  width: number;
  ticks: Ticks;
  labels: ((v: number) => string) | null;
  title: string;
}

/** The horizontal numeric axis under a plot area; returns the scale and the markup. */
export function numberAxis(spec: NumberAxisSpec, style: ChartStyle): { x: (v: number) => number; markup: string } {
  const span = spec.hi - spec.lo;
  const x = (v: number) => spec.left + ((v - spec.lo) / span) * spec.width;
  const digits = tickDigits(spec.ticks.step, false);
  const label = spec.labels ?? ((v: number) => fixed(v, digits));
  const out: string[] = [];
  const base = spec.top + spec.height;
  for (const v of spec.ticks.values) {
    const xx = x(v);
    out.push(line(xx, spec.top, xx, base, style.grid, ' stroke-width="1"'));
    out.push(text(xx, base + 16, label(v), ` text-anchor="middle" fill="${style.tick}"`));
  }
  if (spec.title !== "") out.push(text(spec.left + spec.width / 2, base + 34, spec.title, ` text-anchor="middle" font-size="${TITLE_SIZE}" fill="${style.title}"`));
  return { x, markup: out.join("") };
}

export interface CategoryLayout {
  shown: string[];
  rotate: boolean;
  height: number;
}

/** Category labels, rotated when they do not fit their band. */
export function categoryLayout(labels: readonly string[], band: number, measure: Measure): CategoryLayout {
  const shown = labels.map((l) => clip(l, 24));
  const widest = maxOf(shown.map((l) => measure(l, FONT_SIZE)), 0);
  const rotate = widest + 6 > band;
  return { shown, rotate, height: rotate ? widest * 0.71 + 18 : 24 };
}

export function categoryLabels(layout: CategoryLayout, x: (j: number) => number, baseline: number, style: ChartStyle): string {
  return layout.shown
    .map((label, j) => {
      if (!layout.rotate) return text(x(j), baseline + 16, label, ` text-anchor="middle" fill="${style.tick}"`);
      const cx = x(j) + 4;
      const cy = baseline + 10;
      return text(cx, cy, label, ` text-anchor="end" fill="${style.tick}" transform="rotate(-45 ${px(cx)} ${px(cy)})"`);
    })
    .join("");
}

export interface Frame {
  left: number;
  top: number;
  width: number;
  height: number;
  band: number;
  axis: CategoryLayout;
  ticks: Ticks;
  format: (v: number) => string;
  titleX: number;
  x: (j: number) => number;
}

/**
 * The plot frame shared by bars and violins inside `box`: margins from the
 * size of the ticks and the labels, and room for an x title below.
 */
export function frame(box: Area, domain: readonly [number, number], labels: readonly string[], percent: boolean, integer: boolean, xTitle: string, axisLabels: boolean, measure: Measure): Frame {
  const estimate = ticks(domain[0], domain[1], Math.max(2, Math.round((box.height - 60) / 55)), integer ? 1 : 0);
  const digits = tickDigits(estimate.step, percent);
  const format = (v: number) => axisValue(v, percent, digits);
  const left = box.x + 34 + (axisLabels ? maxOf(estimate.values.map((v) => measure(format(v), FONT_SIZE)), 10) : -8);
  const plotWidth = Math.max(10, box.x + box.width - left - 12);
  const band = plotWidth / Math.max(1, labels.length);
  const axis = categoryLayout(labels, band, measure);
  const bottom = Math.min(box.height * 0.45, axis.height) + (xTitle !== "" ? 20 : 0);
  const top = box.y + 12;
  return {
    left,
    top,
    width: plotWidth,
    height: Math.max(10, box.y + box.height - top - bottom),
    band,
    axis,
    ticks: estimate,
    format,
    titleX: box.x + 14,
    x: (j) => left + band * (j + 0.5),
  };
}
