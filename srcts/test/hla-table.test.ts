// HLA-020 to HLA-022 (ST-12): the rows of the Network data table. The numbers of the motif of every node are held to
// the old package's own numbering (tests/specialist-fixtures/network-table-reference.json, made by
// make-network-table.R from `hla_finalize_motif_graph()`), the rows to the node table and the cells the data set
// keeps, and the selection that the Motif Network leaves for the table to the session that made it.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { DEFAULT_TOKENS } from "@cnx/ui";
import type { Manifest } from "@cnx/protocol";
import { ColumnReader } from "../src/pages/projection/columnreader";
import { loadNetwork } from "../src/pages/hla/data";
import type { Network, OkChain } from "../src/pages/hla/data";
import { HlaLink } from "../src/pages/hla/link";
import { arrange, cellTable, clusterNumbers, csvName, lineageContext, markMixed, nodeTable, toCsv, typesOf, unitWords } from "../src/pages/hla/nettable";
import type { NetTable } from "../src/pages/hla/nettable";
import { nodesOf } from "../src/pages/hla/networktable";
import { NetworkSession } from "../src/pages/hla/session";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import { componentSizes, viewOf } from "../src/pages/hla/view";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

const FIXTURES = path.resolve(import.meta.dirname, "..", "..", "tests", "specialist-fixtures");
interface Reference {
  chains: Record<string, { node_id: string[]; views: Array<{ min: number; unconnected: boolean; cluster: number[] }> }>;
}
const REFERENCE = path.join(FIXTURES, "network-table-reference.json");
const COUNTS = path.join(FIXTURES, "motif-reference.json");
const reference = JSON.parse(readFileSync(REFERENCE, "utf8")) as Reference;

describe("what a node says of a column", () => {
  it("reads the number of types from the distribution text", () => {
    expect(typesOf("1 type: A (5)")).toBe(1);
    expect(typesOf("2 types: A (5), B (2)")).toBe(2);
    expect(typesOf("")).toBe(1);
  });

  it("is the value for a node with one, the distribution itself for a node with more (the mode alone would hide the mixture)", () => {
    expect(markMixed("A", "1 type: A (7)")).toBe("A");
    expect(markMixed("A", "2 types: A (5), B (2)")).toBe("2 types: A (5), B (2)");
    expect(markMixed("A", undefined)).toBe("A");
  });

  it("reads a lineage label as the package does (CD8 is Class I, CD4 and Treg Class II, anything else Unknown)", () => {
    const labels: Array<[string, string]> = [
      ["CD8 T", "Class I"],
      ["cd8+", "Class I"],
      ["T_CD8", "Class I"],
      ["CD4 T", "Class II"],
      ["Treg", "Class II"],
      ["CD4 CD8", "Class I"],
      ["NK", "Unknown"],
      ["", "Unknown"],
    ];
    for (const [label, want] of labels) expect(lineageContext(label)).toBe(want);
    // a letter before CD8 makes it part of another word, which the package does not count
    expect(lineageContext("xCD8")).toBe("Unknown");
  });

  it("names the unit of a row after the data set (HLA-037)", () => {
    expect(unitWords({ observation_unit: "cell" })).toEqual({ singular: "cell", plural: "cells" });
    expect(unitWords({ observation_unit: "analysis_unit" })).toEqual({ singular: "analysis unit", plural: "analysis units" });
  });
});

describe("the numbers of the motifs of a view", () => {
  it("count the components that are shown from 1, in the order of their first node", () => {
    const comp = Uint32Array.from([0, 1, 0, 2, 1, 3]);
    const shown = Uint8Array.from([1, 1, 1, 0, 1, 1]);
    expect(Array.from(clusterNumbers(comp, shown))).toEqual([1, 2, 1, 0, 2, 3]);
  });
});

describe("the rows of a table", () => {
  const table: NetTable = {
    grain: "node",
    columns: ["CDR3", "cells", "samples"],
    numeric: [false, true, false],
    samples: 2,
    rows: 4,
    text: (c, r) => [["CASS", "5", "s1,s2"], ["CAST", "10", "s1"], ["CASQ", "", "s2"], ['C"A,S', "2", "s1,s3"]][r]?.[c] ?? "",
  };

  it("keep what every filter finds in the cell, in any case, and sort numbers as numbers", () => {
    expect(Array.from(arrange(table, ["", "", ""], null))).toEqual([0, 1, 2, 3]);
    expect(Array.from(arrange(table, ["cas", "", "S2"], null))).toEqual([0, 2]);
    expect(Array.from(arrange(table, ["", "", ""], { column: 1, descending: false }))).toEqual([2, 3, 0, 1]);
    expect(Array.from(arrange(table, ["", "", ""], { column: 1, descending: true }))).toEqual([1, 0, 3, 2]);
    expect(Array.from(arrange(table, ["", "", ""], { column: 0, descending: false }))).toEqual([3, 2, 0, 1]);
  });

  it("are a CSV file of the full text, empty where the cell is, with the quotes where they are needed (HLA-022)", () => {
    expect(toCsv(table, [0, 3])).toBe('CDR3,cells,samples\nCASS,5,"s1,s2"\n"C""A,S",2,"s1,s3"\n');
    expect(toCsv(table, [2])).toBe("CDR3,cells,samples\nCASQ,,s2\n");
    expect(toCsv(table, [])).toBe("CDR3,cells,samples\n");
    expect(csvName("node")).toBe("hla_network_node.csv");
    expect(csvName("cell")).toBe("hla_network_cell.csv");
  });
});

let sample: Server;
let fixtures: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const pickersOpen: Picker[] = [];
beforeAll(async () => {
  sample = await startServer();
  fixtures = await startServer(FIXTURES);
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  pickersOpen.forEach((p) => p.close());
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await sample.close();
  await fixtures.close();
});

async function open(on: "tiny" | "motif"): Promise<{ ds: Dataset; manifest: Manifest }> {
  const catalog = new Catalog(store);
  const root = on === "tiny" ? sample : fixtures;
  catalog.setEntries([{ key: on, label: on, fingerprint: "cnx1-aaaa", base_url: `${root.url}/${on === "tiny" ? "tiny.cnx" : "fixture-motif.cnx"}` }]);
  const ds = catalog.select(on);
  return { ds, manifest: await ds.manifest() };
}

const okChains = (m: Manifest): OkChain[] => (m.hla?.chains ?? []).filter((c): c is OkChain => c.status === "ok");

/** The columns of the data set as text, from the files. */
function cellColumns(ds: Dataset, m: Manifest) {
  const reader = new ColumnReader(ds, m);
  return { has: (name: string) => m.meta.some((c) => c.name === name), text: (name: string) => reader.text(name) };
}

const column = (t: NetTable, name: string): string[] => {
  const c = t.columns.indexOf(name);
  return Array.from({ length: t.rows }, (_, r) => t.text(c, r));
};

describe("the motif of every node, against hla_finalize_motif_graph() on the stored network (HLA-020)", () => {
  it("has the number the old package gives it in every view of the fixture, for both chains", async () => {
    const { ds, manifest } = await open("motif");
    let compared = 0;
    for (const chain of okChains(manifest)) {
      const ref = reference.chains[chain.chain];
      if (ref === undefined) throw new Error(`no reference for ${chain.chain}`);
      const net = await loadNetwork(ds, chain);
      expect(Array.from(net.table.get("node_id") ?? [])).toEqual(ref.node_id);
      const size = componentSizes(net.comp);
      for (const v of ref.views) {
        const shown = viewOf(net, size, v.min, v.unconnected).shown;
        expect([chain.chain, v.min, v.unconnected, Array.from(clusterNumbers(net.comp, shown))]).toEqual([chain.chain, v.min, v.unconnected, v.cluster]);
        compared++;
      }
    }
    expect(compared).toBe(36);
  });

  it("is the number the writer stored for the view the file opens with", async () => {
    const { ds, manifest } = await open("motif");
    for (const chain of okChains(manifest)) {
      const net = await loadNetwork(ds, chain);
      const shown = viewOf(net, componentSizes(net.comp), chain.default_min_nodes, false).shown;
      const mine = clusterNumbers(net.comp, shown);
      expect(Array.from(mine, (v) => (v === 0 ? -1 : v))).toEqual(Array.from(net.cluster));
    }
  });
});

describe("the node grain on the sample (6 TRB nodes, 3 edges, 3 components)", () => {
  async function tiny(min: number, unconnected: boolean, selected: number[] | null = null): Promise<{ net: Network; t: NetTable; m: Manifest }> {
    const { ds, manifest } = await open("tiny");
    const chain = okChains(manifest).find((c) => c.chain === "TRB") as OkChain;
    const net = await loadNetwork(ds, chain);
    const { nodes, clusters } = nodesOf(net, min, unconnected, selected);
    return { net, m: manifest, t: nodeTable(net, manifest.hla as NonNullable<Manifest["hla"]>, nodes, clusters) };
  }

  it("has one row for each node of the view, and the columns of the old table that the data set has", async () => {
    const { t } = await tiny(2, false);
    expect(t.rows).toBe(5);
    expect(t.columns).toEqual(["CDR3", "V", "J", "cells", "motif cluster", "cell_type", "samples", "sample origin"]);
    expect(t.samples).toBe(6);
    expect(t.numeric).toEqual([false, false, false, true, true, false, false, false]);
    expect((await tiny(2, true)).t.rows).toBe(6);
    expect((await tiny(3, false)).t.rows).toBe(3);
    expect((await tiny(10, false)).t.rows).toBe(0);
  });

  it("says what the node table says of each node, and the motif number of the node in the view", async () => {
    const { net, t } = await tiny(2, true);
    const cdr3 = net.table.get("cdr3") as string[];
    expect(column(t, "CDR3")).toEqual(cdr3);
    expect(column(t, "cells")).toEqual(Array.from(net.count, String));
    expect(column(t, "samples")).toEqual(net.table.get("samples_all"));
    expect(column(t, "sample origin")).toEqual(net.table.get("sample_origin"));
    const clusters = column(t, "motif cluster").map(Number);
    // two motifs and one node alone: the numbers are 1, 2, 3 in the order of the first node of each
    expect(new Set(clusters).size).toBe(3);
    expect(Math.min(...clusters)).toBe(1);
  });

  it("lists only the selected nodes when some are", async () => {
    const { t } = await tiny(2, true, [1, 4]);
    expect(t.rows).toBe(2);
    expect(await tiny(2, false, [])).toMatchObject({ t: { rows: 0 } });
  });
});

describe("both grains on the fixture (4,000 cells, a lineage column)", () => {
  async function fixture(chainName: string, min: number, unconnected: boolean): Promise<{ net: Network; node: NetTable; cell: NetTable; hla: NonNullable<Manifest["hla"]> }> {
    const { ds, manifest } = await open("motif");
    const hla = manifest.hla as NonNullable<Manifest["hla"]>;
    const chain = okChains(manifest).find((c) => c.chain === chainName) as OkChain;
    const net = await loadNetwork(ds, chain);
    const { nodes, clusters } = nodesOf(net, min, unconnected, null);
    return { net, hla, node: nodeTable(net, hla, nodes, clusters), cell: await cellTable(net, hla, nodes, cellColumns(ds, manifest)) };
  }

  it("has as many node rows as the reference has nodes in the view, and a cell row for each cell of those nodes", async () => {
    const ref = JSON.parse(readFileSync(COUNTS, "utf8")) as { chains: Record<string, { views: Array<{ min: number; unconnected: boolean; nodes: number }> }> };
    for (const v of ref.chains.TRB?.views ?? []) {
      if (v.min !== 2 && v.min !== 4 && v.min !== 10) continue;
      const { net, node, cell } = await fixture("TRB", v.min, v.unconnected);
      expect(node.rows).toBe(v.nodes);
      // each cell of this fixture has one TRB chain, so a node holds as many cells as it is seen
      const seen = column(node, "cells").reduce((a, b) => a + Number(b), 0);
      expect(cell.rows).toBe(seen);
      expect(net.n).toBeGreaterThan(0);
    }
  });

  it("gives each cell its own sample and its own lineage and MHC class, the node's CDR3 and its V gene", async () => {
    const { net, node, cell, hla } = await fixture("TRB", 4, false);
    expect(hla.lineage_column).toBe("cell_type");
    expect(cell.columns).toEqual(["sample", "CDR3", "V", "J", "MHC context", "cell_type"]);
    expect(node.columns.slice(0, 7)).toEqual(["CDR3", "V", "J", "cells", "motif cluster", "MHC context", "cell_type"]);
    // the cells of the fixture: the sample goes by thirds, the lineage by the cell number
    const types = ["CD8 T", "CD4 T", "NK"];
    const klass = ["Class I", "Class II", "Unknown"];
    const nodes = nodesOf(net, 4, false, null).nodes;
    let r = 0;
    for (const i of nodes) {
      for (let k = net.start[i] as number; k < (net.start[i + 1] as number); k++, r++) {
        const row = net.rows[k] as number;
        expect(cell.text(0, r)).toBe(["s1", "s2", "s3"][Math.floor(row / Math.ceil(4000 / 3))]);
        expect(cell.text(1, r)).toBe((net.table.get("cdr3") as string[])[i]);
        expect(cell.text(4, r)).toBe(klass[row % 3]);
        expect(cell.text(5, r)).toBe(types[row % 3]);
      }
    }
    expect(r).toBe(cell.rows);
  });

  it("marks a node with several values in an annotation with the distribution", async () => {
    const { net, node } = await fixture("TRB", 2, true);
    const dist = net.table.get("cell_type_dist") as string[];
    const kinds = new Set(dist.map(typesOf));
    expect(kinds.has(1) && [...kinds].some((n) => n > 1)).toBe(true);
    const shown = column(node, "cell_type");
    const nodes = nodesOf(net, 2, true, null).nodes;
    for (let r = 0; r < node.rows; r++) {
      const i = nodes[r] as number;
      expect(shown[r]).toBe(typesOf(dist[i] as string) > 1 ? dist[i] : (net.table.get("cell_type") as string[])[i]);
    }
  });
});

describe("the nodes the Motif Network leaves selected for the table (HLA-021)", () => {
  const port: ScatterRenderer = {
    addSpace: () => undefined,
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: () => undefined,
    removePanel: () => undefined,
    invalidate: () => undefined,
  };
  async function session(link: HlaLink): Promise<NetworkSession> {
    const { ds, manifest } = await open("tiny");
    const picker = createPicker(pickers.create());
    pickersOpen.push(picker);
    const s = new NetworkSession(ds, manifest, port, picker, DEFAULT_TOKENS, link);
    s.resize({ width: 600, height: 400 });
    await s.open();
    return s;
  }

  it("go to the link when they are selected, and the next session of the page finds them selected again", async () => {
    const link = new HlaLink();
    const first = await session(link);
    expect(link.selected.value).toBeNull();
    await first.box("network", { x0: 0, y0: 0, x1: 600, y1: 400 });
    const nodes = first.selectedNodes();
    expect(nodes.length).toBe(5);
    expect(link.selected.value).toEqual({ chain: "001", nodes });
    first.setMinSize(3);
    expect(link.selected.value?.nodes.length).toBe(3);
    first.dispose();
    // the page was left and is opened again: the chain, the setting and the selection are as they were
    const second = await session(link);
    expect(second.current()?.chain).toBe("TRB");
    expect(second.minSize.value).toBe(3);
    expect(second.selectedNodes()).toEqual(link.selected.value?.nodes);
    expect(second.selected.value).toBe(3);
    second.clearSelection();
    expect(link.selected.value).toBeNull();
    second.dispose();
  });

  it("start again with another chain (HLA-002)", async () => {
    const link = new HlaLink();
    const s = await session(link);
    await s.box("network", { x0: 0, y0: 0, x1: 600, y1: 400 });
    expect(link.selected.value).not.toBeNull();
    await s.choose("000");
    expect(link.selected.value).toBeNull();
    expect(link.chain.value).toBe("000");
    s.dispose();
  });
});
