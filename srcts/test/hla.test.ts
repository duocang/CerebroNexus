// HLA-002 to HLA-006, HLA-010 to HLA-018, HLA-037: the numbers behind the Motif network (which nodes and edges a
// smallest motif size leaves, how large a node is drawn) and the session on the sample, whose TRB network has 6
// nodes, 3 edges and 3 components; then the counts of the synthetic fixture against the reference made from its
// sequences alone (tests/specialist-fixtures/make-motif.R).
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { selectedRows } from "@cnx/state";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { distinctColors, MHC, MOTIF, ORIGIN } from "../src/pages/hla/colouring";
import { defaultChain, parseTable, whyNoNetwork } from "../src/pages/hla/data";
import type { Chain, Network } from "../src/pages/hla/data";
import { AUTO_LEGEND_MOTIFS, NetworkSession, NO_MOTIFS, tooMany } from "../src/pages/hla/session";
import { clampScale, componentSizes, MAX_DRAWN, nodeDiameter, viewOf } from "../src/pages/hla/view";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import { TABS } from "../src/pages/hla/hlapage";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

const HERE = import.meta.dirname;
const FIXTURES = path.resolve(HERE, "..", "..", "tests", "specialist-fixtures");
const REFERENCE = path.resolve(FIXTURES, "motif-reference.json");

/** A network of nodes 0 to 5: a path 0-1-2, a pair 3-4, and 5 alone. */
function handmade(): Network {
  return {
    n: 6,
    xy: new Float32Array(12),
    count: Uint32Array.from([1, 2, 3, 30, 1, 1]),
    comp: Uint32Array.from([0, 0, 0, 1, 1, 2]),
    cluster: Int32Array.from([1, 1, 1, 2, 2, -1]),
    edges: Uint32Array.from([0, 1, 1, 2, 3, 4]),
    start: Uint32Array.from([0, 1, 2, 3, 4, 5, 6]),
    rows: Uint32Array.from([0, 1, 2, 3, 4, 5]),
    table: new Map(),
  };
}

describe("the part of the network that is drawn (HLA-004, HLA-005)", () => {
  const net = handmade();
  const size = componentSizes(net.comp);

  it("knows the size of the component of every node", () => {
    expect(Array.from(size)).toEqual([3, 3, 3, 2, 2, 1]);
  });

  it("keeps the components of the smallest motif size or more, and the nodes alone only when asked", () => {
    const at = (min: number, alone: boolean) => {
      const v = viewOf(net, size, min, alone);
      return [v.nodes, v.edges, v.motifs, v.unconnected];
    };
    expect(at(2, false)).toEqual([5, 3, 2, 0]);
    expect(at(2, true)).toEqual([6, 3, 2, 1]);
    expect(at(3, false)).toEqual([3, 2, 1, 0]);
    expect(at(4, false)).toEqual([0, 0, 0, 0]);
    // the nodes alone do not depend on the size
    expect(at(10, true)).toEqual([1, 0, 0, 1]);
  });

  it("gives the segments of the edges that are drawn", () => {
    const v = viewOf(net, size, 3, false);
    expect(Array.from(v.segments)).toEqual([0, 1, 1, 2]);
    expect(Array.from(v.shown)).toEqual([1, 1, 1, 0, 0, 0]);
  });
});

describe("the size of a node (HLA-015)", () => {
  it("has an area proportional to the observations up to a cap, and the cap is 25", () => {
    expect(nodeDiameter(1)).toBeCloseTo(16, 10);
    expect(nodeDiameter(4)).toBeCloseTo(32, 10);
    expect(nodeDiameter(9) ** 2 / nodeDiameter(1) ** 2).toBeCloseTo(9, 10);
    expect(nodeDiameter(25)).toBeCloseTo(80, 10);
    expect(nodeDiameter(26)).toBeCloseTo(80, 10);
    expect(nodeDiameter(10000)).toBeCloseTo(80, 10);
    // a count below 1 is drawn as one
    expect(nodeDiameter(0)).toBe(nodeDiameter(1));
  });

  it("scales between 0.3 and 2.5, and takes nonsense as 1", () => {
    expect([0.1, 1, 9, Number.NaN, -3].map(clampScale)).toEqual([0.3, 1, 2.5, 1, 1]);
  });
});

describe("the node table", () => {
  it("is read column by column, with an empty text where a cell is empty", () => {
    const t = parseTable(["a\tb\tc", "1\t\t3", "4\t5\t6"], 2);
    expect(t.get("a")).toEqual(["1", "4"]);
    expect(t.get("b")).toEqual(["", "5"]);
    expect(t.get("c")).toEqual(["3", "6"]);
  });

  it("says why a chain has no network", () => {
    const guard = { chain: "TRB", status: "guard", message: "a length bin has more than 2,500 CDR3s" } as unknown as Chain;
    const empty = { chain: "TRA", status: "empty", message: null } as unknown as Chain;
    expect(whyNoNetwork(guard)).toBe("a length bin has more than 2,500 CDR3s");
    expect(whyNoNetwork(empty)).toBe("No TRA cells with a complete V / J / CDR3 to build a network.");
    expect(whyNoNetwork({ status: "ok" } as unknown as Chain)).toBeNull();
  });

  it("opens on the TRB chain, else the first", () => {
    const c = (chain: string) => ({ chain }) as unknown as Chain;
    expect(defaultChain([c("TRA"), c("TRB")])?.chain).toBe("TRB");
    expect(defaultChain([c("TRD"), c("TRA")])?.chain).toBe("TRD");
    expect(defaultChain([])).toBeUndefined();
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

async function opened(on: "tiny" | "motif", tweak?: (m: { hla: { chains: unknown[] } | null }) => void): Promise<NetworkSession> {
  const catalog = new Catalog(store);
  const root = on === "tiny" ? sample : fixtures;
  catalog.setEntries([{ key: on, label: on, fingerprint: "cnx1-aaaa", base_url: `${root.url}/${on === "tiny" ? "tiny.cnx" : "fixture-motif.cnx"}` }]);
  const ds = catalog.select(on);
  const port: ScatterRenderer = {
    addSpace: () => undefined,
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
  if (tweak !== undefined) tweak(manifest as unknown as { hla: { chains: unknown[] } | null });
  const session = new NetworkSession(ds, manifest, port, picker, DEFAULT_TOKENS);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return session;
}

describe("the session on the sample (6 TRB nodes, 3 edges, 3 components)", () => {
  it("opens on TRB with the smallest motif size the writer chose, and draws the nodes of the components of two or more", async () => {
    const s = await opened("tiny");
    expect(s.empty).toBe(false);
    expect(s.status.value).toBe("ready");
    expect(s.current()?.chain).toBe("TRB");
    expect(s.minSize.value).toBe(2);
    const rep = s.report();
    const p = rep.panels()[0];
    expect(p?.nPoints).toBe(6);
    expect(p?.nVisible).toBe(5);
    expect(p?.lines?.segments).toBe(3);
    expect(p?.space).toBe("network:TRB");
    expect(s.counts.value).toEqual({ nodes: 5, edges: 3, motifs: 2, unconnected: 0 });
    expect(s.message.value).toBeNull();
    expect(rep.errors()).toEqual([]);
  });

  it("draws the browser's default view with the motif numbers the file holds (n_shown)", async () => {
    const s = await opened("tiny");
    const chain = s.current();
    if (chain === undefined || chain.status !== "ok") throw new Error("ok chain expected");
    expect(s.counts.value.nodes).toBe(chain.n_shown);
    expect(chain.n_nodes).toBe(6);
    expect(chain.n_edges).toBe(3);
    expect(chain.n_motifs).toBe(2);
  });

  it("shows the nodes that are alone when asked, one more, and fewer nodes for a larger smallest size", async () => {
    const s = await opened("tiny");
    s.setUnconnected(true);
    expect(s.report().panels()[0]?.nVisible).toBe(6);
    s.setMinSize(3);
    expect(s.report().panels()[0]?.nVisible).toBe(4);
    expect(s.report().panels()[0]?.lines?.segments).toBe(2);
    s.setMinSize(10);
    expect(s.report().panels()[0]?.nVisible).toBe(1);
    expect(s.message.value).toBeNull();
    s.setUnconnected(false);
    expect(s.message.value).toBe(NO_MOTIFS);
    expect(s.report().panels()[0]?.nVisible).toBe(0);
  });

  it("refits on resize until a manual zoom, and reset uses the new size", async () => {
    const s = await opened("tiny");
    const camera = () => s.state.peek().panels[0]?.camera;
    const wide = camera();
    s.resize({ width: 310, height: 650 });
    expect(camera()).not.toEqual(wide);
    s.zoom("network", 1.4);
    const manual = camera();
    s.resize({ width: 600, height: 400 });
    expect(camera()).toEqual(manual);
    s.resetView("network");
    expect(camera()).toEqual(wide);
  });

  it("only redraws for a colour, and keeps the view", async () => {
    const s = await opened("tiny");
    const view = s.report().panels()[0]?.camera;
    const choices = s.colourChoices().map((c) => c.value);
    expect(choices[0]).toBe(MOTIF);
    expect(choices).toEqual(expect.arrayContaining(["cell_type", ORIGIN]));
    s.setColour("cell_type");
    expect(s.report().panels()[0]?.colorBy).toEqual({ kind: "category", column: "cell_type" });
    expect(s.report().panels()[0]?.camera).toEqual(view);
    expect(s.report().panels()[0]?.nVisible).toBe(5);
    s.setColour(ORIGIN);
    const labels = s.report().legend()[0]?.items.map((i) => i.label) ?? [];
    expect(labels.every((l) => ["s1", "s2", "Shared"].includes(l))).toBe(true);
    // a colour the data set does not offer is not taken
    s.setColour(MHC);
    expect(s.colour.value).toBe(ORIGIN);
  });

  it("names the motifs of the legend by their numbers, from 1, in the old palette", async () => {
    const s = await opened("tiny");
    const items = s.report().legend()[0]?.items ?? [];
    expect(items.map((i) => i.label)).toEqual(["Motif 1", "Motif 2"]);
    expect(items.map((i) => i.color.toLowerCase())).toEqual(["#636efa", "#ef553b"]);
    // the unconnected nodes that are drawn have numbers too, so the motifs are numbered after them
    s.setUnconnected(true);
    expect(s.report().legend()[0]?.items.some((i) => i.label === "Motif 1")).toBe(true);
  });

  it("has the old palette: ten fixed colours, then the HCL Dynamic scale (the values are R's hcl.colors(n, 'Dynamic'))", () => {
    expect(distinctColors(3)).toEqual(["#636EFA", "#EF553B", "#00CC96"]);
    expect(distinctColors(11)).toEqual(["#DB9D85", "#C5A86A", "#A5B266", "#7BBA7C", "#4DBE9D", "#3ABCBE", "#66B5D7", "#9CA9E2", "#C69BDC", "#DE94C7", "#E495A8"]);
  });

  it("leaves the legend out for many motifs only in Auto, and says why", async () => {
    const s = await opened("tiny");
    expect(s.legendOff()).toBeNull();
    s.setLegendMode("never");
    // the old page says nothing under the picture when the setting hides the legend
    expect(s.legendOff()).toBeNull();
    expect(s.legendHidden()).toBe(true);
    expect(s.report().legend()).toEqual([]);
    s.setLegendMode("always");
    expect(s.legendOff()).toBeNull();
    expect(AUTO_LEGEND_MOTIFS).toBe(12);
  });

  it("has the CDR3 for the title of the card and the rows of the old tooltip, in its order and its words", async () => {
    const s = await opened("tiny");
    const set = s.panels.value[0]?.set;
    const rows = set?.rows as Uint32Array;
    const k = Array.from({ length: 6 }, (_, i) => i).find((i) => s.nodeText(i, "cdr3") === "CASSLGQAYEQYF") as number;
    await s.card.hover(rows[k] as number, 10, 10);
    const card = s.card.report();
    expect(card.title).toBe("CASSLGQAYEQYF");
    expect(Object.keys(card.values).slice(0, 7)).toEqual(["Motif", "Consensus", "Max mismatch", "Variable residue", "Clone size", "Fraction (%)", "Neighbours"]);
    expect(card.values["Motif"]).toMatch(/^\d+$/);
    expect(card.values["Consensus"]).toMatch(/^CASSLGQ[A-Za-z x]YEQY[A-Za-z x]$/);
    expect(card.values["Max mismatch"]).toBe("2");
    expect(card.values["Variable residue"]).toMatch(/^[A-Z]{1,2}$/);
    expect(card.values["Clone size"]).toMatch(/^\d+$/);
    expect(card.values["Fraction (%)"]).toMatch(/^\d+\.\d$/);
    expect(card.values["Neighbours"]).toMatch(/^\d+$/);
    expect(card.values["Chain"]).toBe("TRB");
    expect(card.values["V gene"]).toBe("TRBV3");
    await s.card.pin(rows[k] as number, 10, 10);
    expect(s.card.hasRecord).toBe(false);
  });

  it("selects the cells of the nodes in a box, reads them as nodes, and a click takes one node's cells", async () => {
    const s = await opened("tiny");
    await s.box("network", { x0: 0, y0: 0, x1: 600, y1: 400 });
    const sel = s.state.value.selection;
    expect(sel).not.toBeNull();
    const chain = s.current();
    if (chain === undefined || chain.status !== "ok") throw new Error("ok chain expected");
    // five nodes are drawn; the cells are all the cells of those nodes, and the bar counts nodes
    expect(s.selected.value).toBe(5);
    expect(s.selectedNodes().length).toBe(5);
    const counts = Array.from({ length: 6 }, (_, i) => i).filter((i) => s.nodeText(i, "motif_size") !== "1");
    expect(counts.length).toBe(5);
    const cells = selectedRows(sel as NonNullable<typeof sel>);
    expect(cells.length).toBeGreaterThanOrEqual(5);
    expect(s.selectionNoun()).toBe("nodes");
    s.clearSelection();
    expect(s.selected.value).toBe(0);
  });

  it("opens the other chain whole, with its own default and no selection; a chain with one node and no edge has no motif to draw", async () => {
    const s = await opened("tiny");
    await s.box("network", { x0: 0, y0: 0, x1: 600, y1: 400 });
    await s.choose("000");
    expect(s.current()?.chain).toBe("TRA");
    expect(s.state.value.selection).toBeNull();
    expect(s.report().panels()[0]?.nPoints).toBe(1);
    expect(s.report().panels()[0]?.nVisible).toBe(0);
    expect(s.message.value).toBe(NO_MOTIFS);
    s.setUnconnected(true);
    expect(s.report().panels()[0]?.nVisible).toBe(1);
  });

  it("says why a chain that was not built has no network, and draws nothing", async () => {
    const s = await opened("tiny", (m) => {
      const chains = (m.hla as { chains: Array<Record<string, unknown>> }).chains;
      const trb = chains[1] as Record<string, unknown>;
      for (const k of ["n_nodes", "n_edges", "n_components", "n_motifs", "n_shown", "default_min_nodes", "graph", "members", "nodes", "node_columns"]) delete trb[k];
      trb.status = "guard";
      trb.message = "a length bin has more than 2,500 CDR3s";
    });
    expect(s.current()?.chain).toBe("TRB");
    expect(s.message.value).toBe("a length bin has more than 2,500 CDR3s");
    expect(s.report().panels()).toEqual([]);
    expect(s.status.value).toBe("ready");
  });

  it("refuses to draw more than 5,000 nodes, in the words of the spec", () => {
    expect(tooMany(5001)).toBe("The filtered graph has 5,001 nodes; interactive rendering is capped at 5,000. Increase motif size or filter the repertoire.");
    expect(MAX_DRAWN).toBe(5000);
  });

  it("has the four tabs of the old Viewer: the Motif Network, the Network data, then the two that R serves", () => {
    expect(TABS.map((t) => t.id)).toEqual(["Motif Network", "Network data", "HLA Associations", "Data & QC"]);
    expect(TABS.map((t) => t.r)).toEqual([undefined, undefined, "associations", "data_qc"]);
  });
});

interface View {
  min: number;
  unconnected: boolean;
  nodes: number;
  edges: number;
  motifs: number;
}
interface RefChain {
  n_nodes: number;
  n_edges: number;
  n_components: number;
  views: View[];
}
const reference = JSON.parse(readFileSync(REFERENCE, "utf8")) as { chains: Record<string, RefChain> };

describe("the synthetic fixture against the reference made from its sequences (T-03, S-09)", () => {
  it("has the nodes, edges and components of the reference for every chain, in the manifest and on the page", async () => {
    const s = await opened("motif");
    for (const chain of s.chains) {
      const ref = reference.chains[chain.chain] as RefChain;
      if (chain.status !== "ok") throw new Error("ok chain expected");
      expect([chain.n_nodes, chain.n_edges, chain.n_components]).toEqual([ref.n_nodes, ref.n_edges, ref.n_components]);
      await s.choose(chain.id);
      expect(s.report().panels()[0]?.nPoints).toBe(ref.n_nodes);
      for (const v of ref.views) {
        s.setMinSize(v.min);
        s.setUnconnected(v.unconnected);
        const p = s.report().panels()[0];
        if (v.nodes > MAX_DRAWN) continue;
        expect([chain.chain, v.min, v.unconnected, p?.nVisible, p?.lines?.segments, s.counts.value.motifs]).toEqual([chain.chain, v.min, v.unconnected, v.nodes, v.edges, v.motifs]);
      }
    }
  });

  it("opens with the default view the writer wrote: n_shown nodes, the motifs numbered in the file", async () => {
    const s = await opened("motif");
    const chain = s.current();
    if (chain === undefined || chain.status !== "ok") throw new Error("ok chain expected");
    expect(chain.chain).toBe("TRB");
    expect(s.minSize.value).toBe(chain.default_min_nodes);
    expect(s.counts.value.nodes).toBe(chain.n_shown);
    expect(s.report().panels()[0]?.nVisible).toBe(chain.n_shown);
  });

  it("colours by MHC context with the fixed colours, and offers the sample and the cell type", async () => {
    const s = await opened("motif");
    const choices = s.colourChoices().map((c) => c.value);
    expect(choices).toEqual([MOTIF, "sample", "cell_type", MHC, ORIGIN]);
    s.setColour(MHC);
    const items = s.report().legend()[0]?.items ?? [];
    expect(items.map((i) => i.label)).toEqual(expect.arrayContaining(["Class I", "Class II", "Mixed"]));
    expect(items.every((i) => ["Class I", "Class II", "Mixed", "Unknown"].includes(i.label))).toBe(true);
    const colour = Object.fromEntries(items.map((i) => [i.label, i.color.toLowerCase()]));
    expect(colour["Class I"]).toBe("#e08214");
    expect(colour["Class II"]).toBe("#0f9b8e");
    expect(colour["Mixed"]).toBe("#8a6d3b");
    s.setColour(ORIGIN);
    const origin = s.report().legend()[0]?.items ?? [];
    expect(origin.find((i) => i.label === "Shared")?.color.toLowerCase()).toBe("#000000");
  });

  it("hides the legend in Auto for the motif colouring of a view with more than twelve motifs, and shows it for another", async () => {
    const s = await opened("motif");
    expect(s.counts.value.motifs).toBeGreaterThan(12);
    expect(s.legendOff()).toMatch(/past 12 swatches/);
    expect(s.report().legend()).toEqual([]);
    s.setColour("cell_type");
    expect(s.legendOff()).toBeNull();
    expect(s.report().legend()[0]?.items.length).toBeGreaterThan(0);
  });
});
