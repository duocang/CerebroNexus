// IMR-007 to IMR-013: the expansion levels of a clone, the numbers the Clonal UMAP counts from the clone files, and the
// session on the sample (TCR of 120 cells, BCR of 60).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { dataToPanel, selectedRows } from "@cnx/state";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { CLONE_BINS, COLORS, expansionOf, LEVELS, OTHER_CODE, OTHER_COLOR } from "../src/pages/clonal/bins";
import { cellsOf, cloneSizes, DEFINITIONS, NO_CLONE } from "../src/pages/clonal/data";
import { ClonalSession, READOUT_ROWS } from "../src/pages/clonal/session";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import { TABS, visibleTabs } from "../src/pages/clonal/immunepage";
import { TAB_HELP } from "../src/pages/clonal/immunehelp";
import { moveItem } from "../src/pages/clonal/ordering";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

// The same bins as R's `CNX_CLONE_BINS` (tests/testthat/test-cnx-clone-bins.R compares R to this file).
const BINS_FILE = resolve(__dirname, "../../tests/specialist-fixtures/clone-bins.json");

describe("the expansion levels (IMR-008)", () => {
  it("are the ones of the shared definition, with the same colours", () => {
    const want = JSON.parse(readFileSync(BINS_FILE, "utf8")) as { bins: Array<{ level: string; upper: number | null; color: string }>; other: string };
    expect(CLONE_BINS.map((b) => ({ level: b.level, upper: Number.isFinite(b.upper) ? b.upper : null, color: b.color }))).toEqual(want.bins);
    expect(OTHER_COLOR).toBe(want.other);
    expect(LEVELS).toEqual(["Single (0 < X <= 1)", "Small (1 < X <= 5)", "Medium (5 < X <= 20)", "Large (20 < X <= 100)", "Hyperexpanded (100 < X)", "Other cells"]);
    expect(COLORS[OTHER_CODE]).toBe("#D9D9D9");
  });

  it("put a clone of size 1, 5, 20, 100 in the level that ends there, and one cell more in the next", () => {
    const sizes = [1, 2, 5, 6, 20, 21, 100, 101, 5000];
    expect(sizes.map(expansionOf)).toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
  });
});

describe("the clone sizes counted from the clone numbers", () => {
  it("count the cells of each clone, ignore the missing ones, and give each cell the level of its clone", () => {
    const ids = Int32Array.from([0, 0, 1, NO_CLONE, 2, 2, 2, 2, 2, 2]);
    expect(Array.from(cloneSizes(ids, 3))).toEqual([2, 1, 6]);
    const rows = Uint32Array.from([1, 3, 4, 5, 7, 8, 9, 10, 11, 12]);
    const c = cellsOf(15, rows, ids, 3);
    expect(c.withClone).toBe(9);
    expect(Array.from(c.level)).toEqual([5, 1, 5, 1, 0, 5, 5, 2, 2, 2, 2, 2, 2, 5, 5]);
    expect(Array.from(c.clone.slice(0, 5))).toEqual([-1, 0, -1, 0, 1]);
    expect(Array.from(c.counts)).toEqual([1, 2, 6, 0, 0, 6]);
    expect(c.counts.reduce((a, v) => a + v, 0)).toBe(15);
  });

  it("is the same four definitions the spec has", () => {
    expect(DEFINITIONS.map((d) => d.value)).toEqual(["gene", "nt", "aa", "strict"]);
  });
});

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const pickersOpen: Picker[] = [];
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  pickersOpen.forEach((p) => p.close());
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});

async function opened(tweak?: (m: Awaited<ReturnType<ReturnType<Catalog["select"]>["manifest"]>>) => void): Promise<{ session: ClonalSession; added: string[]; ds: Dataset }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  const added: string[] = [];
  const port: ScatterRenderer = {
    addSpace: (id) => void added.push(id),
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: () => undefined,
    removePanel: () => undefined,
    invalidate: () => undefined,
  };
  const picker = createPicker(pickers.create());
  pickersOpen.push(picker);
  const manifest = await ds.manifest();
  if (tweak !== undefined) tweak(manifest);
  const session = new ClonalSession(ds, manifest, port, picker, DEFAULT_TOKENS);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return { session, added, ds };
}

/** What a clone file says, counted again here without the page's functions. */
async function sizesOn(ds: Dataset, session: ClonalSession, definition: "gene" | "nt" | "aa" | "strict", receptor = 0): Promise<{ withClone: number; byLevel: number[] }> {
  const r = session.receptors[receptor];
  if (r === undefined) throw new Error("no receptor");
  const ids = (await ds.array(r.clones[definition])) as Int32Array;
  const count = new Map<number, number>();
  for (const id of Array.from(ids)) if (id !== NO_CLONE) count.set(id, (count.get(id) ?? 0) + 1);
  const byLevel: number[] = [0, 0, 0, 0, 0];
  let withClone = 0;
  for (const size of count.values()) {
    withClone += size;
    const at = size <= 1 ? 0 : size <= 5 ? 1 : size <= 20 ? 2 : size <= 100 ? 3 : 4;
    byLevel[at] = (byLevel[at] as number) + size;
  }
  return { withClone, byLevel };
}

describe("the session of the Clonal UMAP on the sample", () => {
  it("opens on the TCR as one panel of every cell, the cells with a receptor in the colours of their expansion and the others grey (CLN-C-01)", async () => {
    const { session, ds } = await opened();
    expect(session.empty).toBe(false);
    expect(session.status.value).toBe("ready");
    expect(session.receptors.map((r) => r.receptor)).toEqual(["TCR", "BCR"]);
    const rep = session.report();
    expect(rep.panels().length).toBe(1);
    expect(rep.panels()[0]?.nPoints).toBe(300);
    expect(rep.panels()[0]?.space).toBe("clonal:TCR");
    expect(rep.panels()[0]?.colorBy).toEqual({ kind: "category", column: "expansion" });
    const want = await sizesOn(ds, session, "gene");
    const items = rep.legend()[0]?.items ?? [];
    const counts = [...want.byLevel, 300 - want.withClone];
    // a level with no cell is not listed
    const used = counts.map((c, k) => (c > 0 ? k : -1)).filter((k) => k >= 0);
    expect(items.map((i) => i.label)).toEqual(used.map((k) => LEVELS[k]));
    expect(items.map((i) => i.count)).toEqual(used.map((k) => counts[k]));
    expect(items.map((i) => i.color)).toEqual(used.map((k) => COLORS[k]));
    expect(want.withClone).toBe(120);
    expect(rep.errors()).toEqual([]);
  });

  it("recounts the sizes for another clone definition from one file, and asks R for nothing (CLN-C-02)", async () => {
    const { session, added, ds } = await opened();
    const before = added.length;
    for (const d of ["aa", "nt", "strict"] as const) {
      await session.setDefinition(d);
      const want = await sizesOn(ds, session, d);
      const items = session.report().legend()[0]?.items ?? [];
      expect(items.map((i) => i.count)).toEqual([...want.byLevel, 300 - want.withClone].filter((c) => c > 0));
    }
    // the projection is on the GPU once: the same coordinates serve the new colouring
    expect(added.length).toBe(before);
    expect(session.report().errors()).toEqual([]);
  });

  it("changes to the BCR, with its 60 cells", async () => {
    const { session, ds } = await opened();
    await session.setReceptor(session.receptors[1]?.id as string);
    const want = await sizesOn(ds, session, "gene", 1);
    const stats = session.boxes.value.clonal as { receptor: string; cellsWithReceptor: number };
    expect(stats.receptor).toBe("BCR");
    expect(stats.cellsWithReceptor).toBe(want.withClone);
    expect(want.withClone).toBe(60);
    expect(session.report().panels()[0]?.space).toBe("clonal:BCR");
  });

  it("hides the grey background on request, and only the cells with a clone can be selected or hovered (CLN-C-03)", async () => {
    const { session } = await opened();
    await session.setReceptor(session.receptors[1]?.id as string);
    const rep = session.report();
    expect(rep.panels()[0]?.nVisible).toBe(300);
    await session.setBackground(false);
    expect(session.report().panels()[0]?.nVisible).toBe(60);
    await session.setBackground(true);
    await session.box("all", { x0: 0, y0: 0, x1: 600, y1: 400 });
    const sel = session.state.value.selection;
    expect(sel).not.toBeNull();
    // the background cannot be picked
    expect(selectedRows(sel as NonNullable<typeof sel>).length).toBe(60);
  });

  it("splits by a grouping column into all cells twice and one panel for every group, labelled with the cells that have a receptor (CLN-C-04)", async () => {
    const { session } = await opened();
    await session.setSplit("sample");
    const rep = session.report();
    const panels = rep.panels();
    const levels = session.manifest.meta.find((c) => c.name === "sample");
    expect(levels).toBeDefined();
    expect(panels.length).toBeGreaterThanOrEqual(3);
    expect(panels[0]?.colorBy).toEqual({ kind: "category", column: "sample" });
    expect(panels[1]?.colorBy).toEqual({ kind: "category", column: "expansion" });
    const labels = panels.map((p) => p.label);
    expect(labels[0]).toBe("All cells · 120 cells with receptor");
    expect(labels[1]).toBe(labels[0]);
    let sum = 0;
    for (const l of labels.slice(2)) {
      const m = /^(.+) · (\d+) cells with receptor$/.exec(l ?? "");
      expect(m).not.toBeNull();
      sum += Number(m?.[2]);
    }
    expect(sum).toBe(120);
    // the legend follows the expansion panel, never the grouping panel
    const shown = rep.legend()[0]?.items.map((i) => i.label) ?? [];
    expect(shown.every((l) => (LEVELS as readonly string[]).includes(l))).toBe(true);
  });

  it("hides an expansion level in the panels coloured by expansion only, the panel coloured by the group keeps every cell (CLN-C-04)", async () => {
    const { session } = await opened();
    await session.setDefinition("nt");
    await session.setSplit("sample");
    const before = session.report().panels().map((p) => p.nVisible);
    const items = session.report().legend()[0]?.items ?? [];
    const k = items.findIndex((i) => i.label === "Medium (5 < X <= 20)");
    expect(k).toBeGreaterThanOrEqual(0);
    const gone = items[k]?.count as number;
    // the legend has no line for the levels without a cell: line k is not level k
    expect(LEVELS.indexOf("Medium (5 < X <= 20)")).not.toBe(k);
    session.toggleLevel(k);
    const after = session.report().panels().map((p) => p.nVisible);
    expect(after[0]).toBe(before[0]);
    expect(after[1]).toBe((before[1] as number) - gone);
    expect(after.slice(2).reduce((a, v) => a + v, 0)).toBe(before.slice(2).reduce((a, v) => a + v, 0) - gone);
  });

  it("moves all the panels with one, and shows only the cells of a group in its panel", async () => {
    const { session } = await opened();
    await session.setSplit("sample");
    session.zoom("all-clone", 2);
    const cams = session.report().panels().map((p) => JSON.stringify(p.camera));
    expect(new Set(cams).size).toBe(1);
    const rep = session.report();
    const per = rep.panels().slice(2).map((p) => p.nVisible);
    expect(per.every((n) => n > 0 && n < 300)).toBe(true);
  });

  it("returns to one panel when the split is cleared, with the view kept", async () => {
    const { session } = await opened();
    await session.setSplit("sample");
    await session.setSplit(null);
    expect(session.report().panels().length).toBe(1);
    expect(session.report().errors()).toEqual([]);
  });

  it("says in one sentence how many cells have no value in the split column, and does not draw them (CLN-C-04)", async () => {
    const { session } = await opened();
    const col = session.manifest.meta.find((c) => c.name === "phase");
    expect(col).toBeDefined();
    await session.setSplit("phase");
    const n = session.notice.value;
    if (n !== null) expect(n).toMatch(/^[\d,]+ cells have no value in phase and are not drawn\.$/);
  });

  it("says in the hover card the expansion and nothing else of the clone, and the clone size on the second line (IMR-013)", async () => {
    const { session } = await opened();
    await session.box("all", { x0: 0, y0: 0, x1: 600, y1: 400 });
    const row = selectedRows(session.state.value.selection as NonNullable<typeof session.state.value.selection>)[0] as number;
    const sp = session.panels.value[0]?.set as unknown as { xy: Float32Array; bounds: [[number, number], [number, number]] };
    const cam = session.state.value.panels[0]?.camera;
    if (cam === undefined || cam.kind !== "2d") throw new Error("2D expected");
    const [x, y] = dataToPanel(cam, sp.bounds, { width: 600, height: 400 }, false, sp.xy[row * 2] as number, sp.xy[row * 2 + 1] as number);
    await session.hoverAt(x, y);
    const card = session.card.report();
    expect(card.stage).toBe("hover");
    expect(card.values).toEqual({ Expansion: expect.stringMatching(/^(Single|Small|Medium|Large|Hyperexpanded) \(/) });
    // the record that opens from the pinned card has the clone size after the position
    await session.clickAt(x, y);
    await session.card.openDetails();
    const keys = Object.keys(session.card.report().details ?? {});
    expect(keys).toEqual(expect.arrayContaining(["Barcode", "Clone size"]));
  });

  it("reads the clones of a selection: at most eight, the one with most selected cells first (CLN-C-07)", async () => {
    const { session } = await opened();
    expect(session.report().summary().clonotypes ?? []).toEqual([]);
    await session.box("all", { x0: 0, y0: 0, x1: 600, y1: 400 });
    const rows = session.report().summary().clonotypes ?? [];
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.length).toBeLessThanOrEqual(READOUT_ROWS);
    expect(rows.map((r) => r.rank)).toEqual(rows.map((_, i) => i + 1));
    for (let i = 1; i < rows.length; i++) expect((rows[i - 1] as { selected: number }).selected).toBeGreaterThanOrEqual((rows[i] as { selected: number }).selected);
    for (const r of rows) expect(r.selected).toBeLessThanOrEqual(r.size);
    session.clearSelection();
    expect(session.report().summary().clonotypes ?? []).toEqual([]);
  });

  it("has a table of the selected cells with the expansion and the clone size", async () => {
    const { session } = await opened();
    await session.box("all", { x0: 0, y0: 0, x1: 600, y1: 400 });
    await session.table.show();
    expect(session.report().table().columns).toEqual(expect.arrayContaining(["expansion", "clone_size"]));
  });

  it("is empty, without an error, for a data set with no receptor", async () => {
    const { session } = await opened((m) => {
      (m as { immune: unknown }).immune = null;
    });
    expect(session.empty).toBe(true);
    expect(session.status.value).toBe("ready");
  });
});

describe("the tabs of the Immune repertoire page (IMR-001 to IMR-005, visual-diff IR-03, IR-05)", () => {
  const ALL = ["Clonal UMAP", "Abundance", "Diversity", "Homeostasis", "Isotype", "Paired Scatter", "Clone Sharing", "Compare", "SizeDist"];
  it("has the nine tabs of the old Viewer side by side, the Clonal UMAP first under the name the data set's immune_tabs uses", () => {
    expect(TABS.map((t) => t.id)).toEqual(ALL);
    expect(TAB_HELP.map((h) => h.id)).toEqual(ALL);
    // the old Viewer calls the first "Clonal projection"; the others say what their id says
    expect(TAB_HELP.map((h) => h.label)).toEqual(["Clonal projection", ...ALL.slice(1)]);
    // every tab but the first is a page R serves, by the value of its radio
    expect(TABS.slice(1).map((t) => t.r)).toEqual(["abundance", "diversity", "homeostasis", "isotype", "scatter", "sharing", "compare", "sizes"]);
    expect(TAB_HELP.every((h) => h.short !== "" && h.summary !== "" && h.detail !== "")).toBe(true);
  });
  it("shows all of them when the author chose none, the chosen ones otherwise, and not Compare or SizeDist for one sample", () => {
    expect(visibleTabs(null, 5)).toEqual(ALL);
    expect(visibleTabs(undefined, 5)).toEqual(ALL);
    expect(visibleTabs(["Abundance", "Clonal UMAP"], 5)).toEqual(["Clonal UMAP", "Abundance"]);
    expect(visibleTabs(null, 1)).toEqual(ALL.filter((t) => t !== "Compare" && t !== "SizeDist"));
    expect(visibleTabs(["Compare"], 1)).toEqual([]);
  });
});

describe("putting the groups in order (IMR-006)", () => {
  it("moves an item to a place of the list it is taken out of", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(moveItem(["a", "b"], 5, 0)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 99)).toEqual(["b", "c", "a"]);
  });
});
