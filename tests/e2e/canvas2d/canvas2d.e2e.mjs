// FP-11: the pages in a Chrome that cannot make a WebGL2 context (`--disable-3d-apis`), where the Canvas 2D renderer
// draws them (spec 8.7, contract CT-21). The same pages are opened in a Chrome with (software) WebGL2 and the two
// canvases are compared; the rest is what a reader does with the Canvas 2D page: hover, select, save a picture.
// Run with
//
//   CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e npm run e2e:canvas2d
//
// Pictures of the pages in both browsers go to $CNX_E2E_SHOTS (default: catch/rebuild/fpe/shots).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { canvasBox, closeSettings, lassoRect, openSettings, probe, ROOT, settled, startApp, startBrowser } from "../projection/harness.mjs";
import { addGenes, displayMode } from "../expression/helpers.mjs";

const require = createRequire(path.join(ROOT, "srcts", "package.json"));
const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/fpe/shots";
mkdirSync(SHOTS, { recursive: true });

let app;
let gl;
let flat;
before(async () => {
  app = await startApp();
  gl = await startBrowser();
  // no WebGL at all: `getContext("webgl2")` gives null, so the page takes the Canvas 2D renderer
  flat = await require("playwright-core").chromium.launch({
    channel: process.env.CNX_E2E_CHANNEL ?? "chrome",
    headless: true,
    args: ["--disable-3d-apis"],
  });
});
after(async () => {
  await gl?.close();
  await flat?.close();
  await app?.stop();
});

/** A page on `query` of the app in `browser`, settled. */
async function open(browser, query, quiet = 600) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.url}?${query}`, { waitUntil: "networkidle" });
  await settled(page, quiet);
  return page;
}

/** The same page in both browsers. */
const both = async (query, quiet) => ({ gl: await open(gl, query, quiet), flat: await open(flat, query, quiet) });
const closeBoth = async (pages) => Promise.all([pages.gl.close(), pages.flat.close()]);
const clean = (page) => assert.deepEqual(page.problems, [], "the page raised errors");

/** The canvas of the page as RGBA bytes (a copy on a 2D canvas, which is what a picture of it is made from). */
async function pixels(page) {
  const got = await page.evaluate(() => {
    const c = document.querySelector(".cnx-canvas-frame canvas");
    const copy = document.createElement("canvas");
    copy.width = c.width;
    copy.height = c.height;
    const g = copy.getContext("2d");
    g.drawImage(c, 0, 0);
    const d = g.getImageData(0, 0, copy.width, copy.height).data;
    let s = "";
    for (let i = 0; i < d.length; i += 30000) s += String.fromCharCode.apply(null, d.subarray(i, Math.min(d.length, i + 30000)));
    return { w: copy.width, h: copy.height, b64: btoa(s) };
  });
  return { w: got.w, h: got.h, data: Buffer.from(got.b64, "base64") };
}

/** The share of the pixels that differ by more than 64 in some channel, and the share of the canvas that is not blank. */
function compare(a, b) {
  assert.equal(a.w, b.w);
  assert.equal(a.h, b.h);
  let far = 0;
  let inked = 0;
  for (let p = 0; p < a.w * a.h; p++) {
    let most = 0;
    for (let ch = 0; ch < 4; ch++) most = Math.max(most, Math.abs(a.data[p * 4 + ch] - b.data[p * 4 + ch]));
    if (most > 64) far++;
    if (b.data[p * 4 + 3] > 0) inked++;
  }
  return { far: far / (a.w * a.h), drawn: inked / (a.w * a.h) };
}

/** How many of the cells show the colour the probe says they are drawn with (the canvas keeps colours apart from their alpha), at the place their coordinates give them in `img`. */
async function showOwnColour(page, img) {
  const rows = Array.from({ length: 300 }, (_, i) => i);
  const [colors, coords] = await page.evaluate((r) => [window.__cnxProbe.colorOf(0, r), window.__cnxProbe.coords(0, r)], rows);
  const cam = (await probe(page)).panels[0].camera;
  let match = 0;
  rows.forEach((r, k) => {
    const x = Math.round(((coords[k][0] - cam.x0) / (cam.x1 - cam.x0)) * img.w);
    const y = Math.round(((cam.y1 - coords[k][1]) / (cam.y1 - cam.y0)) * img.h);
    const at = (y * img.w + x) * 4;
    const want = [1, 3, 5].map((i) => parseInt(colors[k].slice(i, i + 2), 16));
    if (x >= 0 && y >= 0 && x < img.w && y < img.h && img.data[at + 3] > 0 && want.every((v, c) => Math.abs(v - img.data[at + c]) <= 12)) match++;
  });
  return match;
}

const gpu = (page) => page.evaluate(() => window.__cnxProbe.gpu());

/** Compares the two canvases of a pair of pages, keeps a picture of each, and says the Canvas 2D one is what it is. */
async function same(pages, name, tolerance) {
  assert.deepEqual(await gpu(pages.gl), { webgl2: true, software: true, backend: "webgl2", capped: 0 });
  assert.deepEqual(await gpu(pages.flat), { webgl2: false, software: true, backend: "canvas2d", capped: 0 });
  const a = await pixels(pages.gl);
  const b = await pixels(pages.flat);
  const d = compare(a, b);
  await pages.gl.screenshot({ path: path.join(SHOTS, `${name}-webgl2.png`) });
  await pages.flat.screenshot({ path: path.join(SHOTS, `${name}-canvas2d.png`) });
  console.log(`${name}: ${(d.far * 100).toFixed(2)}% of the pixels differ, ${(d.drawn * 100).toFixed(1)}% of the canvas is drawn in the Canvas 2D page`);
  assert.ok(d.drawn > 0.003, `the Canvas 2D page drew ${(d.drawn * 100).toFixed(1)}% of its canvas`);
  assert.ok(d.far < tolerance, `${(d.far * 100).toFixed(2)}% of the pixels differ from the WebGL2 page`);
  const panels = await Promise.all([probe(pages.gl), probe(pages.flat)]);
  assert.deepEqual(panels[1].panels.map((p) => [p.state, p.nPoints, p.nVisible]), panels[0].panels.map((p) => [p.state, p.nPoints, p.nVisible]));
  assert.ok(panels[1].panels.every((p) => p.state === "ready"));
  assert.deepEqual(panels[1].errors, []);
}

describe("CT-21 the pages in a browser that cannot make WebGL2", () => {
  test("Projection: the cells are drawn where and in the colours the WebGL2 page has them", async () => {
    const pages = await both("page=projection&dataset=a");
    await same(pages, "projection", 0.05);
    // what the probe says a cell is drawn with is what is on the canvas, at the cell's place
    // (cells that lie under others are not seen at their own place)
    const match = await showOwnColour(pages.flat, await pixels(pages.flat));
    assert.ok(match > 150, `${match} of 300 cells show their own colour at their own place`);
    clean(pages.flat);
    await closeBoth(pages);
  });

  test("Gene expression: a gene on the ramp, and three genes as red, green and blue", async () => {
    const pages = await both("page=gene_expression&dataset=a", 500);
    await same(pages, "expression-none", 0.05);
    await Promise.all([addGenes(pages.gl, "G001"), addGenes(pages.flat, "G001")]);
    await same(pages, "expression-gene", 0.05);
    const [a, b] = await Promise.all([probe(pages.gl), probe(pages.flat)]);
    assert.deepEqual(b.panels[0].color, a.panels[0].color);
    await Promise.all([addGenes(pages.gl, "G002,G003"), addGenes(pages.flat, "G002,G003")]);
    await Promise.all([displayMode(pages.gl, "RGB co-expression"), displayMode(pages.flat, "RGB co-expression")]);
    assert.equal((await probe(pages.flat)).panels[0].colorBy.kind, "rgb");
    await same(pages, "expression-rgb", 0.05);
    clean(pages.flat);
    await closeBoth(pages);
  });

  test("Spatial: one section with the picture behind its cells, and the outlines of its cells", async () => {
    const pages = await both("page=spatial&dataset=a", 800);
    for (const page of [pages.gl, pages.flat]) {
      const box = page.locator(".cnx-multiselect label, .cnx-multiselect .cnx-option", { hasText: "s_b" }).locator("input").first();
      if (await box.isChecked()) await box.click();
      await settled(page, 800);
    }
    const s = await probe(pages.flat);
    assert.equal(s.panels.length, 1);
    assert.equal(s.panels[0].image.id, "000", "the section's picture is behind the cells");
    // the picture is a gradient of saturated colours over most of the panel: far more than the cells alone
    const ink = async (page) => {
      const img = await pixels(page);
      let colourful = 0;
      for (let p = 0; p < img.w * img.h; p++) {
        const r = img.data[p * 4];
        const g = img.data[p * 4 + 1];
        const b = img.data[p * 4 + 2];
        if (Math.max(r, g, b) - Math.min(r, g, b) > 60) colourful++;
      }
      return colourful / (img.w * img.h);
    };
    assert.ok((await ink(pages.flat)) > 0.1, "a picture behind the cells");
    await same(pages, "spatial-picture", 0.12);
    // the cell outlines are lines over the cells (the switch of the Settings drawer)
    for (const page of [pages.gl, pages.flat]) {
      await openSettings(page);
      await page.locator("label", { hasText: "Cell boundaries" }).locator("input").check();
      await page.locator(".cnx-drawer[aria-label=Settings]").focus();
      await closeSettings(page);
      await settled(page, 800);
      await new Promise((r) => setTimeout(r, 500));
    }
    const o = (await probe(pages.flat)).panels[0].overlays.boundaries;
    assert.equal(o.on, true);
    assert.ok(o.polygons > 0);
    await same(pages, "spatial-outlines", 0.12);
    clean(pages.flat);
    await closeBoth(pages);
  });

  test("Linked views: the panels of the page, two at a time as in any browser without a GPU", async () => {
    const pages = await both("page=linked_views&dataset=a", 800);
    const s = await probe(pages.flat);
    assert.equal(s.panels.length, 2);
    await same(pages, "linked", 0.06);
    clean(pages.flat);
    await closeBoth(pages);
  });
});

describe("VP-05b the Preferences' GPU acceleration switch", () => {
  const backend = async (page) => (await page.evaluate(() => window.__cnxProbe.gpu())).backend;
  const lit = async (page) => (await probe(page)).panels.every((p) => p.state === "ready");

  test("off draws the open page on a 2D canvas, on draws it with WebGL2 again, and the page keeps working", async () => {
    const page = await open(gl, "page=projection&dataset=a");
    assert.equal(await backend(page), "webgl2");
    // the switch for the panel limit is for a browser without a GPU: whether this one has the switch, turning GPU acceleration off gives it
    const showAll = page.locator(".cnx-switch[data-switch='Show all panels']");
    const before = await showAll.count();
    await page.locator(".cnx-switch[data-switch='GPU acceleration'] input").uncheck();
    assert.equal(await showAll.count(), 1);
    await page.waitForFunction(() => window.__cnxProbe.gpu().backend === "canvas2d");
    await settled(page, 600);
    assert.ok(await lit(page), "the panels are ready on the 2D canvas");
    const img = await pixels(page);
    let inked = 0;
    for (let p = 0; p < img.w * img.h; p++) if (img.data[p * 4 + 3] > 0) inked++;
    assert.ok(inked / (img.w * img.h) > 0.003, "the 2D canvas has the cells on it");
    // a lasso still selects
    await page.locator(".cnx-tools button[aria-label^=\"Lasso select\"]").first().click();
    await lassoRect(page, [0.3, 0.3], [0.7, 0.7]);
    await settled(page, 500);
    assert.ok((await probe(page)).selection.n > 0);
    await page.locator(".cnx-switch[data-switch='GPU acceleration'] input").check();
    await page.waitForFunction(() => window.__cnxProbe.gpu().backend === "webgl2");
    await settled(page, 600);
    assert.ok(await lit(page));
    assert.equal(await showAll.count(), before);
    clean(page);
    await page.close();
  });
});

describe("CT-21 what a reader does on the Canvas 2D page", () => {
  /** The pixel of a row on the page, from its coordinates and the camera. */
  async function pixelOf(page, row) {
    const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), row);
    const cam = (await probe(page)).panels[0].camera;
    const b = await canvasBox(page);
    return [b.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * b.w, b.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * b.h];
  }

  test("hovering a cell shows its card, a click keeps it and selects the cell", async () => {
    const page = await open(flat, "page=projection&dataset=a");
    const [x, y] = await pixelOf(page, 30);
    await page.mouse.move(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "hover" && window.__cnxProbe.card().title !== null);
    const hovered = await page.evaluate(() => window.__cnxProbe.card());
    assert.equal(typeof hovered.row, "number");
    await page.mouse.click(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "pinned");
    assert.deepEqual((await probe(page)).selection.rows, [hovered.row]);
    clean(page);
    await page.close();
  });

  test("a lasso selects the cells inside it, and the selected cells are what the page says", async () => {
    const page = await open(flat, "page=projection&dataset=a");
    await page.locator(".cnx-tools button[aria-label^=\"Lasso select\"]").first().click();
    await lassoRect(page, [0.3, 0.3], [0.7, 0.7]);
    await settled(page, 500);
    const s = await probe(page);
    assert.ok(s.selection.n > 0, "something was selected");
    const cam = s.panels[0].camera;
    const inside = await page.evaluate((r) => window.__cnxProbe.coords(0, r), s.selection.rows);
    // the lasso is a square of the middle 40% of the canvas (its last corner is a hair off the first)
    const fx = (x) => (x - cam.x0) / (cam.x1 - cam.x0);
    const fy = (y) => (cam.y1 - y) / (cam.y1 - cam.y0);
    for (const [x, y] of inside) assert.ok(fx(x) > 0.29 && fx(x) < 0.71 && fy(y) > 0.29 && fy(y) < 0.71, `(${fx(x).toFixed(2)}, ${fy(y).toFixed(2)})`);
    assert.equal(s.panels[0].nSelected, s.selection.n);
    clean(page);
    await page.close();
  });

  test("the PNG of the panel is the size of the canvas and has the colours of the legend on it", async () => {
    const page = await open(flat, "page=projection&dataset=a");
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".cnx-tools button[aria-label=\"Download PNG\"]").click()]);
    assert.match(download.suggestedFilename(), /^projection-umap-\d{8}-\d{6}\.png$/);
    const bytes = readFileSync(await download.path());
    assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG");
    const canvas = await page.$eval(".cnx-canvas-frame canvas", (c) => ({ w: c.width, h: c.height }));
    assert.equal(bytes.readUInt32BE(16), canvas.w);
    assert.equal(bytes.readUInt32BE(20), canvas.h);
    writeFileSync(path.join(SHOTS, "projection-canvas2d-export.png"), bytes);
    const out = await page.evaluate(() => window.__cnxProbe.lastExport());
    assert.equal(out.kind, "png");
    // the picture is the canvas on its background: the points are on it, each pixel as the canvas has it over the
    // page's background (the legend's box is on the picture and not on the canvas)
    const img = await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
      let s = "";
      for (let i = 0; i < d.length; i += 30000) s += String.fromCharCode.apply(null, d.subarray(i, Math.min(d.length, i + 30000)));
      return { w: bmp.width, h: bmp.height, b64: btoa(s) };
    }, bytes.toString("base64"));
    const png = Buffer.from(img.b64, "base64");
    const live = await pixels(page);
    assert.equal(img.w, live.w);
    const bg = [...png.subarray(0, 3)];
    let compared = 0;
    let off = 0;
    for (let p = 0; p < live.w * live.h; p++) {
      const x = p % live.w;
      const y = Math.floor(p / live.w);
      if (x >= live.w - 260 && y < 170) continue;
      if (y >= live.h - 30 && x < 300) continue;
      const a = live.data[p * 4 + 3] / 255;
      compared++;
      if ([0, 1, 2].some((c) => Math.abs(png[p * 4 + c] - (live.data[p * 4 + c] * a + bg[c] * (1 - a))) > 6)) off++;
    }
    assert.ok(off / compared < 0.002, `${off} of ${compared} pixels of the picture are not the canvas on its background`);
    const drawn = Array.from({ length: live.w * live.h }, (_, p) => live.data[p * 4 + 3]).filter((v) => v > 0).length;
    assert.ok(drawn > 1000, `${drawn} pixels of the canvas are drawn`);
    assert.deepEqual(out.legend.items.map((i) => i.label), ["B cell", "Myeloid", "NK", "T cell"]);
    clean(page);
    await page.close();
  });
});
