// W-03: the store over real worker threads and a real HTTP server.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { chunkPath, parseManifest, readGeneIndex } from "@cnx/protocol";
import type { PackedPart } from "@cnx/protocol";
import { ByteCache, createStore, defaultPoolSize, StoreError, taskKey } from "@cnx/store";
import type { FromWorker, Store, StoreRequest, Task, ToWorker } from "@cnx/store";
import { serve } from "@cnx/store/worker-core";
import type { Port } from "@cnx/store/worker-core";
import { nodeWorkerFactory, SAMPLES, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

interface Expected {
  arrays: Record<string, { values: (number | null)[] }>;
  texts: Record<string, string[]>;
  json: Record<string, string>;
  genes: Record<string, Record<string, { rows: number[]; values: number[] }>>;
}

const read = async (...rel: string[]) => new Uint8Array(await readFile(path.join(SAMPLES, ...rel)));
const expected = JSON.parse(new TextDecoder().decode(await read("expected.json"))) as Expected;
const manifest = parseManifest(await read("tiny.cnx", "manifest.json"));

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
const stores: Store[] = [];

beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
}, 60_000);

afterAll(async () => {
  for (const s of stores) s.close();
  factory.cleanup();
  await server.close();
});

function makeStore(options: { maxBytes?: number; workers?: number; maxInFlight?: number; onRequest?: (r: StoreRequest) => void } = {}): Store {
  const s = createStore({
    ...(options.onRequest === undefined ? {} : { onRequest: options.onRequest }),
    createWorker: factory.create,
    workers: options.workers ?? 2,
    maxBytes: options.maxBytes ?? 64 * 1024 * 1024,
    ...(options.maxInFlight === undefined ? {} : { maxInFlight: options.maxInFlight }),
  });
  stores.push(s);
  return s;
}

const url = (rel: string) => `${server.url}/tiny.cnx/${rel}`;
const hitsOf = (rel: string) => server.hits.get(`/tiny.cnx/${rel}`) ?? 0;
const array = (rel: string, dtype: "f32" | "u8" | "u32" = "f32") => ({
  kind: "array" as const,
  url: url(rel),
  dtype,
  codec: "none" as const,
});

describe("the Viewer manifest preload", () => {
  it("uses the public inline manifest without requesting it", async () => {
    const manifestUrl = url("manifest.json");
    const store = createStore({
      createWorker: factory.create,
      workers: 1,
      maxBytes: 64 * 1024 * 1024,
      inlineManifest: { url: manifestUrl, text: JSON.stringify({ format: "cnx", version: 1 }) },
    });
    stores.push(store);
    const before = hitsOf("manifest.json");
    expect(await store.get({ kind: "json", url: manifestUrl, codec: "none" })).toEqual({ format: "cnx", version: 1 });
    expect(hitsOf("manifest.json")).toBe(before);
  });

  it("uses the document request, shares it and still runs binary reads in the worker", async () => {
    const manifestUrl = url("manifest.json");
    const posted: Task[] = [];
    const store = createStore({
      createWorker: () => {
        const worker = factory.create();
        const send = worker.postMessage.bind(worker);
        worker.postMessage = (message) => {
          if (message.type === "run") posted.push(message.task);
          send(message);
        };
        return worker;
      },
      workers: 1,
      maxBytes: 64 * 1024 * 1024,
      preloadedManifest: manifestUrl,
    });
    stores.push(store);
    const task = { kind: "json", url: manifestUrl, codec: "none" } as const;
    const before = hitsOf("manifest.json");
    const [a, b] = await Promise.all([store.get(task), store.get(task)]);
    expect(a).toBe(b);
    expect(a).toMatchObject({ format: "cnx", version: 1 });
    expect(hitsOf("manifest.json") - before).toBe(1);
    expect(posted).toEqual([]);
    const coords = array("proj/000.f32");
    expect(await store.get(coords)).toBeInstanceOf(Float32Array);
    expect(posted).toEqual([coords]);
  });
});

describe("what a task gives", () => {
  it("an array, as R read it", async () => {
    const store = makeStore();
    const a = await store.get(array("proj/000.f32"));
    const want = expected.arrays["proj/000.f32"]!.values;
    expect(a).toBeInstanceOf(Float32Array);
    expect(a.length).toBe(want.length);
    for (let i = 0; i < want.length; i++) expect(a[i]).toBe(Math.fround(want[i] as number));
  });

  it("text, JSON and packed files", async () => {
    const store = makeStore();
    const names = await store.get({ kind: "text", url: url("cells/names.txt.gz"), codec: "gzip" });
    expect(names).toEqual(expected.texts["cells/names.txt.gz"]);
    const json = await store.get({ kind: "json", url: url("gene_lists.json"), codec: "none" });
    expect(json).toEqual(JSON.parse(expected.json["gene_lists.json"]!));
    const e = manifest.expression[0]!;
    const packed = await store.get({
      kind: "packed",
      url: url(e.index.path),
      codec: "none",
      parts: e.index.parts as PackedPart[],
    });
    expect(Object.keys(packed)).toEqual(["chunk", "offset", "nnz", "max", "mean"]);
    expect(packed["nnz"]).toBeInstanceOf(Uint32Array);
  });

  it("a gene of a chunk, and the genes of one chunk download it once", async () => {
    const store = makeStore({ workers: 3 });
    const e = manifest.expression[0]!;
    const names = expected.texts[e.genes.path]!;
    const index = readGeneIndex(await read("tiny.cnx", e.index.path), e.index.parts as PackedPart[]);
    const chunk0 = chunkPath(e.chunk_path, 0);
    const inChunk = names.map((_, g) => g).filter((g) => index.chunk[g] === 0 && index.nnz[g]! > 0);
    expect(inChunk.length).toBeGreaterThan(1);
    const recs = await Promise.all(
      inChunk.map((g) =>
        store.get({ kind: "gene", url: url(chunk0), offset: index.offset[g]!, nnz: index.nnz[g]! }),
      ),
    );
    inChunk.forEach((g, k) => {
      const want = expected.genes[e.id]![names[g]!]!;
      expect(Array.from(recs[k]!.rows)).toEqual(want.rows);
      expect(Array.from(recs[k]!.values)).toEqual(want.values.map(Math.fround));
    });
    expect(hitsOf(chunk0)).toBe(1);
  });
});

describe("one request for one resource", () => {
  it("twenty calls at once make one request and share the answer", async () => {
    const store = makeStore();
    server.delay("/tiny.cnx/proj/001.f32", 50);
    const all = await Promise.all(Array.from({ length: 20 }, () => store.get(array("proj/001.f32"))));
    expect(hitsOf("proj/001.f32")).toBe(1);
    expect(new Set(all).size).toBe(1);
    expect(store.stats().started).toBe(1);
    expect(store.stats().shared).toBe(19);
  });

  it("a call after the answer is in makes no request", async () => {
    const store = makeStore();
    const before = hitsOf("proj/002.f32");
    await store.get(array("proj/002.f32"));
    await store.get(array("proj/002.f32"));
    expect(hitsOf("proj/002.f32") - before).toBe(1);
  });

  it("two resources are two requests", async () => {
    const store = makeStore();
    await Promise.all([store.get(array("meta/000.u8", "u8")), store.get(array("meta/001.u8", "u8"))]);
    expect(store.stats().started).toBe(2);
  });
});

describe("a request that fails", () => {
  it("is not kept: the next call asks again", async () => {
    const store = makeStore();
    const rel = "proj/000.f32";
    server.fail(`/tiny.cnx/${rel}`, 503);
    const before = hitsOf(rel);
    const bad = await store.get(array(rel)).then(
      () => null,
      (e: unknown) => e,
    );
    expect(bad).toBeInstanceOf(StoreError);
    expect((bad as StoreError).status).toBe(503);
    const good = await store.get(array(rel));
    expect(good.length).toBeGreaterThan(0);
    expect(hitsOf(rel) - before).toBe(2);
  });

  it("a missing file is a 404 with the url in the message", async () => {
    const store = makeStore();
    const e = await store.get(array("proj/999.f32")).then(
      () => null,
      (x: unknown) => x as StoreError,
    );
    expect(e?.status).toBe(404);
    expect(e?.message).toContain("proj/999.f32");
  });

  it("a gzip file that is not gzip is an error, not a hang", async () => {
    const store = makeStore();
    await expect(
      store.get({ kind: "text", url: url("proj/000.f32"), codec: "gzip" }),
    ).rejects.toThrow(/gzip/);
  });
});

describe("a request that is cancelled", () => {
  it("a call that waits in the queue is taken out and never reaches the server", async () => {
    const store = makeStore({ workers: 1, maxInFlight: 1 });
    server.delay("/tiny.cnx/meta/002.u8", 150);
    const slow = store.get(array("meta/002.u8", "u8"));
    const ctl = new AbortController();
    const queued = store.get(array("meta/003.u8", "u8"), { signal: ctl.signal });
    ctl.abort();
    await expect(queued).rejects.toMatchObject({ name: "AbortError" });
    await slow;
    expect(hitsOf("meta/003.u8")).toBe(0);
  });

  it("a call that runs is stopped, the connection is closed, and a later call starts again", async () => {
    const store = makeStore();
    const rel = "meta/004.u8";
    server.delay(`/tiny.cnx/${rel}`, 300);
    const ctl = new AbortController();
    const running = store.get(array(rel, "u8"), { signal: ctl.signal });
    // the request is on the way once the server has seen it
    for (let i = 0; i < 200 && hitsOf(rel) === 0; i++) await new Promise((r) => setTimeout(r, 10));
    ctl.abort();
    await expect(running).rejects.toMatchObject({ name: "AbortError" });
    server.delay(`/tiny.cnx/${rel}`, 0);
    const again = await store.get(array(rel, "u8"));
    expect(again.length).toBe(300);
    expect(hitsOf(rel)).toBe(2);
  });

  it("one caller going away does not take the answer from the other", async () => {
    const store = makeStore();
    const rel = "meta/005.u8";
    server.delay(`/tiny.cnx/${rel}`, 100);
    const ctl = new AbortController();
    const a = store.get(array(rel, "u8"), { signal: ctl.signal });
    const b = store.get(array(rel, "u8"));
    ctl.abort();
    await expect(a).rejects.toMatchObject({ name: "AbortError" });
    expect((await b).length).toBe(300);
    expect(hitsOf(rel)).toBe(1);
  });

  it("a call that is already cancelled does not start anything", async () => {
    const store = makeStore();
    const ctl = new AbortController();
    ctl.abort();
    await expect(store.get(array("meta/006.u8", "u8"), { signal: ctl.signal })).rejects.toMatchObject({
      name: "AbortError",
    });
    expect(store.stats().started).toBe(0);
  });
});

describe("what is kept", () => {
  it("is limited by bytes: the one used longest ago goes first", async () => {
    // a u8 column of the sample is 300 bytes; room for two
    const store = makeStore({ maxBytes: 700 });
    const a = () => store.get(array("meta/000.u8", "u8"));
    const b = () => store.get(array("meta/001.u8", "u8"));
    const c = () => store.get(array("meta/002.u8", "u8"));
    await a();
    await b();
    await a(); // a is the recent one now
    await c(); // b goes
    expect(store.stats().evictions).toBe(1);
    expect(store.stats().bytes).toBe(600);
    const started = store.stats().started;
    await a();
    expect(store.stats().started).toBe(started);
    await b();
    expect(store.stats().started).toBe(started + 1);
  });

  it("an answer larger than the cache is returned and not kept", async () => {
    const store = makeStore({ maxBytes: 100 });
    const x = await store.get(array("proj/000.f32"));
    expect(x.length).toBe(600);
    expect(store.stats().entries).toBe(0);
  });

  it("clear() drops everything", async () => {
    const store = makeStore();
    await store.get(array("proj/000.f32"));
    store.clear();
    expect(store.stats().entries).toBe(0);
  });
});

describe("the byte cache", () => {
  it("keeps the byte count and replaces a key", () => {
    const c = new ByteCache<string>(10);
    c.set("a", "x", 4);
    c.set("b", "y", 4);
    c.set("a", "z", 6); // replaces a; b (4) + a (6) = 10 fits
    expect(c.bytes).toBe(10);
    expect(c.get("a")).toBe("z");
    c.set("c", "w", 3); // over: b, the oldest, goes
    expect(c.has("b")).toBe(false);
    expect(c.evictions).toBe(1);
    c.delete("a");
    expect(c.bytes).toBe(3);
  });
});

describe("keys", () => {
  it("name the resource and how it is decoded", () => {
    const a = taskKey({ kind: "array", url: "u", dtype: "f32", codec: "none" });
    const b = taskKey({ kind: "array", url: "u", dtype: "u32", codec: "none" });
    expect(a).not.toBe(b);
    expect(taskKey({ kind: "gene", url: "u", offset: 1, nnz: 2 })).not.toBe(
      taskKey({ kind: "gene", url: "u", offset: 3, nnz: 2 }),
    );
  });
  it("default pool size: cores less one, at most four", () => {
    expect([1, 2, 4, 16].map(defaultPoolSize)).toEqual([1, 1, 3, 4]);
  });
});

describe("the main thread", () => {
  it("hands the buffers of an answer to the page by transfer, not by copy", async () => {
    const sent: { message: FromWorker; transfer: Transferable[] }[] = [];
    const port: Port = {
      postMessage: (message, transfer) => sent.push({ message, transfer: transfer ?? [] }),
      onmessage: null,
    };
    const bytes = new Uint8Array(await readFile(path.join(SAMPLES, "tiny.cnx", "proj/000.f32")));
    serve(port, {
      fetch: () => Promise.resolve(new Response(bytes)),
    });
    const run = (task: Task, id: number) =>
      new Promise<{ message: FromWorker; transfer: Transferable[] }>((resolve) => {
        const before = sent.length;
        port.onmessage?.({ data: { type: "run", id, task } satisfies ToWorker });
        const t = setInterval(() => {
          if (sent.length > before) {
            clearInterval(t);
            resolve(sent[sent.length - 1]!);
          }
        }, 2);
      });
    const arr = await run({ kind: "array", url: "x", dtype: "f32", codec: "none" }, 1);
    expect(arr.message.type).toBe("done");
    expect(arr.transfer).toHaveLength(1);
    expect(arr.transfer[0]).toBe((arr.message as { result: Float32Array }).result.buffer);
  });

  it("does not import the decoders of the protocol module", async () => {
    // the main-thread files of the store hold types only; the lint rule keeps it so
    const { ESLint } = await import("eslint");
    const lint = new ESLint({ cwd: path.resolve(import.meta.dirname, ".."), ignore: false });
    const code = 'import { gunzip } from "@cnx/protocol";\nexport const x = gunzip;\n';
    const ids = async (file: string) =>
      (await lint.lintText(code, { filePath: path.resolve(import.meta.dirname, "..", file) }))[0]!
        .messages.map((m) => m.ruleId);
    expect(await ids("src/store/store.ts")).toContain("no-restricted-imports");
    expect(await ids("src/store/worker-core.ts")).not.toContain("no-restricted-imports");
  }, 30_000);
});

describe("the request report", () => {
  it("tells of each task once it is over: answered, failed, and not for a cache hit", async () => {
    const seen: StoreRequest[] = [];
    const store = makeStore({ onRequest: (r) => seen.push(r) });
    const rel = "meta/002.u8";
    await store.get(array(rel, "u8"));
    await store.get(array(rel, "u8"));
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ kind: "array", url: url(rel), ok: true, bytes: 300 });
    expect(seen[0]?.ms).toBeGreaterThanOrEqual(0);
    await expect(store.get(array("meta/no-such-file.u8", "u8"))).rejects.toBeDefined();
    expect(seen).toHaveLength(2);
    expect(seen[1]).toMatchObject({ ok: false, bytes: 0 });
    expect(seen[1]?.error).toContain("StoreError");
  });
});
