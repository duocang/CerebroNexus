// Puts the Builder's page together: the bridge to Shiny, the model, the probe
// and the workspace (spec 6.12). Written so that a test can give it its own
// port.
import { effect } from "@preact/signals";
import { render } from "preact";
import { createBuilderBridge } from "@cnx/bridge";
import type { RequestLog, ShinyPort } from "@cnx/bridge";
import type { Store } from "@cnx/store";
import { BuilderModel } from "./model";
import { installProbe } from "./probe";
import { StatusLog } from "./statuslog";
import { Workspace } from "./workspace";

/** What the server writes into the page (`#bld-boot`). */
export interface Boot {
  name: string;
  version?: string;
}

export interface Started {
  model: BuilderModel;
  stop(): void;
}

export interface StartOptions {
  doc: Document;
  boot: Boot;
  port: ShinyPort;
  /** Where to put the probe (`window` in the page); none for a test that does not need it. */
  probeTarget?: object;
  /** What the preview reads through; none for a test that has no preview. */
  store?: Store;
  /** What `store` has asked of the server, for the probe. */
  log?: RequestLog;
}

export function startBuilder({ doc, boot, port, probeTarget, store, log: requests }: StartOptions): Started {
  const root = doc.getElementById("bld-app");
  if (root === null) throw new Error("the page has no #bld-app");
  const model = new BuilderModel(createBuilderBridge(port));
  const log = new StatusLog();
  const stopLog = effect(() => log.record(model.state.value));
  if (probeTarget !== undefined) installProbe(model, log, probeTarget, requests);
  // the page is operable once R has said what it holds and the connection is up
  const stopReady = effect(() => {
    root.dataset.ready = String(model.state.value !== null && model.connected.value);
  });
  render(<Workspace model={model} title={boot.name} {...(store === undefined ? {} : { store })} />, root);
  // a source file may have been rewritten while the user was elsewhere: R looks again when the page is back, and says nothing when nothing changed
  const view = doc.defaultView;
  const lookAgain = (): void => {
    // a demonstration reads no source file of the visitor's
    if (model.state.value !== null && model.state.value.demo === null && model.connected.value) model.action("recheck_sources");
  };
  view?.addEventListener("focus", lookAgain);
  // a demonstration closes a session that nobody uses: say that someone does
  const active = (): void => model.noteActivity();
  const used = ["click", "keydown", "scroll"] as const;
  for (const name of used) doc.addEventListener(name, active, { capture: true, passive: true });
  return {
    model,
    stop() {
      view?.removeEventListener("focus", lookAgain);
      for (const name of used) doc.removeEventListener(name, active, { capture: true });
      stopLog();
      stopReady();
      render(null, root);
    },
  };
}
