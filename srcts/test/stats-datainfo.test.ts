// ST-01: the Data info page's numbers (DIN-001 to DIN-008), from the sample and
// against the numeric reference of the old implementation (S-09).
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { loadLevels } from "../src/pages/projection/data";
import { annotationColumns, cardsOf, categoricalOf, composeColumn, describe as describeSet, exploreLinks, isCount, organismLabel, sampleColumn } from "../src/pages/stats/datainfo/overview";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { referenceOf, sampleDataset } from "./helpers/stats";

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let tiny: Dataset;
let manifest: Manifest;
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  tiny = catalog.select("tiny");
  manifest = await tiny.manifest();
}, 60_000);
afterAll(async () => {
  store.close();
  factory.cleanup();
  await server.close();
});

const compose = async (m: Manifest, ds: Dataset, name: string) => composeColumn(categoricalOf(m, name)!, (await loadLevels(ds, m, name)).levels, m.n_cells);

describe("the header (DIN-001, DIN-007)", () => {
  it("names the organism of the two known kinds and leaves others as they are", () => {
    expect(organismLabel("hg")).toBe("Human");
    expect(organismLabel("mm")).toBe("Mouse");
    expect(organismLabel("zebrafish")).toBe("zebrafish");
    expect(organismLabel(null)).toBeNull();
    expect(organismLabel("  ")).toBeNull();
  });

  it("gives what the data set says of itself, and nothing for what it does not say", () => {
    const d = describeSet(manifest);
    expect(d).toMatchObject({ name: "tiny", description: "Fixed sample of the protocol tests", organism: "human", date: "2026-12-11", source: "synthetic" });
    const bare = { ...manifest, dataset: { ...manifest.dataset, description: null, source: " ", date_of_analysis: null } } as Manifest;
    expect(describeSet(bare)).toMatchObject({ description: null, source: null, date: null });
  });
});

describe("the cards (DIN-002)", () => {
  it("count the cells, the genes of the first feature space, the samples and the spatial views", async () => {
    const sample = await compose(manifest, tiny, sampleColumn(manifest)!);
    expect(cardsOf(manifest, sample)).toEqual([
      { label: "Cells", value: 300 },
      { label: "Genes", value: 120 },
      { label: "Samples", value: 3 },
      { label: "Spatial views", value: 2 },
    ]);
  });

  it("leave out a number that is not a count, and count only the levels that have cells", () => {
    expect([Number.NaN, Infinity, -1, null, undefined].some((v) => isCount(v))).toBe(false);
    expect(isCount(0)).toBe(true);
    const m = { ...manifest, expression: [], spatial: null } as unknown as Manifest;
    expect(cardsOf(m, null).map((c) => c.label)).toEqual(["Cells"]);
    const column = { ...categoricalOf(manifest, "sample")!, counts: [100, 0, 200] };
    const c = composeColumn(column, ["a", "b", "c"], 300)!;
    expect(c.shares.map((s) => s.label)).toEqual(["c", "a"]);
  });
});

describe("the compositions (DIN-003, DIN-004)", () => {
  it("lists the levels with cells, largest first, and says how many cells have no annotation", () => {
    const column = { ...categoricalOf(manifest, "sample")!, counts: [50, 100, 100, 20], na_level: 3 };
    const c = composeColumn(column, ["b", "a", "c", "N/A"], 300)!;
    // equal counts by name, the missing-value level and its cells are not a bar
    expect(c.shares.map((s) => [s.label, s.count])).toEqual([["a", 100], ["c", 100], ["b", 50]]);
    expect(c.total).toBe(250);
    expect(c.missing).toBe(50);
    expect(c.shares.map((s) => Math.round(s.percent * 10) / 10)).toEqual([40, 40, 20]);
    expect(c.shares[0]?.level).toBe(1);
  });

  it("have no bar for a column without any usable level, and treat a blank level as missing", () => {
    const column = { ...categoricalOf(manifest, "sample")!, counts: [10, 0], na_level: null };
    expect(composeColumn(column, [" ", "x"], 10)).toBeNull();
    const two = { ...column, counts: [10, 5] };
    const c = composeColumn(two, [" ", "x"], 15)!;
    expect(c).toMatchObject({ total: 5, missing: 10 });
  });

  it("take the sample column from the data set, else a column called sample, and offer the other groups as annotations", () => {
    expect(sampleColumn(manifest)).toBe("sample");
    expect(sampleColumn({ ...manifest, sample_column: "batch" } as Manifest)).toBe("batch");
    expect(sampleColumn({ ...manifest, sample_column: "nope" } as Manifest)).toBe("sample");
    expect(sampleColumn({ ...manifest, meta: manifest.meta.filter((c) => c.name !== "sample") } as Manifest)).toBeNull();
    expect(annotationColumns(manifest)).toEqual(["cluster", "cell_type", "phase"]);
  });

  it("add up to the cells of the column: the bars and the cells left out", async () => {
    for (const name of ["sample", "cluster", "cell_type", "phase"]) {
      const c = (await compose(manifest, tiny, name))!;
      expect(c.shares.reduce((a, s) => a + s.count, 0) + c.missing).toBe(300);
      expect(c.shares.reduce((a, s) => a + s.percent, 0)).toBeCloseTo(100, 9);
    }
  });
});

describe("the links (DIN-006)", () => {
  const visible = [
    { id: "data_info", label: "Data info" },
    { id: "projection", label: "Projection" },
    { id: "groups", label: "Groups" },
    { id: "gene_expression", label: "Gene expression" },
    { id: "marker_genes", label: "Marker genes" },
    { id: "color_management", label: "Colour management" },
    { id: "about", label: "About" },
  ];

  it("offer the visible data pages, the projection page with the names of the projections", () => {
    const links = exploreLinks(manifest, visible);
    expect(links.map((l) => l.page)).toEqual(["projection", "groups", "gene_expression", "marker_genes"]);
    expect(links[0]?.detail).toBe(manifest.projections.map((p) => p.name).join(" · "));
    expect(links.every((l) => l.detail !== "")).toBe(true);
  });

  it("offer Groups only when there is something to compare", () => {
    const none = { ...manifest, sample_column: null, groups: { ...manifest.groups, columns: [] }, meta: manifest.meta.filter((c) => c.name !== "sample") } as Manifest;
    expect(exploreLinks(none, visible).map((l) => l.page)).not.toContain("groups");
  });
});

// the numbers of the old implementation: cells, genes, and the levels of each group
const NAMES = ["tcell", "ms", "eae", "allen", "cosmx", "xenium-prime", "visium-breast", "visium-dlpfc", "visium-mouse_brain", "visium-prostate", "1m"];
describe.each(NAMES)("%s against the reference (S-09)", (name) => {
  const folder = sampleDataset(name);
  it.skipIf(folder === null)("has the cells, the genes and the levels of the groups the old page showed", async () => {
    const ref = referenceOf(name, "data-info") as { n_cells: number; n_genes: number; groups: Record<string, number> };
    const srv = await startServer(path.resolve(folder as string));
    try {
      const catalog = new Catalog(store);
      catalog.setEntries([{ key: name, label: name, fingerprint: "cnx1-bbbb", base_url: `${srv.url}/${name}.cnx` }]);
      const ds = catalog.select(name);
      const m = await ds.manifest();
      expect(m.n_cells).toBe(ref.n_cells);
      // a gene panel that is a subset of the old one (a Xenium and a Visium object are exported with their own features)
      expect(m.expression[0]?.n_genes).toBe(ref.n_genes);
      let compared = 0;
      for (const [group, n] of Object.entries(ref.groups)) {
        const c = categoricalOf(m, group);
        if (c === undefined) continue;
        const { levels } = await loadLevels(ds, m, group);
        expect(levels.length, group).toBe(n);
        compared++;
      }
      expect(compared, "at least one group of the reference is in the data set").toBeGreaterThan(0);
    } finally {
      await srv.close();
    }
  }, 60_000);
});
