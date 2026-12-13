// Which pages the sidebar lists (spec 4.10: only the manifest's `pages` decides)
// and where the address bar points (SHL-201 to SHL-206). Pure functions.
import type { DatasetEntry } from "@cnx/protocol";

export interface PageInfo {
  /** The identifier in the address (`?page=`) and in `cnx_view`. */
  id: string;
  label: string;
  /** The name in the manifest's `pages`; absent for the pages every data set has. */
  manifest?: string;
}

/** Sidebar order, the old Viewer's (ui_page.R). A page with `manifest` is listed only when the data set's `pages` has that name. */
export const PAGES: readonly PageInfo[] = [
  { id: "data_info", label: "Data info" },
  { id: "projection", label: "Projection", manifest: "projection" },
  { id: "linked_views", label: "Linked views", manifest: "linked_views" },
  { id: "groups", label: "Groups" },
  { id: "marker_genes", label: "Marker genes", manifest: "markers" },
  { id: "most_expressed_genes", label: "Most expressed genes", manifest: "most_expressed" },
  { id: "enriched_pathways", label: "Enriched pathways", manifest: "pathways" },
  { id: "extra_material", label: "Extra material", manifest: "extra" },
  { id: "immune_repertoire", label: "Immune repertoire", manifest: "immune" },
  { id: "trajectory", label: "Trajectory", manifest: "trajectory" },
  { id: "spatial", label: "Spatial", manifest: "spatial" },
  { id: "trekker", label: "Trekker", manifest: "trekker" },
  { id: "hla_tcr_motifs", label: "HLA & TCR Motifs", manifest: "hla" },
  { id: "gene_expression", label: "Gene expression", manifest: "expression" },
  { id: "gene_id_conversion", label: "Gene ID conversion" },
  { id: "color_management", label: "Colour management" },
  { id: "about", label: "About" },
];

/** The page that opens when nothing else is asked for, and where a page that is gone falls back to. */
export const HOME_PAGE = "data_info";

/** The old address of the upload page; the upload is now at the top of Data info, as in the old Viewer. */
const LOAD_PAGE = "load_data";

/** The pages a data set shows, in sidebar order. */
export function visiblePages(manifestPages: readonly string[]): PageInfo[] {
  const have = new Set(manifestPages);
  return PAGES.filter((p) => p.manifest === undefined || have.has(p.manifest));
}

export interface Resolved {
  page: string;
  /** Said to the user when the page asked for could not be shown. */
  notice?: string;
}

/** The page to show when `wanted` is asked for over `visible` (SHL-206). */
export function resolvePage(wanted: string, visible: readonly PageInfo[]): Resolved {
  if (visible.some((p) => p.id === wanted)) return { page: wanted };
  if (wanted === "linked_views" && visible.some((p) => p.id === "projection")) {
    return { page: "projection", notice: "This dataset has a single view. Showing Projection." };
  }
  return { page: HOME_PAGE, notice: "This page is unavailable for the selected dataset. Showing Data info." };
}

export interface Where {
  /** The page in the address, if it is one the app has. */
  page: string | null;
  /** The data set in the address (`?dataset=` or the last path segment), if there is one. */
  dataset: string | null;
  /** True when the data set was named with `?dataset=`: a name that matches nothing is then worth a warning. */
  asked: boolean;
}

const KNOWN = new Set([...PAGES.map((p) => p.id), LOAD_PAGE]);

/** What an address asks for. An unknown page, or a page given twice, is ignored (SHL-204). */
export function parseLocation(search: string, pathname: string): Where {
  const params = new URLSearchParams(search);
  const pages = params.getAll("page");
  const asked = pages.length === 1 && KNOWN.has(pages[0] as string) ? (pages[0] as string) : null;
  const page = asked === LOAD_PAGE ? HOME_PAGE : asked;
  const named = params.getAll("dataset");
  let dataset: string | null = named.length === 1 ? (named[0] as string) : null;
  if (dataset === null) {
    const last = pathname.split("/").filter((s) => s !== "").pop();
    if (last !== undefined) {
      try {
        dataset = decodeURIComponent(last);
      } catch {
        dataset = null;
      }
    }
  }
  return { page, dataset, asked: named.length === 1 };
}

/** The key of the fragment that carries a shared view: `#view=...`. */
export const LINK_KEY = "view";

/** What the fragment of an address carries as a shared view, or `null`. */
export function linkPayload(hash: string): string | null {
  const p = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash).get(LINK_KEY);
  return p === null || p === "" ? null : p;
}

/** The query string that points at this page of this data set. */
export function locationSearch(page: string, datasetKey: string | null, multiple: boolean): string {
  const params = new URLSearchParams();
  params.set("page", page);
  if (multiple && datasetKey !== null) params.set("dataset", datasetKey);
  return `?${params.toString()}`;
}

/** The data set to open first: the one in the address, else the one this session had, else the author's, else the first. */
export function initialDataset(
  entries: readonly DatasetEntry[],
  where: Where,
  session: string | null,
  author: string | null,
): { key: string | null; notice?: string } {
  const has = (k: string | null): k is string => k !== null && entries.some((e) => e.key === k);
  if (has(where.dataset)) return { key: where.dataset };
  const fallback = [session, author].find(has) ?? entries[0]?.key ?? null;
  // A path segment that matches nothing is not a request (the app may be served under any path); only `?dataset=` is.
  if (where.dataset !== null && where.asked) {
    return { key: fallback, notice: `The link names the dataset "${where.dataset}", which this app does not have, so another dataset is shown. Links use the dataset id, not the file name.` };
  }
  return { key: fallback };
}
