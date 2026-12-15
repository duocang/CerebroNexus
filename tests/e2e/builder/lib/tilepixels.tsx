// Browser entry for the pixel test. The preview is the actual Builder component.
// The comparison surface uses the Viewer session without its surrounding toolbar.
import { render } from "preact";
import { SpatialPreview } from "../../../../srcts/src/builder/spatialpreview";
import { SpatialSession } from "../../../../srcts/src/pages/spatial/session";
import { Dataset } from "@cnx/dataset";
import { createRenderer } from "@cnx/render";
import { browserWorker, createStore } from "@cnx/store";
import { readTokens } from "@cnx/ui";
import { pixelCompare, readPanel, viewport } from "./pixelcompare.mjs";

const requests = [];
const store = createStore({ createWorker: browserWorker, cores: 2, maxBytes: 64 * 1024 * 1024, onRequest: (r) => requests.push(r) });
const entry = (key) => ({ key, label: key, fingerprint: "cnx1-" + key, base_url: location.origin + "/" + key + ".cnx" });
const preview = entry("preview");
const choice = { projection: null, column: null, colors: null };
const picture = await (await fetch("/picture.json")).json();
const model = { state:{ value:{tileUrl:"/block", datasets:[{id:"preview",pictures:[picture]}]} } };
const ds = new Dataset({...entry("final"), fingerprint:"final.cnx"}, store);
ds.tileUrl = (_, __, q) => location.origin + "/block?l=" + q.level + "&c=" + q.channels.join(",");
const renderer = createRenderer(document.getElementById("viewer"));
renderer.resize(viewport.width, viewport.height, 1);
const viewer = new SpatialSession(ds, await ds.manifest(), renderer, null, readTokens());
viewer.resize(viewport);
await viewer.open();
let builder;
const attach = (s) => { builder = s; };
render(<SpatialPreview entry={preview} store={store} model={model} choice={choice} onSession={attach}/>,document.getElementById("builder"));
window.compare = {
  diagnostics:()=>[builder?.tiles.stats(),viewer.tiles.stats(),requests.map(r=>[r.kind,r.ok])],
  ready:()=>builder?.tiles.stats().delivered>0 && viewer.tiles.stats().delivered>0,
  pixels:()=>pixelCompare(readPanel(builder.renderer),readPanel(viewer.renderer)),
};
