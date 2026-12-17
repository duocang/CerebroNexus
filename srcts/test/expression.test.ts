// The Gene expression page (G-01 to G-05): finding genes, the values behind the colours, and what the session draws.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Bridge } from "@cnx/bridge";
import { rampColor } from "@cnx/render";
import type { PanelSpec } from "@cnx/render";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { GeneNames } from "../src/pages/expression/genes";
import { ExpressionSession, FACET_NOTICE } from "../src/pages/expression/session";
import type { RendererPort } from "../src/pages/expression/session";
import { ascendingOrder, denseValues, maxValue, meanValues } from "../src/pages/expression/values";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

describe("finding genes (EXP-003, EXP-004)", () => {
  const names = new GeneNames(["CD3E", "Cd4", "CD8A", "MS4A1", "CD3D", "cd4"]);

  it("finds a gene in any case and gives the data set's spelling", () => {
    expect(names.find("cd3e")).toBe(0);
    expect(names.find(" CD4 ")).toBe(1);
    expect(names.find("nope")).toBe(-1);
  });

  it("reads a list separated by commas, semicolons or spaces, once each, and tells what is missing", () => {
    const r = names.parse("cd3e, CD4;ms4a1  fake  cd3e FAKE2 cd8a");
    expect(r.found.map((i) => names.names[i])).toEqual(["CD3E", "Cd4", "MS4A1", "CD8A"]);
    expect(r.missing).toEqual(["fake", "FAKE2"]);
    expect(names.parse("")).toEqual({ found: [], missing: [] });
  });

  it("searches: the exact name, then those that start with it, then those that contain it", () => {
    expect(names.search("cd3").map((i) => names.names[i])).toEqual(["CD3E", "CD3D"]);
    expect(names.search("cd4").map((i) => names.names[i])).toEqual(["Cd4", "cd4"]);
    expect(names.search("a").map((i) => names.names[i])).toEqual(["CD8A", "MS4A1"]);
    expect(names.search("", 2)).toEqual([0, 1]);
    expect(names.search("zzz")).toEqual([]);
  });

  it("answers a search over 30,000 genes in a few milliseconds", () => {
    const many = new GeneNames(Array.from({ length: 30000 }, (_, i) => `GENE${i}-${(i * 7919) % 1000}`));
    const t0 = performance.now();
    const runs = 20;
    for (let k = 0; k < runs; k++) many.search(`ne1${k}`);
    const each = (performance.now() - t0) / runs;
    // written down in docs/rebuild/measure-expression.md; the bound is loose so a slow machine does not fail
    expect(each).toBeLessThan(50);
    console.log(`search over 30,000 genes: ${each.toFixed(2)} ms each`);
  });
});

describe("the numbers of the colours", () => {
  it("make the values of a gene from its record, the mean of several, and the order that puts the highest last", () => {
    const dense = denseValues({ rows: Uint32Array.from([1, 3]), values: Float32Array.from([2, 4]) }, 5);
    expect(Array.from(dense)).toEqual([0, 2, 0, 4, 0]);
    const a = Float32Array.from([1, 2, 3, 4]);
    const b = Float32Array.from([3, 2, 1, 0]);
    // Float32 overflow must occur before division. Preserve the
    // accumulator's positive zero even for two negative zeros.
    const edge = Float32Array.of(3e38, -0, 1e-40);
    expect(meanValues([edge, edge], 3)).toEqual(Float32Array.of(Infinity, 0, 1e-40));
    expect(Array.from(meanValues([a, b], 4))).toEqual([2, 2, 2, 2]);
    expect(Array.from(meanValues([a], 4))).toEqual([1, 2, 3, 4]);
    expect(Array.from(meanValues([a, a], 4))).toEqual([1, 2, 3, 4]);
    expect(maxValue(a)).toBe(4);
    const v = Float32Array.from([5, 1, 3, 1, 9]);
    expect(Array.from(ascendingOrder(v, 9))).toEqual([1, 3, 2, 0, 4]);
  });

  it("order a million cells in well under a second", () => {
    const n = 1_000_000;
    const v = new Float32Array(n);
    for (let i = 0; i < n; i++) v[i] = (i * 2654435761) % 1000 / 100;
    const t0 = performance.now();
    const order = ascendingOrder(v, 10);
    const ms = performance.now() - t0;
    for (let i = 1; i < n; i += 997) expect(v[order[i] as number]).toBeGreaterThanOrEqual(Math.floor((v[order[i - 1] as number] as number) * 6553.6) / 6553.6 - 1e-3);
    console.log(`order of 1,000,000 cells: ${ms.toFixed(0)} ms`);
    expect(ms).toBeLessThan(1000);
  });
});

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
}, 60_000);
afterAll(async () => {
  store.close();
  factory.cleanup();
  await server.close();
});

interface Calls {
  panels: Map<string, PanelSpec>;
  orders: Array<Uint32Array | null>;
  removed: string[];
}
function fakeRenderer(): { port: RendererPort; calls: Calls } {
  const calls: Calls = { panels: new Map(), orders: [], removed: [] };
  const port: RendererPort = {
    addSpace: () => undefined,
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: (_id, order) => void calls.orders.push(order),
    setPanel: (id, spec) => void calls.panels.set(id, spec),
    removePanel: (id) => void (calls.panels.delete(id), calls.removed.push(id)),
    invalidate: () => undefined,
  };
  return { port, calls };
}

async function opened(bridge: Bridge | null = null) {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  const { port, calls } = fakeRenderer();
  const session = new ExpressionSession(ds, await ds.manifest(), port, undefined, bridge);
  session.resize({ width: 900, height: 300 });
  await session.open();
  return { ds, session, calls };
}
const panelsOf = (calls: Calls) => [...calls.panels.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, p]) => p);
/** Requests for the chunks of expression: the names and the index are read when the page opens, the chunks only when a gene is chosen. */
const chunkHits = () => [...server.hits.keys()].filter((k) => k.includes("/expr/") && !/genes\.txt|index\.bin|chunks\.txt/.test(k)).length;

describe("the session of the page", () => {
  it("draws one colour when no gene is chosen, and reads no expression", async () => {
    const before = chunkHits();
    const { session, calls } = await opened();
    expect(session.status.value).toBe("ready");
    const p = panelsOf(calls);
    expect(p).toHaveLength(1);
    expect(p[0]?.coloring.kind).toBe("none");
    expect(session.report().panels()[0]?.colorBy).toEqual({ kind: "none" });
    expect(chunkHits()).toBe(before);
  });

  it("colours by one gene with its values, on a scale that comes from the index", async () => {
    const { session, calls, ds } = await opened();
    await session.addText("g002");
    expect(session.genes.value).toEqual(["G002"]);
    const spec = panelsOf(calls)[0] as PanelSpec;
    expect(spec.coloring.kind).toBe("num");
    if (spec.coloring.kind !== "num") return;
    const record = await ds.geneRecord("000", 1);
    for (let i = 0; i < record.rows.length; i++) expect(spec.coloring.values[record.rows[i] as number]).toBe(record.values[i]);
    const index = await ds.geneIndex("000");
    expect(spec.coloring.min).toBe(0);
    expect(spec.coloring.max).toBe(index.max[1]);
    // what the probe says is drawn is the ramp colour of the value
    const rows = [record.rows[0] as number, 0];
    const colors = session.report().colorOf(0, rows);
    expect(colors[0]).toBe(rampColor("viridis", record.values[0] as number, 0, index.max[1] as number));
    expect(session.report().panels()[0]?.colorBy).toEqual({ kind: "gene", genes: ["G002"] });
    // clearing goes back to one colour
    await session.setGenes([]);
    expect(panelsOf(calls)[0]?.coloring.kind).toBe("none");
  });

  it("tells the names it does not have and draws the others", async () => {
    const { session } = await opened();
    await session.addText("G001 FAKE");
    expect(session.genes.value).toEqual(["G001"]);
    expect(session.missing.value).toEqual(["FAKE"]);
  });

  it("colours several genes by their mean, in the browser up to nine", async () => {
    let asked = 0;
    const bridge = { derive: async () => (asked++, { url: "x" }) } as unknown as Bridge;
    const { session, calls, ds } = await opened(bridge);
    await session.addText("G001,G002,G003");
    const spec = panelsOf(calls)[0] as PanelSpec;
    if (spec.coloring.kind !== "num") throw new Error("a number colouring expected");
    const cols = await Promise.all(["G001", "G002", "G003"].map((g) => session.column(g)));
    for (const i of [0, 7, 100, 299]) expect(spec.coloring.values[i]).toBeCloseTo(((cols[0]?.[i] as number) + (cols[1]?.[i] as number) + (cols[2]?.[i] as number)) / 3, 5);
    expect(asked).toBe(0);
    expect(ds.fingerprint).toBeDefined();
  });

  it("gives each gene a panel when asked, with one scale or each its own, and one camera", async () => {
    const { session, calls } = await opened();
    await session.addText("G001,G002,G003,G004");
    await session.setFacets(true);
    const p = panelsOf(calls);
    expect(p).toHaveLength(4);
    const ranges = session.report().panels().map((x) => x.color?.range);
    expect(new Set(ranges.map((r) => JSON.stringify(r))).size).toBe(1);
    expect(session.report().panels().map((x) => x.label)).toEqual(["G001", "G002", "G003", "G004"]);
    await session.setScale("own");
    const own = session.report().panels().map((x) => x.color?.range[1]);
    const index = await (await opened()).ds.geneIndex("000");
    expect(own).toEqual([0, 1, 2, 3].map((i) => index.max[i]));
    // moving one moves all: they share the camera
    session.zoom(2);
    const cams = panelsOf(calls).map((x) => JSON.stringify(x.camera));
    expect(new Set(cams).size).toBe(1);
  });

  it("falls back to the mean, and says so, for more than nine genes", async () => {
    const { session, calls } = await opened();
    await session.addText(Array.from({ length: 10 }, (_, i) => `G00${i}`.replace("G000", "G010")).join(" "));
    await session.setFacets(true);
    expect(session.notice.value).toBe(FACET_NOTICE);
    expect(panelsOf(calls)).toHaveLength(1);
  });

  it("mixes three channels, each scaled by its own gene's largest value, as one panel or as one panel each", async () => {
    const { session, calls, ds } = await opened();
    await session.addText("G001 G002 G003 G004");
    await session.setRgb(true);
    expect(session.channels.value).toEqual(["G001", "G002", "G003"]);
    const one = panelsOf(calls)[0] as PanelSpec;
    expect(one.coloring.kind).toBe("rgb");
    if (one.coloring.kind !== "rgb") return;
    const index = await ds.geneIndex("000");
    expect(Array.from(one.coloring.max)).toEqual([index.max[0], index.max[1], index.max[2]]);
    await session.setLayout("split");
    expect(panelsOf(calls)).toHaveLength(3);
    // G is left empty, then the others are the panels; leaving adds the channel genes to the list
    await session.setChannel(1, null);
    expect(panelsOf(calls)).toHaveLength(2);
    await session.setChannel(2, "g009");
    expect(session.channels.value).toEqual(["G001", null, "G009"]);
    await session.setRgb(false);
    expect(session.genes.value).toEqual(["G001", "G002", "G003", "G004", "G009"]);
  });

  it("draws the highest values last when asked, and in the order of the cells when not", async () => {
    const { session, calls } = await opened();
    await session.addText("G001");
    const order = calls.orders.at(-1);
    expect(order).not.toBeNull();
    const values = (panelsOf(calls)[0]?.coloring as { values: Float32Array }).values;
    const o = session.report().drawOrder(0, 300);
    for (let i = 1; i < o.length; i++) expect(values[o[i] as number] as number).toBeGreaterThanOrEqual(values[o[i - 1] as number] as number);
    await session.setTopFirst(false);
    expect(calls.orders.at(-1)).toBeNull();
    expect(session.report().drawOrder(0, 3)).toEqual([0, 1, 2]);
  });
});

it("evicts old dense columns, keeps recently used genes and reloads exact values", async () => {
  const { session } = await opened();
  const first = await session.column("G001");
  const second = await session.column("G002");
  for (let i = 3; i <= 16; i++) await session.column("G" + String(i).padStart(3, "0"));
  expect(await session.column("G001")).toBe(first);
  await session.column("G017");
  const again = await session.column("G002");
  expect(again).not.toBe(second);
  expect(again).toEqual(second);
  session.dispose();
});
