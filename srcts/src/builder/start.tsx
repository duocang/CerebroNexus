// Puts the Builder's page together: the bridge to Shiny, the model, the probe
// and the workspace (spec 6.12). Written so that a test can give it its own
// port.
import { effect } from "@preact/signals";
import { render } from "preact";
import { createBuilderBridge } from "@cnx/bridge";
import type { ShinyPort } from "@cnx/bridge";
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
}

export function startBuilder({ doc, boot, port, probeTarget }: StartOptions): Started {
  const root = doc.getElementById("bld-app");
  if (root === null) throw new Error("the page has no #bld-app");
  const model = new BuilderModel(createBuilderBridge(port));
  const log = new StatusLog();
  const stopLog = effect(() => log.record(model.state.value));
  if (probeTarget !== undefined) installProbe(model, log, probeTarget);
  // the page is operable once R has said what it holds and the connection is up
  const stopReady = effect(() => {
    root.dataset.ready = String(model.state.value !== null && model.connected.value);
  });
  render(<Workspace model={model} title={boot.name} />, root);
  return {
    model,
    stop() {
      stopLog();
      stopReady();
      render(null, root);
    },
  };
}
