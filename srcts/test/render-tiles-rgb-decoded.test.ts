// VIV-13f with tiles from the real decoders: the store (in Web Workers, the JPEG through WebCodecs) decodes the
// response bodies of the VIV-12 fixtures (test/fixtures/tiles, written by make-tiles.R from TIFF files, with the values
// the R side reads out of the same bytes), the renderer draws them with software WebGL2, and the panel's pixels are
// compared with the tile the store gave (to 1 of 255) and with what R read (exactly for raw samples; for JPEG to what two
// correct decoders of a lossy format disagree by, as in store-tile-browser.test.ts). Skipped when there is no Chrome,
// or with CNX_NO_BROWSER=1.
import { readFile } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";
import type { Browser, Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fitScale } from "@cnx/state";
import type { TileSpec } from "@cnx/store";
import type * as Lib from "./browser/page-lib";
import { readData } from "./helpers/tile-encoders";

const HERE = import.meta.dirname;
const SRC = path.resolve(HERE, "..", "src");
const TILES = path.resolve(HERE, "fixtures", "tiles");
const ARGS = ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"];

let browser: Browser | null = null;
let page: Page | null = null;
let server: http.Server;
let base = "";

async function bundle(entry: { file: string } | { contents: string }, define: Record<string, string> = {}): Promise<string> {
  const out = await build({
    ...("file" in entry ? { entryPoints: [path.join(HERE, "helpers", entry.file)] } : { stdin: { contents: entry.contents, resolveDir: path.join(HERE, "browser"), loader: "ts" as const } }),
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
    if (url.pathname === "/page") {
      res.setHeader("Content-Type", "text/html");
      res.end("<!doctype html><html><body style='margin:0'></body></html>");
      return;
    }
    if (!url.pathname.startsWith("/tiles/")) {
      res.statusCode = 404;
      res.end();
      return;
    }
    readFile(path.join(TILES, path.basename(url.pathname))).then(
      (body) => res.end(body),
      () => {
        res.statusCode = 500;
        res.end();
      },
    );
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    browser = await chromium.launch({ channel: "chrome", headless: true, args: ARGS });
  } catch {
    browser = null;
    return;
  }
  page = await browser.newPage({ viewport: { width: 640, height: 480 } });
  page.on("pageerror", (e) => console.log("[page error]", e.message));
  await page.goto(`${base}/page`);
  const ok = await page.evaluate(() => document.createElement("canvas").getContext("webgl2") !== null);
  if (!ok) {
    await browser.close();
    browser = null;
    return;
  }
  // the render module and the store in one page; the store's workers come from a blob (no JPEG 2000 here)
  await page.addScriptTag({ content: await bundle({ contents: `export * from "./page-lib"; export { createStore } from "@cnx/store";` }) });
  const worker = await bundle({ file: "tile-browser-worker.ts" }, { __BASE__: JSON.stringify(base) });
  await page.evaluate((src) => {
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    const w = globalThis as unknown as { store: unknown; L: { createStore: (o: unknown) => unknown } };
    w.store = w.L.createStore({ createWorker: () => new Worker(url), workers: 2, maxBytes: 1 << 28 });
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
const caseOf = (name: string) => readData<Case>(path.join(TILES, `${name}.json`));
const skip = () => browser === null || page === null;

interface Drawn {
  /** The tile the store gave: its size and samples. */
  tile: { width: number; height: number; samples: number; data: number[] };
  /** The panel, `scale` pixels to a picture pixel, RGBA, top row first. */
  pixels: number[];
  width: number;
  height: number;
  tilesDrawn: number;
  tileUploads: number;
}

/**
 * Has the store decode the tile `name`, gives it to a renderer as tile (`tx`, `ty`) of a colour picture of `level`'s size
 * with tiles of `tileW` x `tileH`, and draws the picture at `scale` panel pixels per picture pixel.
 */
async function drawDecoded(name: string, c: Case, tx: number, ty: number, scale: number): Promise<Drawn> {
  const s = c.spec;
  return (page as Page).evaluate(
    async ({ url, spec, tx, ty, scale, zoom }) => {
      const w = globalThis as unknown as {
        store: { get: (t: unknown) => Promise<unknown[]> };
        L: typeof Lib;
      };
      const tile = (await w.store.get({ kind: "tile", url, spec }))[0] as { width: number; height: number; samples: 1 | 3 | 4; data: Uint8Array };
      const width = spec.levelWidth;
      const height = spec.levelHeight;
      const pw = width * scale;
      const ph = height * scale;
      const r = w.L.mount(pw, ph);
      const bounds: [[number, number], [number, number]] = [[0, width], [0, height]];
      r.addSpace("s", { xy: new Float32Array([0, 0, width, height]), rank: new Uint32Array([0, 1]), bounds, yDown: true });
      const layer = {
        id: "decoded",
        matrix: [1, 0, 0, 1, 0, 0] as const,
        opacity: 1,
        width,
        height,
        dtype: spec.dtype,
        rgb: true,
        levels: [{ width, height, tileW: spec.tileWidth, tileH: spec.tileHeight }],
        channels: [{ index: 0, visible: true, color: "#ffffff", min: 0, max: 255, colormap: null, side: "both" as const }],
        plane: { z: 0, t: 0 },
      };
      r.setPanel("p", {
        space: "s",
        rect: { x: 0, y: 0, width: pw, height: ph },
        camera: { kind: "2d", cx: width / 2, cy: height / 2, zoom, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" },
        size: 1,
        opacity: 1,
        share: 0,
        tiles: layer,
      } as never);
      r.putTile("decoded", { level: 0, x: tx, y: ty, z: 0, t: 0, channel: 0 }, tile as never);
      r.flush();
      const px = Array.from(r.snapshot({ x: 0, y: 0, width: pw, height: ph }));
      return { tile: { width: tile.width, height: tile.height, samples: tile.samples, data: Array.from(tile.data) }, pixels: px, width: pw, height: ph, tilesDrawn: r.stats.tilesDrawn, tileUploads: r.stats.tileUploads };
    },
    { url: `${base}/tiles/${name}.bin`, spec: s, tx, ty, scale, zoom: scale / fitScale([[0, s.levelWidth], [0, s.levelHeight]], { width: s.levelWidth * scale, height: s.levelHeight * scale }) },
  ).then((d) => ({ ...(d as Drawn) }));
}

/** Compares the panel's pixels (one per picture pixel) in a rectangle of the picture with the samples of a tile whose first sample is at `(x0, y0)`. */
function against(d: Drawn, data: ArrayLike<number>, samples: number, tileW: number, x0: number, y0: number, rows: number, cols: number): { max: number; mean: number; n: number } {
  let max = 0;
  let sum = 0;
  let n = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      for (let k = 0; k < 3; k++) {
        const got = d.pixels[((y0 + j) * d.width + (x0 + i)) * 4 + k] as number;
        const want = data[(j * tileW + i) * samples + k] as number;
        const diff = Math.abs(got - want);
        max = Math.max(max, diff);
        sum += diff;
        n += 1;
      }
    }
  }
  return { max, mean: sum / n, n };
}

describe("colour tiles from the real decoders, drawn with WebGL2", () => {
  it("draws a raw 8-bit tile exactly as R read it, and only the rows of the picture", async (ctx) => {
    if (skip()) return ctx.skip();
    const c = await caseOf("rgb-none");
    // tile (1, 1) of tiles of 16 x 16 in a picture of 40 x 30: it starts at (16, 16) and has 14 rows that are picture
    const d = await drawDecoded("rgb-none", c, 1, 1, 1);
    expect(d.tile.samples).toBe(3);
    expect(d.tile.width).toBe(16);
    const want = c.expected[0] as number[];
    expect(want.length).toBe(16 * 16 * 3);
    const diff = against(d, want, 3, 16, 16, 16, 14, 16);
    console.log(`[render-tiles-rgb] rgb-none: ${diff.n} samples against what R read: largest difference ${diff.max}`);
    expect(diff.max).toBeLessThanOrEqual(1);
    // the same tile as the store gave it
    expect(against(d, d.tile.data, 3, 16, 16, 16, 14, 16).max).toBeLessThanOrEqual(1);
    // nothing outside the tile (the other tiles were not given), and not the two rows past the picture (there are none: 16 + 14 = 30)
    expect(d.pixels.slice(0, 4)).toEqual([0, 0, 0, 0]);
    expect(d.pixels.slice((20 * 40 + 5) * 4, (20 * 40 + 5) * 4 + 4)).toEqual([0, 0, 0, 0]);
    expect(d.pixels[(20 * 40 + 20) * 4 + 3]).toBe(255);
    expect(d.tilesDrawn).toBe(1);
  });

  for (const name of ["rgb-jpeg", "rgb-jpeg-strips"]) {
    it(`draws the ${name} tile as the store decoded it, and within the JPEG decoders' rounding of what R read`, async (ctx) => {
      if (skip()) return ctx.skip();
      const c = await caseOf(name);
      const strips = name.endsWith("strips");
      const w = c.spec.tileWidth;
      const d = await drawDecoded(name, c, strips ? 0 : 1, 0, 1);
      expect(d.tile.samples).toBe(3);
      // a strip level is one tile wide and as high as the rows that exist (30), not the 256 of a virtual tile
      expect(d.tile.height).toBe(strips ? 30 : 16);
      const x0 = strips ? 0 : 16;
      const ours = against(d, d.tile.data, 3, w, x0, 0, d.tile.height, w);
      expect(ours.max).toBeLessThanOrEqual(1);
      // what R read (libjpeg): the first strip's JPEG for a strip level (its 16 rows), the whole tile otherwise
      const want = c.expected[0] as number[];
      const rows = Math.min(want.length / 3 / w, d.tile.height);
      const theirs = against(d, want, 3, w, x0, 0, rows, w);
      console.log(`[render-tiles-rgb] ${name}: ${theirs.n} samples against libjpeg (R): largest difference ${theirs.max}, mean ${theirs.mean.toFixed(2)}; against the decoded tile: largest ${ours.max}`);
      expect(theirs.max).toBeLessThanOrEqual(8);
      expect(theirs.mean).toBeLessThan(1);
      // every picture pixel of the tile is drawn, opaque
      for (let j = 0; j < d.tile.height; j++) expect(d.pixels[(j * d.width + x0 + 3) * 4 + 3], `row ${j}`).toBe(255);
    });
  }

  it("draws the strip tile enlarged 8:1 without stretching the 30 rows over the 256 of a virtual tile", async (ctx) => {
    if (skip()) return ctx.skip();
    const c = await caseOf("rgb-jpeg-strips");
    const d = await drawDecoded("rgb-jpeg-strips", c, 0, 0, 8);
    expect(d.tile.height).toBe(30);
    // the panel is 320 x 240: row 29 of the picture ends at its bottom edge; a tile stretched to 256 rows would end at row 2
    for (const j of [0, 15, 16, 29]) {
      for (const i of [0, 7, 39]) {
        const got = [0, 1, 2].map((k) => d.pixels[((j * 8 + 4) * d.width + i * 8 + 4) * 4 + k] as number);
        const want = [0, 1, 2].map((k) => d.tile.data[(j * 40 + i) * 3 + k] as number);
        for (let k = 0; k < 3; k++) expect(Math.abs((got[k] as number) - (want[k] as number)), `picture pixel ${i},${j}`).toBeLessThanOrEqual(1);
      }
    }
  });
});
