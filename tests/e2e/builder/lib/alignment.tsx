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
const draft = await (await fetch("/draft.json")).json();
const ds = new Dataset(entry("final"), store);
const renderer = createRenderer(document.getElementById("viewer"));
renderer.resize(viewport.width, viewport.height, 1);
const viewer = new SpatialSession(ds, await ds.manifest(), renderer, null, readTokens());
viewer.resize(viewport);
await viewer.open();
let builder;
const attach = (s) => { builder = s; };
const show = (value) => render(
  <SpatialPreview entry={preview} store={store} choice={choice} spatial={value} onSession={attach} />,
  document.getElementById("builder"),
);
show(undefined);
const picture = (session) => session?.report().panels()[0]?.image;
let before;
let count;
let original;
window.compare = {
  diagnostics: () => ({ a: picture(builder), b: picture(viewer), sizes: [...document.querySelectorAll("canvas")].map((c) => [c.width, c.height]), requests: requests.map((r) => [r.kind,r.ok,r.error]) }),
  // At fit-to-window zoom a downsampled source uses a coarser level.
  ready: () => Number.isInteger(picture(builder)?.level) && picture(builder).level >= 0 &&
    picture(builder).level === picture(viewer)?.level &&
    [...document.querySelectorAll("canvas")].every((c) => c.width === viewport.width && c.height === viewport.height),
  edit: () => {
    original = builder;
    before = readPanel(builder.renderer);
    count = requests.length;
    show(draft);
  },
  applied: () => builder?.images.draft?.size > 0,
  pixels: () => {
    const current = readPanel(builder.renderer);
    return {
      changed: pixelCompare(before, current),
      final: pixelCompare(current, readPanel(viewer.renderer)),
      requests: requests.length - count,
      reused: original === builder,
      backend: builder.renderer.device.backend,
      viewerBackend: viewer.renderer.device.backend,
    };
  },
  reset: () => show(undefined),
  restored: () => builder?.images.draft?.size === 0,
  resetPixels: () => pixelCompare(before, readPanel(builder.renderer)),
};
