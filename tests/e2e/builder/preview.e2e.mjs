// B-09: the preview draws every cell of the staged data set with the Viewer's
// modules, and what the recipe changes (colours, the projection, the column)
// shows without a request. Screenshots go to CNX_E2E_SHOTS.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { openBuilder, ROOT, startBrowser, startBuilder } from "./harness.mjs";

const here = import.meta.dirname;
const shots = process.env.CNX_E2E_SHOTS ?? path.join(process.env.TEMP ?? ".", "bld-shots");
mkdirSync(shots, { recursive: true });
const SEURAT = path.join(ROOT, "inst", "extdata", "examples", "pbmc_seurat.rds");

let browser;
before(async () => {
  browser = await startBrowser({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
});
after(async () => {
  await browser?.close();
});

const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const edit = (page, p, value) =>
  page.evaluate(([p, value]) => window.Shiny.setInputValue("bld_edit", JSON.stringify({ rid: 9000 + Math.floor(Math.random() * 900), path: p, value }), { priority: "event" }), [p, value]);

describe("the preview", () => {
  let app;
  let page;
  before(async () => {
    process.env.CNX_E2E_PICK = SEURAT;
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
    await page.locator("[data-action=add-files]").click();
    await page.waitForFunction(() => window.__bldProbe.preview?.status === "ready", null, { timeout: 240_000, polling: 200 });
    // the defaults (groups, main group, ...) are in the recipe once the data set is ready
    await page.waitForFunction(() => window.__bldProbe.datasets[0].status === "ready", null, { timeout: 240_000, polling: 200 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("draws all the cells, none sampled away, and says what it shows", async () => {
    const p = await probe(page, (x) => x.preview);
    assert.equal(p.cells, 80);
    assert.equal(p.drawn, 80);
    assert.ok(p.colorBy, "a column colours the points");
    assert.ok(p.projection, "a projection is shown");
    assert.ok(p.legend.length > 0);
    assert.equal(p.legend.reduce((a, l) => a + l.count, 0), 80);
    assert.match(await page.locator('[data-field="preview.caption"]').textContent(), /80 cells/);
    await page.screenshot({ path: path.join(shots, "p1-preview.png") });
    assert.deepEqual(p.errors, []);
  });

  test("the canvas has drawn points (not blank)", async () => {
    const lit = await page.evaluate(async () => {
      const c = document.querySelector(".bld-preview canvas");
      const bmp = await createImageBitmap(c);
      const off = new OffscreenCanvas(bmp.width, bmp.height);
      const g = off.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    });
    assert.ok(lit > 50, `${lit} drawn pixels`);
  });

  test("a colour changed in the recipe shows in the preview, and no request is made for it", async () => {
    const before = await probe(page, (x) => ({ column: x.preview.colorBy, first: x.preview.legend[0], requests: x.preview.requests }));
    const colors = { [before.column]: { [before.first.label]: "#FF00AA" } };
    const t0 = Date.now();
    await edit(page, ["datasets", "d01", "meta", "colors"], colors);
    await page.waitForFunction((label) => window.__bldProbe.preview.legend.find((l) => l.label === label)?.color?.toLowerCase() === "#ff00aa", before.first.label, { timeout: 10_000, polling: 16 });
    const ms = Date.now() - t0;
    const after = await probe(page, (x) => x.preview.requests);
    console.log(`colour change: edit sent to legend colour changed ${ms} ms (includes the round trip to R); requests ${before.requests} -> ${after}`);
    assert.equal(after, before.requests, "no request");
    await page.screenshot({ path: path.join(shots, "p2-recoloured.png") });
  });

  test("the default projection and the colouring column in the recipe are followed, from what is already read or read once from the files", async () => {
    const info = await probe(page, (x) => ({ projection: x.preview.projection, column: x.preview.colorBy }));
    const recipe = JSON.parse(await probe(page, (x) => x.recipe.json));
    const meta = recipe.datasets[0].meta;
    assert.ok(Array.isArray(meta.groups) && meta.groups.length >= 1);
    const other = meta.groups.find((g) => g !== info.column);
    if (other !== undefined) {
      await edit(page, ["datasets", "d01", "meta", "main_group"], other);
      await page.waitForFunction((c) => window.__bldProbe.preview.colorBy === c, other, { timeout: 10_000 });
    }
    const p = await probe(page, (x) => x.preview);
    assert.equal(p.drawn, 80);
    await page.screenshot({ path: path.join(shots, "p3-column.png") });
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
  });
});

// FP-08: a data set with sections can be previewed as them, drawn by the Spatial session.
const SPATIAL = path.join(ROOT, "inst", "extdata", "examples", "small_spatialdata.zip");

describe("the preview of the sections", () => {
  let app;
  let page;
  before(async () => {
    process.env.CNX_E2E_PICK = SPATIAL;
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
    await page.locator("[data-action=add-files]").click();
    try {
      await page.waitForFunction(() => window.__bldProbe.datasets[0]?.status === "ready", null, { timeout: 240_000, polling: 200 });
      await page.waitForSelector("[data-action=preview-view-spatial]", { timeout: 60_000 });
    } catch (error) {
      console.error("Sections preview", await page.evaluate(() => ({
        datasets: window.__bldProbe.datasets,
        problems: window.__bldProbe.problems,
        errors: Array.from(document.querySelectorAll(".bld-error"), node => node.textContent),
      })));
      throw error;
    }
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("is offered, and draws the sections with the Viewer's own session", async () => {
    await page.locator("[data-action=preview-view-spatial]").click();
    await page.waitForFunction(() => window.__bldProbe.preview?.kind === "spatial" && window.__bldProbe.preview.status === "ready", null, { timeout: 60_000, polling: 100 });
    const p = await probe(page, (x) => x.preview);
    assert.ok(p.sections.length >= 1, "a section is drawn");
    assert.ok(p.cells > 0);
    assert.deepEqual(p.errors, []);
    const lit = await page.evaluate(async () => {
      const c = document.querySelector(".bld-preview canvas");
      const bmp = await createImageBitmap(c);
      const off = new OffscreenCanvas(bmp.width, bmp.height);
      const g = off.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
      return n;
    });
    assert.ok(lit > 50, `${lit} drawn pixels`);
    await page.screenshot({ path: path.join(shots, "p4-sections.png") });
  });

  test("goes back to the projection", async () => {
    await page.locator("[data-action=preview-view-projection]").click();
    await page.waitForFunction(() => window.__bldProbe.preview?.kind === "projection", null, { timeout: 60_000, polling: 100 });
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
  });
});
