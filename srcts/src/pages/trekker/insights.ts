// The numbers and words of the Data and QC tab (TRK-014) and the Moran's I tab (TRK-015), made from what the data set
// holds in `trekker/info.json`. Each block is made on its own and is left out when a number it needs is not there, so
// a partial record loses only that block. The vendor's reference lines are constants of the Viewer; what the data set
// says about itself is never written here.
import type { Info } from "./data";

export interface StatCard {
  label: string;
  value: string;
  note: string;
  /** `ok` or `warn` against the vendor's reference line; empty where there is none. */
  state: "ok" | "warn" | "";
}

export interface PositionRow {
  label: string;
  n: number;
  percent: string;
  handling: string;
}

type Qc = Record<string, unknown>;

const num = (qc: Qc, key: string): number | null => {
  const v = qc[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
};

/** Numbers the block needs, all or none. */
function need(qc: Qc, keys: readonly string[]): Record<string, number> | null {
  const out: Record<string, number> = {};
  for (const k of keys) {
    const v = num(qc, k);
    if (v === null) return null;
    out[k] = v;
  }
  return out;
}

export const count = (n: number): string => n.toLocaleString("en-US");
export const percent = (p: number): string => `${p.toFixed(2)}%`;

/** The six cards: the number of nuclei, then the five shares the vendor gives a reference for. */
export function statCards(qc: Qc | null | undefined): StatCard[] | null {
  if (qc === null || qc === undefined) return null;
  const q = need(qc, ["total_nuclei", "in_lib", "pct_in_lib", "pct_valid_sb", "positioned", "pct_positioned", "conf", "pct_conf", "pct_2plus"]);
  if (q === null) return null;
  const ok = (good: boolean): "ok" | "warn" => (good ? "ok" : "warn");
  return [
    { label: "Total nuclei", value: count(q.total_nuclei as number), note: "single-nuclei library", state: "" },
    { label: "In Trekker library", value: percent(q.pct_in_lib as number), note: `${count(q.in_lib as number)} nuclei, reference >95%`, state: ok((q.pct_in_lib as number) > 95) },
    { label: "Valid spatial barcodes", value: percent(q.pct_valid_sb as number), note: "reference >95%", state: ok((q.pct_valid_sb as number) > 95) },
    { label: "At least 1 location", value: percent(q.pct_positioned as number), note: `${count(q.positioned as number)} nuclei, reference >60%`, state: ok((q.pct_positioned as number) > 60) },
    { label: "Confidently positioned", value: percent(q.pct_conf as number), note: `${count(q.conf as number)} nuclei, reference >40%`, state: ok((q.pct_conf as number) > 40) },
    { label: "2+ locations", value: percent(q.pct_2plus as number), note: `reference <20%${(q.pct_2plus as number) < 20 ? "" : ", above it"}`, state: ok((q.pct_2plus as number) < 20) },
  ];
}

/** The table of how many nuclei have 0, 1, 2, 3 or 4 and more locations, and what became of them. */
export function positionRows(qc: Qc | null | undefined): PositionRow[] | null {
  if (qc === null || qc === undefined) return null;
  const q = need(qc, ["total_nuclei", "n_0", "n_1", "n_2", "n_3", "n_4p"]);
  if (q === null || (q.total_nuclei as number) <= 0) return null;
  const total = q.total_nuclei as number;
  const row = (label: string, n: number, handling: string): PositionRow => ({ label, n, percent: percent((n / total) * 100), handling });
  return [
    row("0", q.n_0 as number, "Excluded; the coordinate is the 0,0 placeholder"),
    row("1", q.n_1 as number, "Imported, salvaged ones included"),
    row("2", q.n_2 as number, "Excluded"),
    row("3", q.n_3 as number, "Excluded"),
    row("4 or more", q.n_4p as number, "Excluded"),
  ];
}

/** That "confidently positioned" is not the same as exactly one location, and how many of the imported nuclei were salvaged. */
export function salvageNote(qc: Qc | null | undefined): string | null {
  if (qc === null || qc === undefined) return null;
  const q = need(qc, ["n_1", "o_1", "salv_2", "salv_3"]);
  if (q === null || (q.n_1 as number) <= 0) return null;
  const salvaged = (q.salv_2 as number) + (q.salv_3 as number);
  return `Confidently positioned is not the same as exactly one location. The ${count(q.n_1 as number)} imported nuclei are ${count(q.o_1 as number)} with one location in the data, ${count(q.salv_2 as number)} the vendor salvaged from 2 locations and ${count(q.salv_3 as number)} from 3: ${count(salvaged)} (${percent((salvaged / (q.n_1 as number)) * 100)}) were placed by the vendor's salvage of several locations.`;
}

/** Where the share of nuclei with several locations is against the vendor's reference range; it says nothing of whether the sample can be used. */
export function rangeNote(qc: Qc | null | undefined): string | null {
  if (qc === null || qc === undefined) return null;
  const p = num(qc, "pct_2plus");
  if (p === null) return null;
  return `The share of nuclei with 2 or more locations is ${percent(p)}, ${p < 20 ? "below" : "above"} the vendor's reference range (under 20%). This compares the number with the vendor's reference; it is not a judgement of whether the sample can be used.`;
}

/** The label and value of each line of where the data came from, as the data set wrote them. */
export function provenanceRows(info: Info): Array<[string, string]> | null {
  const p = info.provenance;
  if (!Array.isArray(p) || p.length === 0) return null;
  return p.map((r) => [String(r.label), r.value === null || r.value === undefined ? "" : String(r.value)]);
}

/** The Moran's I table: the rank (the row number), the gene and the value to four places. */
export function moranRows(info: Info): Array<{ rank: number; gene: string; value: string }> {
  return (info.moran ?? []).map((r, i) => ({ rank: i + 1, gene: r.gene, value: r.I.toFixed(4) }));
}
