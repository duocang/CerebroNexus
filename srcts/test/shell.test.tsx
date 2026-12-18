// @vitest-environment happy-dom
// V-05: which pages the sidebar lists, and that switching data set neither
// reloads the page nor asks R.
import { act } from "preact/test-utils";
import { render } from "preact";
import { afterEach, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { DatasetEntry } from "@cnx/protocol";
import type { Store } from "@cnx/store";
import { initialDataset, linkPayload, locationSearch, parseLocation, resolvePage, visiblePages } from "../src/pages/shell/pages";
import { ShellView, UploadHost } from "../src/pages/shell/shell";
import type { PageComponent } from "../src/pages/shell/shell";
import { createShell } from "../src/pages/shell/state";
import { absolute, startViewer } from "../src/pages/shell/start";
import type { ShinyPort } from "@cnx/bridge";

const ALL = ["projection", "expression", "linked_views", "spatial", "trajectory", "immune", "hla", "trekker", "markers", "most_expressed", "pathways", "extra"];
const ids = (pages: readonly { id: string }[]) => pages.map((p) => p.id);
const flush = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

describe("which pages are listed", () => {
  it("lists the pages every data set has, and those its manifest names, in sidebar order", () => {
    expect(ids(visiblePages([]))).toEqual(["data_info", "groups", "gene_id_conversion", "color_management", "about"]);
    expect(ids(visiblePages(["spatial", "projection"]))).toEqual(["data_info", "projection", "groups", "spatial", "gene_id_conversion", "color_management", "about"]);
    // the old Viewer's order, the whole menu
    expect(ids(visiblePages(ALL))).toEqual([
      "data_info",
      "projection",
      "linked_views",
      "groups",
      "marker_genes",
      "most_expressed_genes",
      "enriched_pathways",
      "extra_material",
      "immune_repertoire",
      "trajectory",
      "spatial",
      "trekker",
      "hla_tcr_motifs",
      "gene_expression",
      "gene_id_conversion",
      "color_management",
      "about",
    ]);
    expect(visiblePages(ALL).find((p) => p.id === "hla_tcr_motifs")?.label).toBe("HLA & TCR Motifs");
    expect(visiblePages(ALL)).toHaveLength(17);
    // an unknown name in the manifest is not a page
    expect(ids(visiblePages(["nonsense"]))).not.toContain("nonsense");
  });

  it("has no Load data page: the upload is at the top of Data info, and the old address of the page leads there", () => {
    expect(ids(visiblePages([]))).not.toContain("load_data");
    expect(parseLocation("?page=load_data", "/")).toMatchObject({ page: "data_info" });
  });

  it("falls back to Data info, and from Linked views to Projection, with a notice", () => {
    const some = visiblePages(["projection"]);
    expect(resolvePage("projection", some)).toEqual({ page: "projection" });
    expect(resolvePage("spatial", some).page).toBe("data_info");
    expect(resolvePage("spatial", some).notice).toBe("This page is unavailable for the selected dataset. Showing Data info.");
    expect(resolvePage("linked_views", some)).toMatchObject({ page: "projection", notice: "This dataset has a single view. Showing Projection." });
  });
});

describe("the address", () => {
  it("reads page and data set, and ignores a page that is unknown or given twice", () => {
    expect(parseLocation("?page=groups&dataset=TCR", "/")).toEqual({ page: "groups", dataset: "TCR", asked: true });
    expect(parseLocation("?page=xxx", "/")).toMatchObject({ page: null });
    expect(parseLocation("?page=groups&page=about", "/")).toMatchObject({ page: null });
    expect(parseLocation("", "/app/T%20CR")).toEqual({ page: null, dataset: "T CR", asked: false });
    expect(parseLocation("", "/")).toEqual({ page: null, dataset: null, asked: false });
  });

  it("writes the page, and the data set when there is a choice", () => {
    expect(locationSearch("groups", "a", false)).toBe("?page=groups");
    expect(locationSearch("groups", "a", true)).toBe("?page=groups&dataset=a");
  });

  it("opens the data set in the address, else the session's, else the author's, else the first", () => {
    const e = (key: string): DatasetEntry => ({ key, label: key, fingerprint: `cnx1-${key}`, base_url: `d/${key}` });
    const list = [e("a"), e("b"), e("c")];
    const none = { page: null, dataset: null, asked: false };
    expect(initialDataset(list, { ...none, dataset: "c" }, "b", "a").key).toBe("c");
    expect(initialDataset(list, none, "b", "c").key).toBe("b");
    expect(initialDataset(list, none, null, "c").key).toBe("c");
    expect(initialDataset(list, none, null, null).key).toBe("a");
    expect(initialDataset([], none, null, null).key).toBeNull();
    // a wrong name is said when it came from ?dataset=, and not when it is only the app's path
    expect(initialDataset(list, { ...none, dataset: "zzz", asked: true }, null, null)).toMatchObject({
      key: "a",
      notice: 'The link names the dataset "zzz", which this app does not have, so another dataset is shown. Links use the dataset id, not the file name.',
    });
    expect(initialDataset(list, { ...none, dataset: "app" }, null, null)).toEqual({ key: "a" });
  });

  it("makes the addresses absolute, for a worker resolves against its own script", () => {
    const [e] = absolute([{ key: "a", label: "A", fingerprint: "f", base_url: "cnx-data/f" }], "http://host/app/");
    expect(e?.base_url).toBe("http://host/app/cnx-data/f");
  });
});

// A store that answers manifests and writes down what it was asked.
function fakeStore(manifests: Record<string, string[]>): { store: Store; asked: string[] } {
  const asked: string[] = [];
  const store = {
    get: (task: { url: string }) => {
      asked.push(task.url);
      const key = task.url.split("/").slice(-2)[0] as string;
      const pages = manifests[key];
      return pages === undefined
        ? Promise.reject(new Error(`no data set ${key}`))
        : Promise.resolve({ format: "cnx", version: 1, pages });
    },
    stats: () => ({}),
    clear: () => undefined,
    close: () => undefined,
  } as unknown as Store;
  return { store, asked };
}

const entries: DatasetEntry[] = [
  { key: "full", label: "Full", fingerprint: "cnx1-f", base_url: "http://x/full" },
  { key: "slim", label: "Slim", fingerprint: "cnx1-s", base_url: "http://x/slim" },
];

let host: HTMLElement | null = null;
afterEach(() => {
  if (host !== null) render(null, host);
  host?.remove();
  host = null;
});

function mount(shell: ReturnType<typeof createShell>, catalog: Catalog, upload: HTMLElement | null = null, components: Record<string, PageComponent> = {}): HTMLElement {
  host = document.createElement("div");
  document.body.append(host);
  act(() => render(<ShellView shell={shell} title="Test" version="9.0.0" components={components} open={() => catalog.current()} uploadSlot={upload} />, host as HTMLElement));
  return host;
}
const labels = (el: HTMLElement) => [...el.querySelectorAll<HTMLButtonElement>("nav button")].map((b) => b.textContent);

describe("the colours the user chose (SHL-601)", () => {
  it("are kept for each data set: switching away and back brings them back, and the other set has its own", async () => {
    const { store } = fakeStore({ full: ALL, slim: ["projection"] });
    const catalog = new Catalog(store);
    const shell = createShell(catalog);
    act(() => shell.setEntries(entries));
    await flush();
    expect(shell.palette.value).toEqual({});
    shell.setPalette("cell_type", ["#112233", "#445566"]);
    expect(shell.palette.value).toEqual({ cell_type: ["#112233", "#445566"] });
    act(() => shell.selectDataset("slim"));
    await flush();
    expect(shell.palette.value).toEqual({});
    act(() => shell.selectDataset("full"));
    await flush();
    expect(shell.palette.value).toEqual({ cell_type: ["#112233", "#445566"] });
    shell.setPalette("cell_type", null);
    expect(shell.palette.value).toEqual({});
  });
});

describe("switching data set", () => {
  it("prepares the resolved page on first open and on switches", async () => {
    const { store } = fakeStore({ full: ["projection"], slim: ["projection"] });
    const catalog = new Catalog(store);
    const calls: string[] = [];
    const shell = createShell(catalog, { initialPage: "projection", onDatasetReady(page, ds, manifest) {
      expect(ds).toBe(catalog.current());
      expect(manifest.pages).toContain(page);
      calls.push(page);
    } });
    act(() => shell.setEntries(entries));
    await flush();
    expect(calls).toEqual(["projection"]);
    act(() => shell.selectDataset("slim"));
    await flush();
    expect(calls).toEqual(["projection", "projection"]);
  });

  it("changes the list of pages in place, keeps a page that is still there, and asks nothing but manifests", async () => {
    const { store, asked } = fakeStore({ full: ALL, slim: ["projection", "expression"] });
    const catalog = new Catalog(store);
    const shell = createShell(catalog, { where: { page: "projection", dataset: null, asked: false } });
    const el = mount(shell, catalog);
    act(() => shell.setEntries(entries));
    await flush();
    expect(shell.datasetKey.value).toBe("full");
    expect(labels(el)).toContain("Spatial");
    expect(shell.page.value).toBe("projection");
    const nav = el.querySelector("nav");
    act(() => shell.selectDataset("slim"));
    await flush();
    expect(labels(el)).not.toContain("Spatial");
    expect(labels(el)).toContain("Projection");
    expect(shell.page.value).toBe("projection");
    expect(shell.notice.value).toBeNull();
    // the sidebar element is the same one: nothing was torn down
    expect(el.querySelector("nav")).toBe(nav);
    expect(asked).toEqual(["http://x/full/manifest.json", "http://x/slim/manifest.json"]);
  });

  it("drops to Data info with a notice when the page it was on is gone", async () => {
    const { store } = fakeStore({ full: ALL, slim: ["projection"] });
    const catalog = new Catalog(store);
    const shell = createShell(catalog);
    const el = mount(shell, catalog);
    act(() => shell.setEntries(entries));
    await flush();
    act(() => shell.goto("spatial"));
    expect(shell.page.value).toBe("spatial");
    act(() => shell.selectDataset("slim"));
    await flush();
    expect(shell.page.value).toBe("data_info");
    expect(el.querySelector(".cnx-notice")?.textContent).toMatch(/unavailable for the selected dataset/);
    act(() => shell.dismissNotice());
    expect(el.querySelector(".cnx-notice")).toBeNull();
  });

  it("tries the start page once, quietly: one the first data set lacks leaves Data info", async () => {
    const { store } = fakeStore({ full: ["projection"], slim: ALL });
    const catalog = new Catalog(store);
    const shell = createShell(catalog, { initialPage: "spatial" });
    mount(shell, catalog);
    act(() => shell.setEntries(entries));
    await flush();
    expect(shell.page.value).toBe("data_info");
    expect(shell.notice.value).toBeNull();
    // a later data set that has it does not pull the page there
    act(() => shell.selectDataset("slim"));
    await flush();
    expect(shell.page.value).toBe("data_info");
  });

  it("shows the menu only with two or more data sets", async () => {
    const { store } = fakeStore({ full: ALL, slim: ALL });
    const catalog = new Catalog(store);
    const shell = createShell(catalog);
    const el = mount(shell, catalog);
    act(() => shell.setEntries(entries.slice(0, 1)));
    await flush();
    expect(el.querySelector(".cnx-sidebar")?.textContent).not.toContain("Dataset");
    act(() => shell.setEntries(entries));
    await flush();
    expect(el.querySelector(".cnx-sidebar")?.textContent).toContain("Dataset");
  });

  it("says why a data set cannot be read", async () => {
    const { store } = fakeStore({});
    const catalog = new Catalog(store);
    const shell = createShell(catalog);
    const el = mount(shell, catalog);
    act(() => shell.setEntries(entries.slice(0, 1)));
    await flush();
    expect(el.querySelector("[role='alert']")?.textContent).toMatch(/The dataset could not be loaded/);
    expect(el.querySelector("[role='alert']")?.textContent).toMatch(/no data set full/);
  });

  it("shows the upload control where the page puts it (the top of Data info)", async () => {
    const { store } = fakeStore({ full: ALL });
    const catalog = new Catalog(store);
    const shell = createShell(catalog, { upload: true });
    const slot = document.createElement("div");
    slot.id = "cnx-upload";
    slot.hidden = true;
    slot.textContent = "upload here";
    document.body.append(slot);
    const withUpload: PageComponent = ({ uploadSlot }) => (uploadSlot ? <UploadHost slot={uploadSlot} /> : null);
    const el = mount(shell, catalog, slot, { data_info: withUpload });
    act(() => shell.setEntries(entries.slice(0, 1)));
    await flush();
    expect(labels(el)).not.toContain("Load data");
    expect(el.querySelector(".cnx-upload")?.contains(slot)).toBe(true);
    expect(slot.hidden).toBe(false);
    act(() => shell.goto("about"));
    expect(el.contains(slot)).toBe(false);
    expect(slot.hidden).toBe(true);
    slot.remove();
  });
});

describe("the theme", () => {
  it("cycles auto, light, dark, auto by changing only data-theme of the root, and says so on the document", () => {
    const { store } = fakeStore({ full: ALL });
    const catalog = new Catalog(store);
    const shell = createShell(catalog);
    const el = mount(shell, catalog);
    const button = el.querySelector<HTMLButtonElement>(".cnx-theme-toggle") as HTMLButtonElement;
    const said: string[] = [];
    const listen = (): void => void said.push(document.documentElement.dataset.theme ?? "");
    document.addEventListener("cnx-theme", listen);
    try {
      expect(button.dataset.mode).toBe("auto");
      act(() => button.click());
      expect(button.dataset.mode).toBe("light");
      expect(document.documentElement.dataset.theme).toBe("light");
      act(() => button.click());
      expect(button.dataset.mode).toBe("dark");
      expect(document.documentElement.dataset.theme).toBe("dark");
      act(() => button.click());
      expect(button.dataset.mode).toBe("auto");
      // the system is light here, so the first click (auto to light) changes nothing and says nothing
      expect(said).toEqual(["dark", "light"]);
    } finally {
      document.removeEventListener("cnx-theme", listen);
      delete document.documentElement.dataset.theme;
    }
  });
});

describe("starting on a page", () => {
  it("lists the data sets of the page at once and takes the later ones from R", async () => {
    document.body.innerHTML = '<div id="cnx-app"></div>';
    const { store } = fakeStore({ full: ALL, slim: ["projection"] });
    let offer: ((payload: unknown) => void) | undefined;
    const port: ShinyPort = {
      onMessage: (name, handler) => {
        if (name === "cnx_datasets") offer = handler;
      },
      send: () => undefined,
      onConnect: () => undefined,
      onDisconnect: () => undefined,
    };
    const rel: DatasetEntry[] = entries.map((e) => ({ ...e, base_url: `cnx-data/${e.key}` }));
    const started = startViewer({ doc: document, boot: { name: "Viewer", datasets: rel.slice(0, 1) }, store, port });
    await flush();
    expect(started.shell.datasetKey.value).toBe("full");
    expect(started.catalog.current()?.entry.base_url).toMatch(/^https?:\/\/.+\/cnx-data\/full$/);
    expect(document.querySelector("#cnx-app nav")).not.toBeNull();
    act(() => offer?.(rel));
    expect(started.shell.entries.value).toHaveLength(2);
    started.stop();
    expect(document.querySelector("#cnx-app nav")).toBeNull();
  });
});

describe("the link in the address (LNK-083)", () => {
  async function opened(options: Parameters<typeof createShell>[1]) {
    const { store } = fakeStore({ full: ALL, slim: ["projection"] });
    const catalog = new Catalog(store);
    const shell = createShell(catalog, options);
    shell.setEntries(entries);
    await flush();
    return shell;
  }

  it("reads the view out of the fragment and nothing else", () => {
    expect(linkPayload("#view=abc_-9")).toBe("abc_-9");
    expect(linkPayload("view=abc")).toBe("abc");
    expect(linkPayload("#view=")).toBeNull();
    expect(linkPayload("#other=abc")).toBeNull();
    expect(linkPayload("")).toBeNull();
  });

  it("is handed to the page it is for, once", async () => {
    const shell = await opened({ link: "PAYLOAD", where: { page: "linked_views", dataset: null, asked: false } });
    expect(shell.page.value).toBe("linked_views");
    expect(shell.takeLink()).toBe("PAYLOAD");
    expect(shell.takeLink()).toBeNull();
  });

  it("is dropped when the page it is for is not there, and when the reader goes to another page first", async () => {
    const gone = await opened({ link: "PAYLOAD", where: { page: "linked_views", dataset: "slim", asked: true } });
    expect(gone.page.value).toBe("projection");
    expect(gone.takeLink()).toBeNull();
    const moved = await opened({ link: "PAYLOAD", where: { page: "linked_views", dataset: null, asked: false } });
    moved.goto("projection");
    moved.goto("linked_views");
    expect(moved.takeLink()).toBeNull();
  });
});

describe("the view a page leaves behind (LNK-091)", () => {
  async function two() {
    const { store } = fakeStore({ full: ALL, slim: ["projection"] });
    const shell = createShell(new Catalog(store), { where: { page: "linked_views", dataset: "full", asked: true } });
    shell.setEntries(entries);
    await flush();
    return shell;
  }

  it("keeps a view while the reader is on other pages of the same data set", async () => {
    const shell = await two();
    shell.keepView("cnx1-f", "linked_views", "TEXT");
    shell.goto("projection");
    shell.goto("linked_views");
    expect(shell.keptView("cnx1-f", "linked_views")).toBe("TEXT");
    expect(shell.keptView("cnx1-f", "spatial")).toBeNull();
  });

  it("forgets every view when the data set is switched, and takes none from the page that goes away because of it", async () => {
    const shell = await two();
    shell.keepView("cnx1-f", "linked_views", "TEXT");
    shell.selectDataset("slim");
    await flush();
    // the page of the old data set is taken down after the switch and offers its view
    shell.keepView("cnx1-f", "linked_views", "LATE");
    shell.selectDataset("full");
    await flush();
    expect(shell.keptView("cnx1-f", "linked_views")).toBeNull();
    expect(shell.keptView("cnx1-s", "linked_views")).toBeNull();
  });
});
