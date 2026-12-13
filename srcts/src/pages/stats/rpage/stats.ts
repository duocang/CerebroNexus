// The probe's view of an R-hosted page: a result-table page is read as a table
// with its two selectors, any other as the controls, sentences, figures and
// tables it holds.
import { readBlock } from "./generic";
import { readRPage } from "./read";

const TABLE_PAGES = new Set(["marker_genes", "most_expressed_genes", "enriched_pathways"]);

/** The state of a page as plain data. */
export function rPageStats(page: string): Record<string, unknown> {
  return TABLE_PAGES.has(page) ? { ...readRPage(page) } : { ...readBlock(page) };
}
