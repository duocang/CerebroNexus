// VIV-12 in a real Chrome: JPEG tiles (WebCodecs), JPEG 2000 and the other
// codecs in real Web Workers, and what the page's main thread does meanwhile.
// Skipped when there is no Chrome, or with CNX_NO_BROWSER=1. Timings are
// reference only: other work runs on the machine.
import { readFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { TileSpec } from "@cnx/store";
import { compress, makeSamples, readData, responseBody, specOf, storedBytes } from "./helpers/tile-encoders";

const HERE = import.meta.dirname;
const SRC = path.resolve(HERE, "..", "src");
const TILES = path.resolve(HERE, "fixtures", "tiles");
const J2K = path.resolve(HERE, "fixtures", "j2k");
const ASSETS = path.resolve(HERE, "..", "assets", "j2k");

let browser: Browser | null = null;
let page: Page | null = null;
let server: http.Server;
let base = "";
const extra = new Map<string, Uint8Array>();

async function bundle(entry: string, define: Record<string, string> = {}): Promise<string> {
  const out = await build({
    entryPoints: [path.join(HERE, "helpers", entry)],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "L",
    platform: "browser",
    target: "es2022",
    alias: { "@cnx": SRC },
    define,
  });
  return out.outputFiles[0]?.text ?? "";
}

beforeAll(async () => {
  if (process.env.CNX_NO_BROWSER === "1") return;
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    res.setHeader("Access-Control-Allow-Origin", "*");
    const send = async () => {
      if (url.pathname === "/page") {
        res.setHeader("Content-Type", "text/html");
        res.end("<!doctype html><html><body></body></html>");
        return;
      }
      const mem = extra.get(url.pathname);
      let body: Uint8Array;
      if (mem !== undefined) body = mem;
      else if (url.pathname.startsWith("/j2k/")) body = await readFile(path.join(ASSETS, path.basename(url.pathname)));
      else if (url.pathname.startsWith("/tiles/")) body = await readFile(path.join(TILES, path.basename(url.pathname)));
      else if (url.pathname.startsWith("/j2kfix/")) body = await readFile(path.join(J2K, path.basename(url.pathname)));
      else {
        res.statusCode = 404;
        res.end();
        return;
      }
      res.end(body);
    };
    void send().catch(() => {
      res.statusCode = 500;
      res.end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true });
  } catch {
    browser = null;
    return;
  }
  page = await browser.newPage();
  page.on("crash", () => console.log("[store-tile] the page crashed"));
  page.on("pageerror", (e) => console.log("[page error]", e.message));
  await page.goto(`${base}/page`);
  await page.addScriptTag({ content: await bundle("tile-browser-page.ts") });
  const worker = await bundle("tile-browser-worker.ts", { __BASE__: JSON.stringify(base) });
  await page.evaluate((src) => {
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const w = globalThis as unknown as { store: unknown; L: { createStore: (o: unknown) => unknown } };
    w.store = w.L.createStore({ createWorker: () => new Worker(url), workers: 3, maxBytes: 1 << 30 });
  }, worker);
}, 120_000);

afterAll(async () => {
  await browser?.close();
  await new Promise<void>((r) => (server ? server.close(() => r()) : r()));
});

interface Case {
  spec: TileSpec;
  expected: number[][];
}
const caseOf = async (name: string) =>
  readData<Case>(path.join(TILES, `${name}.json`));

type Tile = { width: number; height: number; samples: number; data: ArrayLike<number> } | null;

/** Asks the page's store for a tile; also measures the long tasks and the frame gaps of the main thread meanwhile. */
async function ask(tasks: { url: string; spec: TileSpec }[], full = true): Promise<{
  answers: Tile[][];
  longTasks: number;
  maxGap: number;
  ms: number;
}> {
  return (page as Page).evaluate(async ({ list, full }) => {
    const w = globalThis as unknown as {
      store: { get: (t: unknown) => Promise<unknown[]> };
    };
    let longTasks = 0;
    const observer = new PerformanceObserver((l) => (longTasks += l.getEntries().length));
    observer.observe({ type: "longtask", buffered: false });
    let maxGap = 0;
    let last = performance.now();
    let running = true;
    const frame = () => {
      const now = performance.now();
      maxGap = Math.max(maxGap, now - last);
      last = now;
      if (running) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    const t0 = performance.now();
    const answers = (await Promise.all(list.map((t) => w.store.get({ kind: "tile", url: t.url, spec: t.spec })))) as Tile[][];
    const ms = performance.now() - t0;
    running = false;
    await new Promise((r) => setTimeout(r, 120));
    observer.disconnect();
    return {
      answers: answers.map((a) =>
        a.map((t) => {
          if (t === null) return null;
          // a million numbers per tile do not cross to the test; the length and three samples do
          const data = full ? Array.from(t.data) : { 0: t.data[0], 12345: t.data[12345], length: t.data.length };
          return { width: t.width, height: t.height, samples: t.samples, data };
        }),
      ) as never,
      longTasks,
      maxGap,
      ms,
    };
  }, { list: tasks, full });
}

const skip = () => browser === null || page === null;

describe("JPEG tiles in Chrome", () => {
  for (const name of ["rgb-jpeg", "rgb-jpeg-strips"]) {
    it(`${name}: the pixels are those libjpeg (R) reads, within rounding`, async (ctx) => {
      if (skip()) return ctx.skip();
      const c = await caseOf(name);
      const { answers } = await ask([{ url: `${base}/tiles/${name}.bin`, spec: c.spec }]);
      const tile = (answers[0] ?? [])[0];
      expect(tile).not.toBeNull();
      const got = tile?.data ?? [];
      const want = c.expected[0] ?? [];
      // the tile of a strip level is as high as its rows are; the R values are those of the first strip's JPEG only
      const n = Math.min(got.length, want.length);
      expect(n).toBeGreaterThan(100);
      let max = 0;
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const d = Math.abs((got[i] as number) - (want[i] as number));
        max = Math.max(max, d);
        sum += d;
      }
      console.log(`[store-tile] ${name}: ${n} samples compared with libjpeg (R): largest difference ${max}, mean ${(sum / n).toFixed(2)}`);
      // two correct decoders of a lossy format differ by rounding in the IDCT and the chroma upsampling
      expect(max).toBeLessThanOrEqual(8);
      expect(sum / n).toBeLessThan(1);
      expect(tile?.samples).toBe(3);
      if (name.endsWith("strips")) expect(tile?.height).toBe(c.spec.levelHeight);
    });
  }
});

describe("JPEG 2000 in Chrome", () => {
  it("decodes the 16-bit and the 8-bit tile of the old fixtures sample for sample, in the workers", async (ctx) => {
    if (skip()) return ctx.skip();
    const t16 = new Uint8Array(await readFile(path.join(J2K, "j2k-uint16-64.j2k")));
    const t8 = new Uint8Array(await readFile(path.join(J2K, "j2k-uint8-64.j2k")));
    extra.set("/t16.bin", responseBody([t16]));
    extra.set("/t8.bin", responseBody([t8]));
    const spec16 = specOf({ compression: 34712, tileWidth: 64, tileHeight: 64 });
    const { answers } = await ask([
      { url: `${base}/t16.bin`, spec: spec16 },
      { url: `${base}/t8.bin`, spec: { ...spec16, dtype: "u8" } },
    ]);
    const a = (answers[0] ?? [])[0]?.data ?? [];
    const b = (answers[1] ?? [])[0]?.data ?? [];
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        expect(a[y * 64 + x]).toBe((x * 997 + y * 313) % 65536);
        expect(b[y * 64 + x]).toBe((x * 3 + y * 2) % 256);
      }
    }
  });

  it("decodes many tiles at once with the main thread free; time per 64 x 64 tile is on record", async (ctx) => {
    if (skip()) return ctx.skip();
    const spec = specOf({ compression: 34712, tileWidth: 64, tileHeight: 64 });
    const n = 90;
    // different addresses so that the store does not answer from its cache
    const tile = new Uint8Array(await readFile(path.join(J2K, "j2k-uint16-64.j2k")));
    for (let i = 0; i < n; i++) extra.set(`/many${i}.bin`, responseBody([tile]));
    const r = await ask(Array.from({ length: n }, (_, i) => ({ url: `${base}/many${i}.bin`, spec })));
    console.log(
      `[store-tile] JPEG 2000: ${n} tiles of 64 x 64, 16 bit, 3 workers: ${r.ms.toFixed(0)} ms in all (${(r.ms / n).toFixed(1)} ms a tile); long tasks on the main thread: ${r.longTasks}; longest frame gap ${r.maxGap.toFixed(0)} ms (reference)`,
    );
    expect(r.longTasks).toBe(0);
  });
});

// A 1,024 x 1,024 16-bit tile needs an encoder of JPEG 2000 (the repository has none, and the file
// is 600 KB): made with GDAL (terra) by srcts/test/fixtures/j2k/make-big-j2k.R, and given here as
// CNX_J2K_BIG=<folder with j2k-uint16-1024.j2k and .u16>.
describe("a JPEG 2000 tile of 1,024 x 1,024, 16 bit (CNX_J2K_BIG)", () => {
  it("decodes sample for sample; the time is on record", async (ctx) => {
    const dir = process.env.CNX_J2K_BIG;
    if (skip() || dir === undefined || dir === "") return ctx.skip();
    const tile = new Uint8Array(await readFile(path.join(dir, "j2k-uint16-1024.j2k")));
    const expected = new Uint8Array(await readFile(path.join(dir, "j2k-uint16-1024.u16")));
    extra.set("/expected.u16", expected);
    for (let i = 0; i < 12; i++) extra.set(`/j1024-${i}.bin`, responseBody([tile]));
    const spec = specOf({ compression: 34712, tileWidth: 1024, tileHeight: 1024, levelWidth: 1024, levelHeight: 1024 });
    const r = await (page as Page).evaluate(
      async ({ base, spec }) => {
        const w = globalThis as unknown as { store: { get: (t: unknown) => Promise<{ data: Uint16Array }[]> } };
        const want = new Uint16Array(await (await fetch(`${base}/expected.u16`)).arrayBuffer());
        const times: number[] = [];
        let equal = true;
        for (let i = 0; i < 12; i++) {
          const t0 = performance.now();
          const got = (await w.store.get({ kind: "tile", url: `${base}/j1024-${i}.bin`, spec }))[0] as { data: Uint16Array };
          times.push(performance.now() - t0);
          for (let k = 0; k < want.length; k++) {
            if (got.data[k] !== want[k]) {
              equal = false;
              break;
            }
          }
        }
        return { times, equal };
      },
      { base, spec },
    );
    expect(r.equal).toBe(true);
    // the first tile also loads the decoder; the others are the decode and the transfer
    const rest = r.times.slice(1).sort((a, b) => a - b);
    console.log(
      `[store-tile] JPEG 2000 1,024 x 1,024 16 bit: first (with the decoder loaded) ${(r.times[0] as number).toFixed(0)} ms; the others median ${(rest[Math.floor(rest.length / 2)] as number).toFixed(0)} ms, fastest ${(rest[0] as number).toFixed(0)}, slowest ${(rest[rest.length - 1] as number).toFixed(0)} (reference)`,
    );
  }, 120_000);
});

describe("the main thread while tiles of 1,024 x 1,024 decode", () => {
  for (const compression of [5, 8, 32773]) {
    it(`compression ${compression}: no long task`, async (ctx) => {
      if (skip()) return ctx.skip();
      const spec: TileSpec = specOf({
        compression,
        predictor: 2,
        tileWidth: 1024,
        tileHeight: 1024,
        levelWidth: 4096,
        levelHeight: 4096,
      });
      const values = makeSamples("u16", 1024 * 1024, 4);
      const chunk = compress(storedBytes(values, 1024, 1, true, 2), compression);
      const n = 24;
      for (let i = 0; i < n; i++) extra.set(`/big${compression}-${i}.bin`, responseBody([chunk]));
      const r = await ask(Array.from({ length: n }, (_, i) => ({ url: `${base}/big${compression}-${i}.bin`, spec })), false);
      const first = (r.answers[0] ?? [])[0]?.data ?? [];
      expect(first.length).toBe(1024 * 1024);
      expect(first[12345]).toBe(values[12345]);
      expect(first[0]).toBe(values[0]);
      console.log(
        `[store-tile] compression ${compression}: ${n} tiles of 1,024 x 1,024 u16, ${r.ms.toFixed(0)} ms in all; long tasks ${r.longTasks}; longest frame gap ${r.maxGap.toFixed(0)} ms (reference)`,
      );
      expect(r.longTasks).toBe(0);
    }, 120_000);
  }
});
