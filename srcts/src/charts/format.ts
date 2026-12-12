// Numbers on axes and in tips.
import type { ValueFormat } from "./types";

/** Digits after the point, thousands separated by commas (`,.0f`). */
export function fixed(value: number, digits: number): string {
  if (!Number.isFinite(value)) return String(value);
  const text = Math.abs(value).toFixed(digits);
  const parts = text.split(".");
  parts[0] = (parts[0] as string).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return (value < 0 && Number(text) !== 0 ? "-" : "") + parts.join(".");
}

/** Three significant digits, thousands separated from 1,000 on. */
export function significant(value: number): string {
  if (!Number.isFinite(value)) return String(value);
  if (Math.abs(value) >= 1000) return fixed(value, 0);
  return String(Number(Number(value).toPrecision(3)));
}

/** A value for a tip: `percent` (0 to 1) with one decimal, `integer`, `number`, or a fixed count of decimals. */
export function formatAs(value: number, format: ValueFormat): string {
  if (typeof format === "number") return fixed(value, format);
  if (format === "percent") return `${fixed(value * 100, 1)}%`;
  if (format === "integer") return fixed(value, 0);
  return significant(value);
}

/** A value on an axis with a fixed count of decimals; a share is written as a percentage. */
export function axisValue(value: number, percent: boolean, digits: number): string {
  return percent ? `${fixed(value * 100, digits)}%` : fixed(value, digits);
}

/** Decimals that tell apart ticks `step` apart. */
export function tickDigits(step: number, percent: boolean): number {
  const scaled = percent ? step * 100 : step;
  return scaled >= 1 ? 0 : Math.min(6, Math.ceil(-Math.log10(scaled) - 1e-9));
}

function niceStep(span: number, count: number): number {
  const raw = span / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit >= 7.5 ? 10 : unit >= 3.5 ? 5 : unit >= 1.5 ? 2 : 1) * power;
}

export interface Ticks {
  values: number[];
  step: number;
}

/** About `count` round ticks from `lo` to `hi`, at least `minStep` apart. */
export function ticks(lo: number, hi: number, count: number, minStep = 0): Ticks {
  if (!(hi > lo)) hi = lo + 1;
  const step = Math.max(niceStep(hi - lo, count), minStep);
  const values: number[] = [];
  const start = Math.ceil(lo / step - 1e-9) * step;
  for (let v = start; v <= hi + step * 1e-9 && values.length < 50; v += step) values.push(Number(v.toPrecision(12)));
  return { values, step };
}

/**
 * Ticks of a log10 axis, in log10 units from `lo` to `hi`: 1 to 9, 1-2-5 or 1
 * per decade, whichever has at most `count`, else every k-th power of ten.
 */
export function logTicks(lo: number, hi: number, count: number): Ticks {
  const first = Math.floor(lo + 1e-9);
  const last = Math.ceil(hi - 1e-9);
  for (const set of [[1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 5], [1]]) {
    const values: number[] = [];
    for (let d = first; d <= last; d++) {
      for (const m of set) {
        const v = d + Math.log10(m);
        if (v >= lo - 1e-9 && v <= hi + 1e-9) values.push(v);
      }
    }
    if (values.length <= count) return { values, step: 1 };
  }
  const every = Math.ceil((last - first) / Math.max(1, count));
  const values: number[] = [];
  // `+ 0` turns the -0 that Math.ceil gives just below zero into 0.
  for (let d = Math.ceil(lo / every - 1e-9) * every + 0; d <= hi + 1e-9; d += every) values.push(d);
  return { values, step: every };
}

/** The label of a tick at 10^v. */
export function logLabel(v: number): string {
  return significant(Number((10 ** v).toPrecision(12)));
}
