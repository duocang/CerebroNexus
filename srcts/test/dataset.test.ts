// W-04: the catalog and the open data set, over the store, workers and a real
// HTTP server serving the sample.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ProtocolError } from "@cnx/protocol";
import type { DatasetEntry } from "@cnx/protocol";
import { Catalog } from "@cnx/dataset";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { nodeWorkerFactory, SAMPLES, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

interface Expected {
  arrays: Record<string, { values: (number | null)[] }>;
  texts: Record<string, string[]>;
  genes: Record<string, Record<string, { rows: number[]; values: number[] }>>;
}
const bytesOf = async (rel: string) => new Uint8Array(await readFile(path.join(SAMPLES, rel)));
const expected = JSON.parse(new TextDecoder().decode(await bytesOf("expected.json"))) as Expected;

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;

const entries = (): DatasetEntry[] => [
  { key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` },
  { key: "other", label: "Other", fingerprint: "cnx1-bbbb", base_url: `${server.url}/tiny.cnx` },
];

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

const hits = (rel: string) => server.hits.get(`/tiny.cnx/${rel}`) ?? 0;

describe("the open data set", () => {
  it("reads the manifest and the addresses of its resources", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const ds = c.select("tiny");
    const m = await ds.manifest();
    expect(m.n_cells).toBe(300);
    expect(ds.url({ path: "proj/000.f32" })).toBe(`${server.url}/tiny.cnx/proj/000.f32`);
    expect(await ds.manifest()).toBe(m);
  });

  it("keeps an address that is already whole, as a derived value's is", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const ds = c.select("tiny");
    for (const whole of ["/cnx-data/derived/fp/x.png", "http://host/x.png", "https://host/x.png", "//host/x.png"]) expect(ds.url({ path: whole })).toBe(whole);
    expect(ds.url({ path: "images/0.png" })).toBe(`${server.url}/tiny.cnx/images/0.png`);
  });

  it("gives arrays, text and packed files as the manifest describes them", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const ds = c.select("tiny");
    const m = await ds.manifest();
    const names = await ds.cellNames();
    expect(names).toEqual(expected.texts["cells/names.txt.gz"]);
    const proj = await ds.array(m.projections[0]!.res);
    expect(proj).toBeInstanceOf(Float32Array);
    expect(proj.length).toBe(m.n_cells * m.projections[0]!.dims);
    const col = m.meta[0]!;
    const codes = await ds.array(col.res as never);
    expect(codes.length).toBe(m.n_cells);
    const parts = await ds.packed(m.expression[0]!.index as never);
    expect(Object.keys(parts)).toEqual(["chunk", "offset", "nnz", "max", "mean"]);
  });

  it("refuses an array that is not one, and a packed file that is not one", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const ds = c.select("tiny");
    const m = await ds.manifest();
    await expect(ds.array(m.cells.names as never)).rejects.toThrow(ProtocolError);
    await expect(ds.packed(m.cells.names as never)).rejects.toThrow(/not a packed/);
  });

  it("gives the rows and values of any gene of a feature space", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const ds = c.select("tiny");
    const m = await ds.manifest();
    for (const e of m.expression) {
      const genes = await ds.geneNames(e.id);
      expect(genes.length).toBe(e.n_genes);
      for (const g of [0, 7, genes.length - 1]) {
        const rec = await ds.geneRecord(e.id, g);
        const want = expected.genes[e.id]![genes[g]!]!;
        expect(Array.from(rec.rows)).toEqual(want.rows);
        expect(Array.from(rec.values)).toEqual(want.values.map(Math.fround));
      }
    }
    await expect(ds.geneRecord("000", 5000)).rejects.toThrow(/no gene number/);
    await expect(ds.geneRecord("nope", 0)).rejects.toThrow(/no feature space/);
  });

  it("reads the gene index once however many genes are asked for", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const ds = c.select("tiny");
    const m = await ds.manifest();
    const rel = m.expression[1]!.index.path;
    store.clear();
    const before = hits(rel);
    await Promise.all([0, 1, 2, 3, 4].map((g) => ds.geneRecord(m.expression[1]!.id, g)));
    expect(hits(rel) - before).toBe(1);
  });
});

describe("the catalog", () => {
  it("lists what the server gave and opens one", () => {
    const c = new Catalog(store);
    expect(c.current()).toBeNull();
    c.setEntries(entries());
    expect(c.entries().map((e) => e.key)).toEqual(["tiny", "other"]);
    const a = c.select("tiny");
    expect(c.current()).toBe(a);
    expect(c.select("tiny")).toBe(a);
  });

  it("refuses a key it does not have", () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    expect(() => c.select("missing")).toThrow(/no data set missing/);
  });

  it("tells the listeners the new and the old data set", () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const seen: [string | undefined, string | undefined][] = [];
    const off = c.onChange((cur, prev) => seen.push([cur?.key, prev?.key]));
    c.select("tiny");
    c.select("other");
    c.close();
    off();
    c.select("tiny");
    expect(seen).toEqual([
      ["tiny", undefined],
      ["other", "tiny"],
      [undefined, "other"],
    ]);
  });

  it("keeps the open data set when the list is replaced by one that still has it, and closes it otherwise", () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const a = c.select("tiny");
    c.setEntries(entries());
    expect(c.current()).toBe(a);
    expect(a.closed).toBe(false);
    c.setEntries([entries()[1]!]);
    expect(c.current()).toBeNull();
    expect(a.closed).toBe(true);
  });
});

describe("switching", () => {
  it("what the old data set still waits for is cancelled and does not reach the new one", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const a = c.select("tiny");
    const m = await a.manifest();
    const slow = m.projections[1]!.res.path;
    server.delay(`/tiny.cnx/${slow}`, 300);
    store.clear();
    const waiting = a.array(m.projections[1]!.res);
    await new Promise((r) => setTimeout(r, 60));
    const b = c.select("other");
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
    server.delay(`/tiny.cnx/${slow}`, 0);
    // the new data set asks for the same file and gets its own answer
    const mine = await b.array((await b.manifest()).projections[1]!.res);
    expect(mine.length).toBeGreaterThan(0);
    // the old data set can ask for nothing more
    await expect(a.array(m.projections[0]!.res)).rejects.toMatchObject({ name: "AbortError" });
    expect(a.closed).toBe(true);
    expect(b.closed).toBe(false);
  });

  it("a response that was already on its way when the switch came is harmless", async () => {
    const c = new Catalog(store);
    c.setEntries(entries());
    const a = c.select("tiny");
    const m = await a.manifest();
    store.clear();
    const p = a.array(m.projections[2]!.res);
    p.catch(() => undefined);
    const b = c.select("other");
    const bm = await b.manifest();
    const x = await b.array(bm.projections[2]!.res);
    expect(x.length).toBeGreaterThan(0);
    await new Promise((r) => setTimeout(r, 50));
    expect(c.current()).toBe(b);
  });
});
