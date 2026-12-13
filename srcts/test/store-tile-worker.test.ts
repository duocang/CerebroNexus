// VIV-12: tile tasks through the store, over real worker threads and a real
// HTTP server, and the worker's own lookup of the JPEG 2000 decoder.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStore, StoreError } from "@cnx/store";
import type { Store, TileSpec } from "@cnx/store";
import { createCore } from "@cnx/store/worker-core";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { responseBody, specOf } from "./helpers/tile-encoders";

const TILES = path.resolve(import.meta.dirname, "fixtures", "tiles");
const J2K = path.resolve(import.meta.dirname, "fixtures", "j2k");
const ASSETS = path.resolve(import.meta.dirname, "..", "assets", "j2k");

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;

beforeAll(async () => {
  server = await startServer(TILES);
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
}, 60_000);

afterAll(async () => {
  store.close();
  factory.cleanup();
  await server.close();
});

const caseOf = async (name: string) =>
  JSON.parse(await readFile(path.join(TILES, `${name}.json`), "utf8")) as { spec: TileSpec; expected: number[][] };

describe("a tile task", () => {
  it("is fetched, decoded in a worker and answered for each channel", async () => {
    const c = await caseOf("u16-none");
    const answer = await store.get({ kind: "tile", url: `${server.url}/u16-none.bin`, spec: c.spec });
    expect(answer).toHaveLength(2);
    answer.forEach((tile, i) => expect(Array.from(tile?.data ?? [])).toEqual(c.expected[i]));
  });

  it("is asked of the server once for the same address", async () => {
    const c = await caseOf("u16-deflate");
    const task = { kind: "tile" as const, url: `${server.url}/u16-deflate.bin`, spec: c.spec };
    const [a, b] = await Promise.all([store.get(task), store.get(task)]);
    expect(b).toBe(a);
    await store.get(task);
    expect(server.hits.get("/u16-deflate.bin")).toBe(1);
  });

  it("fails with the HTTP status of the server, and the failure is not kept", async () => {
    const spec = specOf();
    const task = { kind: "tile" as const, url: `${server.url}/not-there.bin`, spec };
    const e = await store.get(task).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(StoreError);
    expect((e as StoreError).status).toBe(404);
    server.fail("/u16-none-big.bin", 409);
    const c = await caseOf("u16-none-big");
    const big = { kind: "tile" as const, url: `${server.url}/u16-none-big.bin`, spec: c.spec };
    const f = await store.get(big).catch((x: unknown) => x);
    expect((f as StoreError).status).toBe(409);
    await expect(store.get(big)).resolves.toHaveLength(2);
  });

  it("says so when the body is not a tile response", async () => {
    const e = await store.get({ kind: "tile", url: `${server.url}/make-tiles.R`, spec: specOf() }).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(StoreError);
  });
});

describe("the worker's decoder for JPEG 2000", () => {
  it("is asked for beside the worker script, when the first such tile comes, and not before", async () => {
    const asked: string[] = [];
    const tile = new Uint8Array(await readFile(path.join(J2K, "j2k-uint16-64.j2k")));
    const body = responseBody([tile]);
    const core = createCore({
      fetch: async (url) => {
        asked.push(url);
        if (url.endsWith("openjpeg_decode.js")) return new Response(await readFile(path.join(ASSETS, "openjpeg_decode.js")) as BodyInit);
        if (url.endsWith("openjpeg_decode.wasm")) return new Response(await readFile(path.join(ASSETS, "openjpeg_decode.wasm")) as BodyInit);
        return new Response(body as BodyInit);
      },
    });
    const none = await core.run(
      { kind: "tile", url: "http://x/tile", spec: specOf({ compression: 1, tileWidth: 1, tileHeight: 1 }) },
      new AbortController().signal,
    );
    expect(asked).toEqual(["http://x/tile"]);
    expect(none.result).toBeTruthy();
    const spec = specOf({ compression: 34712, tileWidth: 64, tileHeight: 64 });
    const done = await core.run({ kind: "tile", url: "http://x/tile", spec }, new AbortController().signal);
    const got = (done.result as { data: Uint16Array }[])[0];
    expect(got?.data[64 + 1]).toBe((997 + 313) % 65536);
    expect(asked.filter((u) => u.includes("openjpeg"))).toHaveLength(2);
    expect(asked.find((u) => u.endsWith(".wasm"))).toMatch(/\/j2k\/openjpeg_decode\.wasm$/);
    expect(done.bytes).toBe(64 * 64 * 2);
  });
});
