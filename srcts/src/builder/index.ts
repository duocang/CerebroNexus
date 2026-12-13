// Entry of the Builder bundle (spec 6.12, 8.1): reads what the server wrote
// into the page and starts the workspace.
import "../pages/style.css";
import "./style.css";
import { RequestLog, shinyPort } from "@cnx/bridge";
import { browserWorker, createStore } from "@cnx/store";
import { startBuilder } from "./start";
import type { Boot } from "./start";

const text = document.getElementById("bld-boot")?.textContent;
if (text) {
  const log = new RequestLog();
  // the preview reads the staged data set through the Viewer's store
  const store = createStore({
    onRequest: (r) => log.add({ kind: r.kind, url: r.url, ok: r.ok, bytes: r.bytes, ms: r.ms, ...(r.error === undefined ? {} : { error: r.error }) }),
    createWorker: browserWorker,
    cores: navigator.hardwareConcurrency,
    maxBytes: 512 * 1024 * 1024,
  });
  startBuilder({ doc: document, boot: JSON.parse(text) as Boot, port: shinyPort(), probeTarget: window, store, log });
}
