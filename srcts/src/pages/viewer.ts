// Entry of the Viewer bundle (spec 8.1): reads what the server wrote into the
// page and starts the shell.
import "./style.css";
import { RequestLog, shinyPort } from "@cnx/bridge";
import { browserWorker, createStore } from "@cnx/store";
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

const text = document.getElementById("cnx-boot")?.textContent;
if (text) {
  const boot = JSON.parse(text) as Boot;
  const log = new RequestLog();
  const store = createStore({
    onRequest: (r) => log.add({ kind: r.kind, url: r.url, ok: r.ok, bytes: r.bytes, ms: r.ms, ...(r.error === undefined ? {} : { error: r.error }) }),
    createWorker: browserWorker,
    cores: navigator.hardwareConcurrency,
    maxBytes: 512 * 1024 * 1024,
  });
  registerNativeTableBinding();
  startViewer({ onSwitch(page, ds) {
    if (page === "projection") void warmProjection(ds).catch(() => undefined);
  }, doc: document, boot, store, port: shinyPort(), components: { data_info: DataInfoPage, groups: GroupsPage, marker_genes: rPage("marker_genes"), most_expressed_genes: rPage("most_expressed_genes"), enriched_pathways: rPage("enriched_pathways"), immune_repertoire: ImmunePage, hla_tcr_motifs: HlaPage, extra_material: rPage("extra_material"), gene_id_conversion: geneIdPage(store), about: rPage("about"), projection: ProjectionPage, gene_expression: ExpressionPage, spatial: SpatialPage, linked_views: LinkedPage, trajectory: TrajectoryPage, trekker: TrekkerPage, color_management: ColourManagementPage }, log, probeTarget: window });
}
