// Puts the viewer together on a page: the store, the catalog, the bridge to
// Shiny and the shell (spec 8.1, 9.1). Written so a test can give it its own
// store and port.
import { effect } from "@preact/signals";
import { render } from "preact";
import { createBridge, installProbe, RequestLog } from "@cnx/bridge";
import type { Bridge, PageReport, ShinyPort } from "@cnx/bridge";
import { Catalog } from "@cnx/dataset";
import type { DatasetEntry } from "@cnx/protocol";
import type { Store } from "@cnx/store";
import { linkPayload, parseLocation, locationSearch } from "./pages";
import { installInfoHook } from "./infohook";
import { IdleGuard } from "./idle";
import { ShellView } from "./shell";
import type { PageComponent } from "./shell";
import { createShell } from "./state";
import type { ShellOptions } from "./state";
import type { Shell } from "./state";

/** What the server writes into the page (`#cnx-boot`). */
export interface Boot {
  name: string;
  version?: string;
  initial_page?: string;
  initial_dataset?: string;
  upload_ui?: boolean;
  /** The author's welcome line for Data info (HTML, as the old Viewer took it). */
  welcome?: string | null;
  /** The logo as SVG text. */
  logo?: string;
  /** Without a login the list is already in the page; with one it comes by `cnx_datasets`. */
  datasets?: DatasetEntry[] | null;
  /** Seconds of no use after which the session ends (the server's 600); none, no end. */
  idle_seconds?: number;
}

export interface Started {
  shell: Shell;
  catalog: Catalog;
  bridge: Bridge;
  stop(): void;
}

export interface StartOptions {
  onDatasetReady?: ShellOptions["onDatasetReady"];
  onPage?: (page: string) => void;
  afterFirstFrame?: () => void;
  doc: Document;
  boot: Boot;
  store: Store;
  port: ShinyPort;
  components?: Record<string, PageComponent>;
  /** What the store and the bridge have asked for, for the probe; the store is given `log.add` by the caller. */
  log?: RequestLog;
  /** Where to put the probe (`window` in the page); none for a test that does not need it. */
  probeTarget?: object;
}

/** A worker resolves a relative address against its own script, so the page makes them absolute first. */
export function absolute(entries: readonly DatasetEntry[], base: string): DatasetEntry[] {
  return entries.map((e) => ({ ...e, base_url: new URL(e.base_url, base).href }));
}

export function startViewer({ doc, boot, store, port, components = {}, onDatasetReady, onPage, afterFirstFrame, log = new RequestLog(), probeTarget }: StartOptions): Started {
  const root = doc.getElementById("cnx-app");
  if (root === null) throw new Error("the page has no #cnx-app");
  const catalog = new Catalog(store);
  const bridge = createBridge(port, { onRequest: log.add });
  const slot = doc.getElementById("cnx-upload");
  const upload = boot.upload_ui === true && slot !== null;
  const where = parseLocation(doc.location.search, doc.location.pathname);
  const shell = createShell(catalog, {
    ...(boot.initial_dataset === undefined ? {} : { initialDataset: boot.initial_dataset }),
    ...(boot.initial_page === undefined ? {} : { initialPage: boot.initial_page }),
    ...(onDatasetReady && { onDatasetReady }),
    upload,
    where,
    link: linkPayload(doc.location.hash),
  });
  let reported: PageReport | null = null;
  if (probeTarget !== undefined) {
    installProbe(
      {
        fingerprint: () => catalog.current()?.fingerprint ?? null,
        panels: () => reported?.panels() ?? [],
        selectedRows: () => reported?.selection().rows ?? [],
        legend: () => reported?.legend() ?? [],
        requests: () => log.all(),
        page: () => shell.page.value,
        selection: () => reported?.selection() ?? { n: 0, rows: [], visibleN: 0 },
        filters: () => reported?.filters() ?? { hidden: {}, active: [], pct: 100 },
        statusLine: () => reported?.statusLine() ?? null,
        errors: () => reported?.errors() ?? [],
        gpu: () => reported?.gpu() ?? { webgl2: false, software: false },
        coords: (panel, rows) => reported?.coords(panel, rows) ?? [],
        drawnRows: (panel) => reported?.drawnRows(panel) ?? [],
        summary: () => reported?.summary() ?? { total: 0, composition: [] },
        lastExport: () => reported?.lastExport() ?? null,
        table: () => reported?.table() ?? { open: false, nRows: 0, columns: [], loading: false, error: null },
        tableCells: (rows) => reported?.tableCells(rows) ?? [],
        colorOf: (panel, rows) => reported?.colorOf(panel, rows) ?? [],
        drawOrder: (panel, k) => reported?.drawOrder(panel, k) ?? [],
        controls: () => reported?.controls() ?? {},
        charts: () => reported?.charts?.() ?? [],
        stats: () => reported?.stats?.() ?? {},
        card: () => reported?.card() ?? { stage: "none", row: -1, title: null, values: {}, details: null },
      },
      probeTarget,
    );
  }
  const offer = (list: readonly DatasetEntry[]): void => shell.setEntries(absolute(list, doc.baseURI));
  bridge.onDatasets(offer);
  if (boot.datasets) offer(boot.datasets);
  bridge.onFault((message) => console.error(message));
  // the address follows the page and the data set (SHL-204)
  const stopAddress = effect(() => {
    const key = shell.datasetKey.value;
    const page = shell.page.value;
    if (key === null) return;
    onPage?.(page);
    const next = locationSearch(page, key, shell.entries.value.length >= 2);
    if (doc.location.search !== next) doc.defaultView?.history.replaceState(null, "", next);
  });
  const stopInfo = installInfoHook(doc);
  const view = (
    <ShellView
      shell={shell}
      title={boot.name}
      {...(boot.version === undefined ? {} : { version: boot.version })}
      {...(boot.logo === undefined ? {} : { logo: boot.logo })}
      {...(typeof boot.welcome === "string" ? { welcome: boot.welcome } : {})}
      components={components}
      {...(afterFirstFrame && { afterFirstFrame })}
      open={() => catalog.current()}
      bridge={bridge}
      report={(r) => {
        reported = r;
      }}
      uploadSlot={upload ? slot : null}
    />
  );
  render(
    <>
      {view}
      {typeof boot.idle_seconds === "number" && boot.idle_seconds > 0 && doc.defaultView !== null && <IdleGuard seconds={boot.idle_seconds} bridge={bridge} doc={doc} />}
    </>,
    root,
  );
  // the cover the page was sent with has done its work
  doc.getElementById("cnx-startup")?.remove();
  return {
    shell,
    catalog,
    bridge,
    stop() {
      stopAddress();
      stopInfo();
      render(null, root);
      bridge.close();
    },
  };
}
