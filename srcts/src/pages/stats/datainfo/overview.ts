// What the Data info page shows of a data set (DIN-001 to DIN-007): worked out
// from the manifest and the level names alone, no cell and no expression value.
import type { Manifest } from "@cnx/protocol";

/** A categorical column of the manifest. */
export type CategoricalMeta = Extract<Manifest["meta"][number], { kind: "categorical" }>;

/** The categorical column called `name`, if there is one. */
export function categoricalOf(m: Manifest, name: string): CategoricalMeta | undefined {
  const c = m.meta.find((x) => x.name === name);
  return c !== undefined && c.kind === "categorical" ? c : undefined;
}

/** One bar of a composition: a level, its cells, its share of the annotated cells. */
export interface Share {
  label: string;
  count: number;
  /** 0 to 100. */
  percent: number;
  /** The index of the level in its column, for the colour. */
  level: number;
}

/** A column counted: levels with cells, largest first, and the cells left out for having no annotation. */
export interface Composition {
  column: string;
  total: number;
  missing: number;
  shares: Share[];
}

const blank = (s: string): boolean => s.trim() === "";

/**
 * Counts the cells of each level of a categorical column. A level that is the
 * column's missing-value level, has a blank name or no cell is not a bar;
 * its cells are `missing`. Bars are largest first, equal ones by name.
 * `null` when no level is left.
 */
export function composeColumn(column: CategoricalMeta, levels: readonly string[], nCells: number): Composition | null {
  const counts = column.counts ?? [];
  const usable: Share[] = [];
  let total = 0;
  levels.forEach((label, level) => {
    const count = counts[level] ?? 0;
    if (level === column.na_level || blank(label) || count <= 0) return;
    usable.push({ label, count, percent: 0, level });
    total += count;
  });
  if (usable.length === 0) return null;
  usable.sort((a, b) => (a.label < b.label ? -1 : a.label > b.label ? 1 : 0));
  usable.sort((a, b) => b.count - a.count);
  for (const s of usable) s.percent = (100 * s.count) / total;
  return { column: column.name, total, missing: nCells - total, shares: usable };
}

/** The sample column: the one the data set names, else a column called `sample`; `null` when there is none. */
export function sampleColumn(m: Manifest): string | null {
  const named = m.sample_column;
  const has = (n: string | null | undefined): n is string => typeof n === "string" && m.meta.some((c) => c.name === n && c.kind === "categorical");
  if (has(named)) return named;
  return has("sample") ? "sample" : null;
}

/** The columns the cell annotations are shown by: the grouping columns that are not the sample column. */
export function annotationColumns(m: Manifest): string[] {
  const sample = sampleColumn(m);
  return m.groups.columns.filter((c) => c !== sample && m.meta.some((x) => x.name === c && x.kind === "categorical"));
}

/** `hg` and `mm` are named; any other text is shown as it is. */
export function organismLabel(organism: string | null): string | null {
  if (organism === null || blank(organism)) return null;
  const t = organism.trim();
  return t === "hg" ? "Human" : t === "mm" ? "Mouse" : t;
}

/** A card of numbers is shown when the number is a count (not missing, not infinite, not negative). */
export const isCount = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

export interface Card {
  label: string;
  value: number;
}

export interface Described {
  name: string;
  description: string | null;
  organism: string | null;
  date: string | null;
  source: string | null;
}

/** The text of the header: what the data set says of itself, blank texts as none. */
export function describe(m: Manifest): Described {
  const text = (v: string | null): string | null => (v === null || blank(v) ? null : v.trim());
  return {
    name: m.dataset.name,
    description: text(m.dataset.description),
    organism: organismLabel(m.dataset.organism),
    date: text(m.dataset.date_of_analysis),
    source: text(m.dataset.source),
  };
}

/** The cards: cells, genes (of the first feature space), samples and spatial views; one whose number is no count is left out. */
export function cardsOf(m: Manifest, sample: Composition | null): Card[] {
  const all: Array<[string, number | null | undefined]> = [
    ["Cells", m.n_cells],
    ["Genes", m.expression[0]?.n_genes],
    ["Samples", sample === null ? null : sample.shares.length],
    ["Spatial views", m.spatial === null || m.spatial.sections.length === 0 ? null : m.spatial.sections.length],
  ];
  return all.filter((x): x is [string, number] => isCount(x[1])).map(([label, value]) => ({ label, value }));
}

export interface Link {
  page: string;
  title: string;
  detail: string;
}

const DETAIL: Readonly<Record<string, string>> = {
  gene_expression: "Explore expression across cells",
  groups: "Compare cell populations",
  linked_views: "See several views of the same cells together",
  spatial: "Explore tissue and spatial coordinates",
  trekker: "Explore Trekker spatial data",
  trajectory: "Explore cell trajectories",
  immune_repertoire: "Explore receptor repertoires",
  hla_tcr_motifs: "Explore HLA types and TCR motifs",
  marker_genes: "Inspect exported marker results",
  most_expressed_genes: "Inspect the most expressed genes of each group",
  enriched_pathways: "Explore exported enrichment results",
  extra_material: "Browse supporting material",
};

/** Pages that are not data pages and so are not offered. */
const NOT_OFFERED = new Set(["data_info", "load_data", "gene_id_conversion", "color_management", "about"]);

/**
 * The pages to offer: the visible data pages, each with a line. Groups is offered
 * only when there is something to compare (a sample column or an annotation).
 */
export function exploreLinks(m: Manifest, visible: readonly { id: string; label: string }[]): Link[] {
  const comparable = sampleColumn(m) !== null || annotationColumns(m).length > 0;
  const out: Link[] = [];
  for (const p of visible) {
    if (NOT_OFFERED.has(p.id)) continue;
    if (p.id === "groups" && !comparable) continue;
    const detail = p.id === "projection" ? m.projections.map((x) => x.name).join(" · ") : (DETAIL[p.id] ?? "");
    out.push({ page: p.id, title: p.label, detail });
  }
  return out;
}

/** A count with thousands separators. */
export const thousands = (n: number): string => n.toLocaleString("en-US");
