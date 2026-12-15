// HLA-007 to HLA-013 and the summary of a node by a grouping column (FP-05): the scope (all cells, the carriers of one
// allele, the CD8 / CD4 pair), the cohort, the colourings counted from the cells, all on the synthetic fixture, whose
// typing here is made up (the fixture has none: `hla_typing` is a table only R can read, so the typing comes as the
// derived value R would answer).
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Bridge } from "@cnx/bridge";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { CARRIER, cohortFilters, distribution, groupColumns, PAIR, scopeColouring, singles } from "../src/pages/hla/colourscope";
import { MHC, ORIGIN } from "../src/pages/hla/colouring";
import type { OkChain } from "../src/pages/hla/data";
import { HlaLink } from "../src/pages/hla/link";
import { ALL_CELLS, alleleHint, alleleLabel, allelesOf, cohortLine, parseTyping, restrict, scopeCells, specKey } from "../src/pages/hla/scope";
import type { CellInput, HlaTyping, ScopeSpec } from "../src/pages/hla/scope";
import { NetworkSession } from "../src/pages/hla/session";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

const FIXTURES = path.resolve(import.meta.dirname, "..", "..", "tests", "specialist-fixtures");

/** What R answers for the fixture's three samples: two Class I alleles and one Class II allele. */
const ANSWER = {
  typing: true,
  source_type: "genotyped",
  unit: "sample",
  alleles: [
    { allele: "HLA-A*02:01", locus: "HLA-A", class: "Class I", n_carrier: 2, n_noncarrier: 1, n_untyped: 0, carriers: ["s1", "s2"], non_carriers: ["s3"] },
    { allele: "HLA-B*07:02", locus: "HLA-B", class: "Class I", n_carrier: 1, n_noncarrier: 2, n_untyped: 0, carriers: "s3", non_carriers: ["s1", "s2"] },
    { allele: "HLA-DRB1*15:01", locus: "HLA-DRB1", class: "Class II", n_carrier: 1, n_noncarrier: 2, n_untyped: 0, carriers: ["s1"], non_carriers: ["s2", "s3"] },
  ],
};

describe("the typing R answers (HLA-012, HLA-013)", () => {
  it("is read as a list of alleles whatever the way R wrote a one-element list", () => {
    const t = parseTyping(ANSWER);
    expect(t.typing).toBe(true);
    expect(t.alleles.map((a) => a.allele)).toEqual(["HLA-A*02:01", "HLA-B*07:02", "HLA-DRB1*15:01"]);
    expect(t.alleles[1]?.carriers).toEqual(["s3"]);
    expect(alleleLabel(t.alleles[0] as never)).toBe("HLA-A*02:01");
    expect(alleleHint(t.alleles[0] as never)).toBe("2 carrier / 1 non-carrier");
    expect(allelesOf(t, "Class II").map((a) => a.allele)).toEqual(["HLA-DRB1*15:01"]);
  });

  it("is no typing when R says so, or when the answer is not one", () => {
    expect(parseTyping({ typing: false, alleles: [] }).typing).toBe(false);
    expect(parseTyping(null).typing).toBe(false);
    expect(parseTyping({ typing: true, alleles: [{ nothing: 1 }] }).typing).toBe(false);
  });

  it("makes the same key for the same scope, and another for another", () => {
    const a: ScopeSpec = { ...ALL_CELLS, kind: "allele", allele: "A", cohort: { sample: ["s2", "s1"] } };
    expect(specKey(a)).toBe(specKey({ ...a, cohort: { sample: ["s1", "s2"] }, pairI: "ignored" }));
    expect(specKey(a)).not.toBe(specKey({ ...a, allele: "B" }));
    // the allele only counts for the scopes that use it
    expect(specKey({ ...ALL_CELLS, allele: "A" })).toBe(specKey(ALL_CELLS));
    expect(cohortLine(1, 3, 1200)).toBe("Active cohort: 1/3 samples; 1,200 unique CDR3s in the active cohort.");
  });
});

describe("the cells of a scope, counted by hand", () => {
  // six cells: samples s1 s1 s2 s2 s3 s3, lineage Class I, Class II, Class I, Unknown, Class II, Class I
  const input: CellInput = {
    n: 6,
    sample: { codes: [0, 0, 1, 1, 2, 2], levels: ["s1", "s2", "s3"] },
    lineage: Uint8Array.from([1, 2, 1, 0, 2, 1]),
    columns: new Map([["group", { codes: [0, 0, 0, 1, 1, 1], levels: ["a", "b"] }]]),
  };
  const typing = parseTyping(ANSWER);
  const units = { singular: "cell", plural: "cells" };

  it("takes the cells of the carriers that are of the class of the allele", () => {
    const r = scopeCells({ ...ALL_CELLS, kind: "allele", allele: "HLA-A*02:01" }, typing, input, units);
    expect(Array.from(r.side)).toEqual([1, 0, 1, 0, 0, 0]);
    expect(r.inScope).toBe(2);
    expect(r.notes[0]?.text).toBe("Scope: 2 of 6 cells — carriers of HLA-A*02:01, Class I lineage only.");
  });

  it("takes carriers only, and says it is not class-matched, when there is no lineage", () => {
    const r = scopeCells({ ...ALL_CELLS, kind: "allele", allele: "HLA-A*02:01" }, typing, { ...input, lineage: null }, units);
    expect(r.inScope).toBe(4);
    expect(r.notes.some((n) => n.tone === "warn" && n.text.startsWith("No lineage available"))).toBe(true);
  });

  it("puts the two sides of a pair on the cells of their class", () => {
    const r = scopeCells({ ...ALL_CELLS, kind: "pair", pairI: "HLA-A*02:01", pairII: "HLA-DRB1*15:01" }, typing, input, units);
    // s1 carries both: its Class I cell is on the first side and its Class II cell on the second; s2's Class I is on the first; s3 carries neither's
    expect(Array.from(r.side)).toEqual([1, 2, 1, 0, 0, 0]);
    expect(r.notes[0]?.text).toBe("Scope: 3 of 6 cells — 2 on HLA-A*02:01 (CD8), 1 on HLA-DRB1*15:01 (CD4).");
    expect(r.notes.some((n) => n.text.includes("convergence across lineages"))).toBe(true);
  });

  it("has nothing for a pair of the same class or without a lineage, and says so", () => {
    const same = scopeCells({ ...ALL_CELLS, kind: "pair", pairI: "HLA-A*02:01", pairII: "HLA-B*07:02" }, typing, input, units);
    expect(same.inScope).toBe(0);
    expect(same.notes[0]?.text).toBe("No Class I / Class II allele pair available.");
    const none = scopeCells({ ...ALL_CELLS, kind: "pair", pairI: "HLA-A*02:01", pairII: "HLA-DRB1*15:01" }, typing, { ...input, lineage: null }, units);
    expect(none.inScope).toBe(0);
    expect(none.notes[0]?.tone).toBe("error");
  });

  it("says nothing is in scope when the allele has no cell of its class", () => {
    const r = scopeCells({ ...ALL_CELLS, kind: "allele", allele: "HLA-DRB1*15:01" }, typing, { ...input, lineage: Uint8Array.from([1, 1, 1, 1, 1, 1]) }, units);
    expect(r.inScope).toBe(0);
    expect(r.notes.some((n) => n.tone === "error" && n.text.startsWith("Nothing in scope"))).toBe(true);
  });

  it("keeps the cells of the levels chosen, AND across columns, and counts the samples they come from", () => {
    const one = scopeCells({ ...ALL_CELLS, cohort: { sample: ["s1", "s3"] } }, typing, input, units);
    expect(Array.from(one.side)).toEqual([1, 1, 0, 0, 1, 1]);
    expect([one.samples, one.of]).toEqual([2, 3]);
    const both = scopeCells({ ...ALL_CELLS, cohort: { sample: ["s1", "s3"], group: ["b"] } }, typing, input, units);
    expect(Array.from(both.side)).toEqual([0, 0, 0, 0, 1, 1]);
    const none = { ...ALL_CELLS, cohort: { sample: [] } };
    expect(specKey(none)).not.toBe(specKey(ALL_CELLS));
    expect(scopeCells(none, typing, input, units).inScope).toBe(0);
    expect(scopeCells({ ...ALL_CELLS, cohort: { sample: ["s1"], group: [] } }, typing, input, units).inScope).toBe(0);
    expect(scopeCells(ALL_CELLS, typing, input, units).inScope).toBe(6);
  });

  it("names the observations of a bulk data set in the scope line", () => {
    const r = scopeCells({ ...ALL_CELLS, kind: "allele", allele: "HLA-A*02:01" }, typing, input, { singular: "analysis unit", plural: "analysis units" });
    expect(r.notes[0]?.text).toContain("of 6 analysis units");
  });
});

describe("the network of a scope is the subgraph of the nodes that have a cell in it", () => {
  // nodes 0..4; node 0 has cells 0 and 1, node 1 cell 2, node 2 cell 3, node 3 cell 4, node 4 cell 5; edges 0-1, 1-2, 3-4
  const net = {
    n: 5,
    xy: new Float32Array(10),
    count: Uint32Array.from([2, 1, 1, 1, 1]),
    comp: Uint32Array.from([0, 0, 0, 1, 1]),
    cluster: new Int32Array(5),
    edges: Uint32Array.from([0, 1, 1, 2, 3, 4]),
    start: Uint32Array.from([0, 2, 3, 4, 5, 6]),
    rows: Uint32Array.from([0, 1, 2, 3, 4, 5]),
    table: new Map<string, readonly string[]>(),
  };

  it("counts only the cells in scope, drops the edges to a node that is out, and numbers the components again", () => {
    const r = restrict(net, Uint8Array.from([1, 0, 0, 1, 1, 1]));
    expect(Array.from(r.net.count)).toEqual([1, 0, 1, 1, 1]);
    expect(Array.from(r.active)).toEqual([1, 0, 1, 1, 1]);
    // node 1 is out, so 0-1 and 1-2 are gone, and 0 and 2 are alone
    expect(Array.from(r.net.edges)).toEqual([3, 4]);
    expect(Array.from(r.net.comp)).toEqual([0, 1, 2, 3, 3]);
    expect(r.nodes).toBe(4);
  });

  it("is the network itself when every cell is in scope", () => {
    const r = restrict(net, new Uint8Array(6).fill(1));
    expect(Array.from(r.net.edges)).toEqual(Array.from(net.edges));
    expect(Array.from(r.net.comp)).toEqual(Array.from(net.comp));
    expect(Array.from(r.net.count)).toEqual(Array.from(net.count));
  });

  it("knows which sides of a pair a node has cells on", () => {
    const r = restrict(net, Uint8Array.from([1, 2, 0, 0, 2, 0]));
    expect(Array.from(r.sides)).toEqual([3, 0, 0, 2, 0]);
  });
});

let fixtures: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const pickersOpen: Picker[] = [];
beforeAll(async () => {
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
  await fixtures.close();
});

/** A bridge that answers the typing request as R would, and counts the requests. */
function bridgeOf(asks: string[]): Bridge {
  return {
    derive: (request: { kind: string }) => {
      asks.push(request.kind);
      return Promise.resolve(ANSWER);
    },
  } as unknown as Bridge;
}

async function opened(asks: string[] = []): Promise<{ s: NetworkSession; link: HlaLink; ds: Dataset }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "motif", label: "motif", fingerprint: "cnx1-aaaa", base_url: `${fixtures.url}/fixture-motif.cnx` }]);
  const ds = catalog.select("motif");
  const port: ScatterRenderer = { addSpace: () => undefined, removeSpace: () => undefined, setFlags: () => undefined, setOrder: () => undefined, setPanel: () => undefined, removePanel: () => undefined, invalidate: () => undefined };
  const picker = createPicker(pickers.create());
  pickersOpen.push(picker);
  const manifest = await ds.manifest();
  // the fixture has no typing table; the manifest says it has, as a data set with one does
  (manifest as unknown as { hla: { typing: boolean } }).hla.typing = true;
  const link = new HlaLink(bridgeOf(asks));
  const s = new NetworkSession(ds, manifest, port, picker, DEFAULT_TOKENS, link);
  s.resize({ width: 600, height: 400 });
  await s.open();
  return { s, link, ds };
}

describe("the Motif Network on the fixture, by scope", () => {
  it("keeps the active upload when a previous stored response arrives, then restores stored typing", async () => {
    const { ds } = await opened();
    const manifest = await ds.manifest();
    const asks: string[] = [];
    const link = new HlaLink(bridgeOf(asks));
    link.scope.value = { ...ALL_CELLS, kind: "allele", allele: "HLA-A*02:01", cohort: { sample: ["s1"] } };
    link.chain.value = "TRB";
    const pending = link.loadTyping(ds, manifest);
    link.setOverride({ ...ANSWER, source_type: "genotyped", alleles: [] });
    await pending;
    expect(link.typing.value?.alleles).toEqual([]);
    expect(link.scope.value.kind).toBe("all");
    expect(link.scope.value.cohort).toEqual({ sample: ["s1"] });
    expect(link.chain.value).toBe("TRB");
    expect((await link.loadTyping(ds, manifest)).alleles).toEqual([]);
    expect(asks).toHaveLength(1);
    link.setOverride();
    expect((await link.loadTyping(ds, manifest)).alleles.length).toBeGreaterThan(0);
    expect(asks).toHaveLength(2);
  });

  it("asks R for the typing once, however many sessions and scopes, and offers the scope and the carrier colouring", async () => {
    const asks: string[] = [];
    const { s } = await opened(asks);
    expect(asks).toEqual(["hla_typing"]);
    const choices = s.typingChoices();
    expect(choices?.pair).toBe(true);
    expect(choices?.classI.map((a) => a.allele)).toEqual(["HLA-A*02:01", "HLA-B*07:02"]);
    expect(s.colourChoices().map((c) => c.value)).toEqual(["@motif", "sample", "cell_type", "@mhc", CARRIER, ORIGIN]);
    await s.setScope({ ...ALL_CELLS, kind: "allele", allele: "HLA-A*02:01" });
    await s.setScope({ ...ALL_CELLS, kind: "pair", pairI: "HLA-A*02:01", pairII: "HLA-DRB1*15:01" });
    expect(asks).toEqual(["hla_typing"]);
  });

  it("draws a smaller network for one allele, with the nodes that have a cell of a carrier in the class, and says how many cells that is", async () => {
    const { s, link, ds } = await opened();
    const before = s.counts.value;
    await s.setScope({ ...ALL_CELLS, kind: "allele", allele: "HLA-A*02:01" });
    expect(s.status.value).toBe("ready");
    const after = s.counts.value;
    expect(after.nodes).toBeLessThan(before.nodes);
    expect(s.notes.value[0]?.text).toMatch(/^Scope: [\d,]+ of 4,000 cells — carriers of HLA-A\*02:01, Class I lineage only\.$/);
    // by hand: the cells of s1 and s2 whose cell_type is CD8
    const m = await ds.manifest();
    const input = await link.cellInput(ds, m, []);
    let expected = 0;
    for (let i = 0; i < input.n; i++) if ((input.sample?.codes[i] as number) < 2 && input.lineage?.[i] === 1) expected++;
    const chain = s.current() as OkChain;
    const scoped = await link.scoped(ds, m, chain, await link.network(ds, chain));
    expect(scoped.cells?.inScope).toBe(expected);
    expect(s.report().panels()[0]?.nVisible).toBe(after.nodes);
    expect(s.report().errors()).toEqual([]);
  });

  it("is the induced subgraph: the nodes with a cell in scope and the edges between them, by hand", async () => {
    const { s, link, ds } = await opened();
    await s.setScope({ ...ALL_CELLS, kind: "allele", allele: "HLA-B*07:02" });
    const m = await ds.manifest();
    const chain = s.current() as OkChain;
    const base = await link.network(ds, chain);
    const scoped = await link.scoped(ds, m, chain, base);
    const side = scoped.cells?.side as Uint8Array;
    const has = new Uint8Array(base.n);
    for (let i = 0; i < base.n; i++) for (let k = base.start[i] as number; k < (base.start[i + 1] as number); k++) if (side[base.rows[k] as number] !== 0) has[i] = 1;
    let edges = 0;
    for (let e = 0; e < base.edges.length; e += 2) if (has[base.edges[e] as number] === 1 && has[base.edges[e + 1] as number] === 1) edges++;
    expect(scoped.restricted?.nodes).toBe(has.reduce((a, b) => a + b, 0));
    expect(scoped.net.edges.length / 2).toBe(edges);
    // the places of the nodes are the ones of the network of all cells
    expect(scoped.net.xy).toBe(base.xy);
  });

  it("keeps the cohort in the line and in the network, and gives the whole network back with all cells", async () => {
    const { s } = await opened();
    const all = s.counts.value;
    await s.setScope({ ...ALL_CELLS, cohort: { sample: ["s1"] } });
    expect(s.cohortText.value).toMatch(/^Active cohort: 1\/3 samples; [\d,]+ unique CDR3s in the active cohort\.$/);
    expect(s.counts.value.nodes).toBeLessThan(all.nodes);
    await s.setScope(ALL_CELLS);
    expect(s.counts.value).toEqual(all);
    expect(s.cohortText.value).toMatch(/^Active cohort: 3\/3 samples; [\d,]+ unique CDR3s in the active cohort\.$/);
    expect(s.cohortRecommended.value).toBe(false);
  });

  it("offers the class of a pair in place of the MHC context in the pair scope, and colours the nodes by the side they are on", async () => {
    const { s } = await opened();
    await s.setScope({ ...ALL_CELLS, kind: "pair", pairI: "HLA-A*02:01", pairII: "HLA-DRB1*15:01" });
    const values = s.colourChoices().map((c) => c.value);
    expect(values).toContain(PAIR);
    expect(values).not.toContain(MHC);
    s.setColour(PAIR);
    const items = s.report().legend()[0]?.items ?? [];
    expect(items.every((i) => ["HLA-A*02:01", "HLA-DRB1*15:01", "Both classes"].includes(i.label))).toBe(true);
    const colour = Object.fromEntries(items.map((i) => [i.label, i.color.toLowerCase()]));
    if (colour["HLA-A*02:01"] !== undefined) expect(colour["HLA-A*02:01"]).toBe("#e08214");
    if (colour["HLA-DRB1*15:01"] !== undefined) expect(colour["HLA-DRB1*15:01"]).toBe("#0f9b8e");
    // back to all cells: the pair colouring is no more offered and the colour falls back
    await s.setScope(ALL_CELLS);
    expect(s.colour.value).not.toBe(PAIR);
  });

  it("colours by the carrier status of an allele with the fixed colours", async () => {
    const { s } = await opened();
    await s.setScope({ ...ALL_CELLS, allele: "HLA-A*02:01" });
    s.setColour(CARRIER);
    // the cells are read on the first use of this colouring
    await new Promise((r) => setTimeout(r, 200));
    const items = s.report().legend()[0]?.items ?? [];
    expect(items.length).toBeGreaterThan(0);
    const colour = Object.fromEntries(items.map((i) => [i.label, i.color.toLowerCase()]));
    expect(Object.keys(colour).every((l) => ["Carrier", "Non-carrier", "Mixed", "Untyped"].includes(l))).toBe(true);
    if (colour["Carrier"] !== undefined) expect(colour["Carrier"]).toBe("#d6432f");
    if (colour["Non-carrier"] !== undefined) expect(colour["Non-carrier"]).toBe("#3b6fb6");
    if (colour["Mixed"] !== undefined) expect(colour["Mixed"]).toBe("#b07aa1");
  });
});

describe("the summary of a node by a grouping column, counted from its cells", () => {
  it("is the text and the single value the writer put in the node table, for every node of the fixture", async () => {
    const { s, link, ds } = await opened();
    const m = await ds.manifest();
    const chain = s.current() as OkChain;
    const net = await link.network(ds, chain);
    const input = await link.cellInput(ds, m, ["cell_type"]);
    const cat = input.columns.get("cell_type");
    expect(cat).toBeDefined();
    const dist = net.table.get("cell_type_dist") as readonly string[];
    const found = singles(net, null, cat?.codes as ArrayLike<number>);
    for (let i = 0; i < net.n; i++) {
      expect(distribution(net, null, i, cat?.codes as ArrayLike<number>, cat?.levels as readonly string[])).toBe(dist[i]);
      // one value when the node has one type, several otherwise
      expect(found[i] === -2).toBe(!(dist[i] as string).startsWith("1 type"));
    }
  });

  it("colours as the table colouring does, level for level, so the page need not depend on the writer's columns", async () => {
    const { s, link, ds } = await opened();
    const m = await ds.manifest();
    const chain = s.current() as OkChain;
    const net = await link.network(ds, chain);
    const input = await link.cellInput(ds, m, ["cell_type"]);
    const counted = scopeColouring("@col:cell_type", { net, side: null, cells: input, manifest: m, allele: null });
    s.setColour("cell_type");
    const items = s.report().legend()[0]?.items.map((i) => i.label) ?? [];
    expect(counted?.levels.slice().sort()).toEqual(items.slice().sort());
    const mhc = scopeColouring(MHC, { net, side: null, cells: input, manifest: m, allele: null });
    expect(mhc?.levels).toEqual(["Class I", "Class II", "Mixed", "Unknown"]);
    const table = net.table.get("mhc_context") as readonly string[];
    const dist = net.table.get("mhc_context_dist") as readonly string[];
    // the writer's value is the most common one: a node with several types is Mixed in the colouring
    for (let i = 0; i < net.n; i++) expect(mhc?.levels[mhc.codes[i] as number]).toBe((dist[i] as string).startsWith("1 type") ? table[i] : "Mixed");
  });
});

describe("a data set the engine built declares no group levels (Q-009)", () => {
  it("offers the grouping columns of the data set in their place, with the levels the manifest lists", async () => {
    const { ds } = await opened();
    const m = structuredClone(await ds.manifest());
    const declared = cohortFilters(m);
    expect(Object.keys(declared).length).toBeGreaterThan(0);
    const bare = structuredClone(m);
    (bare.hla as NonNullable<typeof bare.hla>).filters = {};
    (bare.hla as NonNullable<typeof bare.hla>).color_levels = {};
    bare.groups.columns = ["cell_type"];
    const type = bare.meta.find((c) => c.name === "cell_type");
    expect(type?.kind).toBe("categorical");
    expect(groupColumns(bare)).toEqual(["cell_type"]);
    expect(cohortFilters(bare)).toEqual({ cell_type: (type as { levels: string[] }).levels });
    // a column that is not a grouping column, or has no levels listed here, is not offered
    bare.groups.columns = ["nonexistent"];
    expect(groupColumns(bare)).toEqual([]);
    expect(cohortFilters(bare)).toEqual({});
    // what the writer declared is used as it is
    expect(cohortFilters(m)).toBe(m.hla?.filters);
  });
});

describe("a page without R", () => {
  it("has no scope to choose by, and the other colourings as before", async () => {
    const catalog = new Catalog(store);
    catalog.setEntries([{ key: "motif", label: "motif", fingerprint: "cnx1-bbbb", base_url: `${fixtures.url}/fixture-motif.cnx` }]);
    const ds = catalog.select("motif");
    const manifest = await ds.manifest();
    const port: ScatterRenderer = { addSpace: () => undefined, removeSpace: () => undefined, setFlags: () => undefined, setOrder: () => undefined, setPanel: () => undefined, removePanel: () => undefined, invalidate: () => undefined };
    const picker = createPicker(pickers.create());
    pickersOpen.push(picker);
    const s = new NetworkSession(ds, manifest, port, picker, DEFAULT_TOKENS);
    s.resize({ width: 600, height: 400 });
    await s.open();
    expect(s.typingChoices()).toBeNull();
    expect(s.colourChoices().map((c) => c.value)).toEqual(["@motif", "sample", "cell_type", "@mhc", ORIGIN]);
    const typing: HlaTyping | null = s.link.typing.value;
    expect(typing?.typing).toBe(false);
  });
});
