// A statistics page that R serves (spec 7.3): Marker genes, Enriched pathways
// and Most expressed genes. R writes the page's controls into the document
// once (a hidden block with the id `cnx-stat-<page>`); this component puts the
// block on the page while the page is open, and tells R which data set and
// colors the page is shown for. The tables are the data set's own and need
// neither a selection nor the cells.
import type { VNode } from "preact";
import { useEffect, useLayoutEffect, useRef } from "preact/hooks";
import type { PageProps } from "../../shell/shell";
import { statsReport } from "../report";
import { foldBox } from "./fold";
import { rPageStats } from "./stats";

export function RPage({ page, shell, dataset, bridge, report }: PageProps & { page: string }): VNode {
  const host = useRef<HTMLDivElement>(null);
  const block = typeof document === "undefined" ? null : document.getElementById(`cnx-stat-${page}`);

  // Restore an existing widget in the same frame as the page shell.
  const ready = useRef(Boolean(block?.querySelector("table.dataTable")));
  function attach() {
    const where = host.current;
    if (block === null || where === null) return undefined;
    where.append(block);
    block.hidden = false;
    return () => {
      block.hidden = true;
      document.body.append(block);
    };
  }
  useLayoutEffect(() => ready.current ? attach() : undefined, [block]);
  useEffect(() => ready.current ? undefined : attach(), [block]);

  // the colors the first column of a table takes are the ones in use
  const opened = useRef<typeof dataset | null>(null);
  const colors = shell.palette.value;
  useEffect(() => {
    if (bridge === null) return;
    bridge.publishView({
      page,
      fingerprint: dataset.fingerprint,
      selection: null,
      palette: Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, [...v]])),
    });
    // A newly mounted R page needs this view to start loading its table.
    // Keep the normal coalescing for subsequent palette changes.
    if (opened.current !== dataset && (page === "marker_genes" || page === "most_expressed_genes" || page === "enriched_pathways" || page === "gene_id_conversion")) {
      opened.current = dataset;
      bridge.flushView();
    }
  }, [bridge, dataset, page, colors]);

  useEffect(() => {
    report(statsReport(page, () => rPageStats(page)));
    return () => report(null);
  }, [page]);

  if (block === null || bridge === null) {
    return <p class="cnx-placeholder">This page is made by R and is not available without it.</p>;
  }
  return <div ref={host} class="cnx-r-page" onClick={(e) => void foldBox(e.target)} />;
}

/** The component of one page, as the Viewer's page table wants it. */
export const rPage =
  (page: string) =>
  (props: PageProps): VNode =>
    <RPage page={page} {...props} />;
