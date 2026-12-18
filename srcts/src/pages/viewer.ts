// Entry of the Viewer bundle (spec 8.1): reads what the server wrote into the
// page and starts the shell.
import "./style.css";
import { RequestLog, viewerShiny } from "@cnx/bridge";
import { createStore } from "@cnx/store";
import type { WorkerLike } from "@cnx/store";
import { ColourManagementPage } from "./colours/colours";
import { ExpressionPage } from "./expression";
import { LinkedPage } from "./linked";
import { SpatialPage } from "./spatial";
import { ProjectionPage, warmProjection } from "./projection";
import { ImmunePage } from "./clonal";
import { HlaPage } from "./hla";
import { TrekkerPage } from "./trekker";
import { TrajectoryPage } from "./trajectory";
import { DataInfoPage } from "./stats/datainfo";
import { geneIdPage } from "./stats/geneid/geneid";
import { GroupsPage } from "./stats/groups";
import { registerNativeTableBinding } from "./stats/nativetable";
import { rPage } from "./stats/rpage";
import { startViewer } from "./shell/start";
import type { Boot } from "./shell/start";

export function mountViewer(boot: Boot, createWorker: () => WorkerLike): void {
  const log = new RequestLog();
  const inline = document.querySelector<HTMLScriptElement>("#cnx-initial-manifest");
  const url = inline?.dataset.url;
  const store = createStore({
    onRequest: (r) => log.add({ kind: r.kind, url: r.url, ok: r.ok, bytes: r.bytes, ms: r.ms, ...(r.error === undefined ? {} : { error: r.error }) }),
    createWorker,
    preloadedManifest: document.querySelector<HTMLLinkElement>("link[data-cnx-manifest]")?.href ?? null,
    ...(inline && url && { inlineManifest: { url: new URL(url, document.baseURI).href, text: inline.textContent ?? "" } }),
    cores: navigator.hardwareConcurrency,
    maxBytes: 512 * 1024 * 1024,
  });
  const shiny = viewerShiny(document, registerNativeTableBinding);
  // Pages that draw from the browser's own store can wait for their first
  // frame before the R session starts. Any other page starts it at once.
  const staticPages = new Set(["projection", "linked_views", "spatial"]);
  startViewer({ ...(shiny.start && { afterFirstFrame: shiny.start }), onPage(page) {
    if (!staticPages.has(page)) shiny.start?.();
  }, onDatasetReady(page, ds, manifest) {
    if (page === "projection") void warmProjection(ds, manifest).catch(() => undefined);
  }, doc: document, boot, store, port: shiny.port, components: { data_info: DataInfoPage, groups: GroupsPage, marker_genes: rPage("marker_genes"), most_expressed_genes: rPage("most_expressed_genes"), enriched_pathways: rPage("enriched_pathways"), immune_repertoire: ImmunePage, hla_tcr_motifs: HlaPage, extra_material: rPage("extra_material"), gene_id_conversion: geneIdPage(store), about: rPage("about"), projection: ProjectionPage, gene_expression: ExpressionPage, spatial: SpatialPage, linked_views: LinkedPage, trajectory: TrajectoryPage, trekker: TrekkerPage, color_management: ColourManagementPage }, log, probeTarget: window });
}
