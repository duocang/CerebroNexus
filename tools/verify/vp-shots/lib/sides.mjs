// What differs between the two Viewers when a page is opened: the address, how a page is chosen, and how to tell that
// the data set is loaded. Everything else (states, pictures) is the same code.
import { NotOffered } from "./notoffered.mjs";

/** The tab names of the old Viewer (inst/viewer/ui_page.R), by the page ids of the new one (srcts/src/pages/shell/pages.ts). */
export const OLD_TABS = {
  data_info: "loadData",
  projection: "overview",
  linked_views: "coordinated_views",
  groups: "groups",
  marker_genes: "markerGenes",
  most_expressed_genes: "mostExpressedGenes",
  enriched_pathways: "enrichedPathways",
  extra_material: "extra_material",
  immune_repertoire: "immune_repertoire",
  trajectory: "trajectory",
  spatial: "spatial",
  trekker: "trekker",
  hla_tcr_motifs: "hla_tcr_motifs",
  gene_expression: "geneExpression",
  gene_id_conversion: "geneIdConversion",
  color_management: "color_management",
  about: "about",
};

/** Opens the old Viewer on its data set and goes to the page (the old Viewer opens on Data info). */
export async function openOld(c, url) {
  const { page, pageId } = c;
  await page.goto(url, { waitUntil: "load" });
  // the sidebar is there, and so is the overview of the loaded data set
  await page.waitForSelector("ul.sidebar-menu a[data-value]", { timeout: 120_000 });
  await page.waitForSelector("#shiny-tab-loadData .dataset-overview", { timeout: 180_000 });
  await c.settle();
  if (pageId === "data_info") return;
  const tab = OLD_TABS[pageId];
  if (tab === undefined) throw new Error(`no such page: ${pageId}`);
  const offered = await page.evaluate((t) => {
    const a = document.querySelector(`ul.sidebar-menu a[data-value="${t}"]`);
    return a !== null && a.getClientRects().length > 0 && getComputedStyle(a.closest("li")).display !== "none";
  }, tab);
  if (!offered) throw new NotOffered(`the old Viewer does not offer ${pageId} for this data set`);
  await page.evaluate((t) => document.querySelector(`ul.sidebar-menu a[data-value="${t}"]`).click(), tab);
  await page.waitForSelector(`#shiny-tab-${tab}.active`, { timeout: 30_000 });
}

/** Opens the new Viewer on the page (`?page=`) of the data set `main`. */
export async function openNew(c, url) {
  const { page, pageId } = c;
  await page.goto(`${url}?page=${pageId}&dataset=main`, { waitUntil: "load" });
  await page.waitForFunction(() => window.__cnxProbe !== undefined && document.querySelector("#cnx-main") !== null, null, { timeout: 120_000 });
  const got = await page.evaluate(() => window.__cnxProbe.page());
  if (got !== pageId) throw new NotOffered(`the new Viewer shows ${got} instead of ${pageId} (the data set does not offer it)`);
}
