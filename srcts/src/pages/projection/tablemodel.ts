// What the table of the selected cells does with its rows (CP-02, CP-04): the old
// Viewer's DataTables look and the way it behaves, on index arrays, so that a
// selection of a million cells needs no copy of its rows: filtering, sorting and
// the page in view all work on the numbers of the rows.

export type ColumnKind = "text" | "categorical" | "numeric";

/** A column of the table with its values as the table needs them for filtering, sorting and colouring. */
export interface DataColumn {
  /** What the column is chosen by (`table.columns`). */
  key: string;
  /** The header. */
  name: string;
  kind: ColumnKind;
  /** The value of row `i` of the table: text, a level number (-1 for none), or a number. */
  value(i: number): string | number;
  levels?: readonly string[];
  colors?: readonly string[];
}

export type RowFilter = { kind: "text"; text: string } | { kind: "levels"; levels: ReadonlySet<number> } | { kind: "range"; min: number | null; max: number | null };

export interface Sort {
  key: string;
  descending: boolean;
}

export const PAGE_SIZES: readonly number[] = [15, 30, 50, 100, 1000];

const P_VALUE = /pval|p_val|p-val|p\.val|padj|p_adj|p-adj|p\.adj|adjp|adj_p|adj-p|adj\.p|FDR|qval|q_val|q-val|q\.val/i;
const PERCENT = /pct|percent|%/i;
const LOG_FC = /logFC|log-FC|log_FC|log\.FC/i;

export type NumberRole = "number" | "integer" | "pvalue" | "percent" | "logfc";

/** How a numeric column is written and coloured, from the values of the rows listed. */
export interface NumberProfile {
  role: NumberRole;
  min: number;
  max: number;
  /** A percentage on a 0 to 100 scale is shown as a fraction of one. */
  scale: number;
}

/** Integer, percentage, p-value, logFC or other number, and the range its colour ramp spans (prettifyTable() of the old Viewer). */
export function numericProfile(column: DataColumn, n: number): NumberProfile {
  let min = Infinity;
  let max = -Infinity;
  let integer = true;
  let complete = true;
  for (let i = 0; i < n; i++) {
    const v = column.value(i) as number;
    if (typeof v !== "number" || !Number.isFinite(v)) {
      complete = false;
      continue;
    }
    if (v < min) min = v;
    if (v > max) max = v;
    if (integer && Math.round(v) !== v) integer = false;
  }
  let role: NumberRole = "number";
  if (complete && n > 0 && P_VALUE.test(column.name) && min >= 0 && max <= 1) role = "pvalue";
  else if (complete && n > 0 && PERCENT.test(column.name) && min >= 0 && max <= 100) role = "percent";
  else if (complete && n > 0 && integer) role = "integer";
  else if (LOG_FC.test(column.name)) role = "logfc";
  return { role, min, max, scale: role === "percent" && max > 1 ? 100 : 1 };
}

/** A number as the table writes it: formatted by its role, or as it is. */
export function numberText(v: number, profile: NumberProfile, formatting: boolean): string {
  if (!Number.isFinite(v)) return "";
  if (!formatting) return String(v);
  switch (profile.role) {
    case "integer":
      return Math.round(v).toLocaleString("en-US");
    case "pvalue":
      return v.toPrecision(3);
    case "logfc":
      return v.toFixed(3);
    case "percent":
      return `${((100 * v) / profile.scale).toFixed(2)}%`;
    default:
      return v.toPrecision(3);
  }
}

/** The steps of the colour ramp of the numbers (DT's styleInterval over 101 cuts). */
const RAMP_STEPS = 101;

/** The inline style of a number's cell with the colours on: a bar for shares and p-values, a ramp towards the accent for the rest. */
export function numberStyle(v: number, profile: NumberProfile): Record<string, string> | undefined {
  if (!Number.isFinite(v)) return undefined;
  if (profile.role === "pvalue" || profile.role === "percent") {
    const share = Math.max(0, Math.min(1, v / profile.scale));
    const edge = (100 * (1 - share)).toFixed(1);
    return { background: `linear-gradient(90deg, transparent ${edge}%, var(--cnx-color-link) ${edge}%) center / 98% 88% no-repeat` };
  }
  if (!(profile.max > profile.min)) return undefined;
  const t = (v - profile.min) / (profile.max - profile.min);
  const step = t <= 0 ? 0 : Math.min(RAMP_STEPS, Math.ceil(t * 100 - 1e-9));
  const share = Math.round((step / RAMP_STEPS) * 100);
  return { backgroundColor: `color-mix(in srgb, var(--cnx-color-accent) ${share}%, var(--cnx-color-surface))` };
}

/** Whether black or white writes better on a colour (`#rrggbb`); the choice of a cell whose level has a colour. */
export function inkOn(color: string): "dark" | "light" {
  const m = /^#?([0-9a-f]{6})/i.exec(color);
  if (m === null) return "dark";
  const n = parseInt(m[1] as string, 16);
  const luminance = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return luminance < 0.5 ? "light" : "dark";
}

/** The style of a categorical cell that has the colour of its level. */
export function levelStyle(color: string): Record<string, string> {
  return { backgroundColor: color, fontWeight: "700", color: inkOn(color) === "light" ? "var(--cnx-color-knob)" : "var(--cnx-color-on-accent)" };
}

/** The text of a cell. */
export function cellText(column: DataColumn, i: number, profile: NumberProfile | null, formatting: boolean): string {
  const v = column.value(i);
  if (column.kind === "categorical") return typeof v === "number" && v >= 0 ? (column.levels?.[v] ?? "") : "";
  if (column.kind === "numeric") return typeof v === "number" && profile !== null ? numberText(v, profile, formatting) : "";
  return typeof v === "string" ? v : "";
}

/** What the filter box of a column says of its filter. */
export function filterLabel(column: DataColumn, filter: RowFilter | undefined): string {
  if (filter === undefined) return "";
  if (filter.kind === "text") return filter.text;
  if (filter.kind === "levels") return (column.levels ?? []).filter((_, l) => filter.levels.has(l)).join(", ");
  return `${filter.min ?? ""} ... ${filter.max ?? ""}`;
}

function passes(column: DataColumn, filter: RowFilter, i: number): boolean {
  const v = column.value(i);
  if (filter.kind === "levels") return typeof v === "number" && filter.levels.has(v);
  if (filter.kind === "range") return typeof v === "number" && Number.isFinite(v) && !(filter.min !== null && v < filter.min) && !(filter.max !== null && v > filter.max);
  return typeof v === "string" && v.toLowerCase().includes(filter.text);
}

/** The rows that pass every filter, in the chosen order (a stable sort; a missing value comes last). */
export function listRows(columns: readonly DataColumn[], n: number, filters: ReadonlyMap<string, RowFilter>, sort: Sort | null): Int32Array {
  const active = columns.filter((c) => filters.has(c.key)).map((c) => ({ column: c, filter: filters.get(c.key) as RowFilter }));
  let keep = new Int32Array(n);
  let k = 0;
  for (let i = 0; i < n; i++) {
    let pass = true;
    for (let f = 0; f < active.length && pass; f++) pass = passes((active[f] as (typeof active)[number]).column, (active[f] as (typeof active)[number]).filter, i);
    if (pass) keep[k++] = i;
  }
  keep = keep.slice(0, k);
  const by = sort === null ? undefined : columns.find((c) => c.key === sort.key);
  if (sort === null || by === undefined) return keep;
  const sign = sort.descending ? -1 : 1;
  const perm = Array.from({ length: k }, (_, i) => i);
  if (by.kind === "text") {
    const keys = Array.from(keep, (r) => String(by.value(r) ?? ""));
    perm.sort((a, b) => ((keys[a] as string) < (keys[b] as string) ? -sign : (keys[a] as string) > (keys[b] as string) ? sign : a - b));
  } else {
    const values = new Float64Array(k);
    for (let i = 0; i < k; i++) {
      const v = by.value(keep[i] as number);
      values[i] = typeof v !== "number" || !Number.isFinite(v) || (by.kind === "categorical" && v < 0) ? Number.NaN : v;
    }
    perm.sort((a, b) => {
      const x = values[a] as number;
      const y = values[b] as number;
      if (Number.isNaN(x)) return Number.isNaN(y) ? a - b : 1;
      if (Number.isNaN(y)) return -1;
      return x === y ? a - b : x < y ? -sign : sign;
    });
  }
  const out = new Int32Array(k);
  for (let i = 0; i < k; i++) out[i] = keep[perm[i] as number] as number;
  return out;
}

/** The page buttons of DataTables' "simple_numbers": first, last and the pages around the current one; -1 stands for a gap. */
export function pageButtons(page: number, pages: number): number[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, p) => p);
  if (page < 4) return [0, 1, 2, 3, 4, -1, pages - 1];
  if (page > pages - 5) return [0, -1, pages - 5, pages - 4, pages - 3, pages - 2, pages - 1];
  return [0, -1, page - 1, page, page + 1, -1, pages - 1];
}
