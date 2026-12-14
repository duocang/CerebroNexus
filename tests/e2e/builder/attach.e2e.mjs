// B-14, B-16: what is attached to a data set, in a real browser against the real
// R server and its queue. A data set is read, a marker table is attached for a
// level, a table that cannot be read is attached and its error is on the page,
// and what the Builder refuses is said in the status bar. Screenshots go to
// CNX_E2E_SHOTS (the folder is made).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { openBuilder, ROOT, startBrowser, startBuilder } from "./harness.mjs";

const here = import.meta.dirname;
const shots = process.env.CNX_E2E_SHOTS ?? path.join(process.env.TEMP ?? ".", "bld-shots");
mkdirSync(shots, { recursive: true });
const SEURAT = path.join(ROOT, "inst", "extdata", "examples", "pbmc_seurat.rds");

let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const ready = (page) => page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const attachDone = (page) =>
  page.waitForFunction(() => window.__bldProbe.jobs.every((j) => j.state === "done" || j.state === "failed") && window.__bldProbe.jobs.some((j) => j.step === "attach"), null, { timeout: 120_000, polling: 200 });
const typeInto = async (page, field, text) => {
  await page.locator(`[data-field="${field}"]`).fill(text);
  await page.locator(`[data-field="${field}"]`).press("Enter");
};

describe("attaching files", () => {
  let app;
  let page;
  let levels;
  before(async () => {
    process.env.CNX_E2E_PICK = SEURAT;
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await ready(page);
    await typeInto(page, "add.path", SEURAT);
    await page.waitForFunction(() => window.__bldProbe.datasets[0]?.status === "ready", null, { timeout: 240_000, polling: 200 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("the page shows the panels of the data set once its content is read, with the levels the markers can be for", async () => {
    await page.waitForSelector('[data-panel="markers-import"]', { timeout: 60_000 });
    await page.waitForSelector('[data-panel="tables"]');
    levels = await page.locator('[data-field="attach.markers.level"] option').evaluateAll((o) => o.map((x) => x.value).filter((v) => v !== ""));
    assert.ok(levels.length >= 2, `levels: ${levels}`);
    await page.screenshot({ path: path.join(shots, "attach-01-panels.png") });
  });

  test("a marker table named after a level is attached for it, and the import is in the recipe", async () => {
    const file = path.join(app.tmp, `${levels[0]}.csv`);
    writeFileSync(file, "gene,avg_log2FC,p_val\nCD3D,2.1,0.001\nIL7R,1.4,0.01\n");
    await typeInto(page, "attach.markers.path", file);
    await page.waitForSelector('[data-attached="markers"] [data-marker-source="0"]', { timeout: 20_000 });
    const text = await page.locator('[data-marker-source="0"]').textContent();
    assert.match(text, new RegExp(`is for level ${levels[0]}`));
    const recipe = JSON.parse(await probe(page, (p) => p.recipe.json));
    const markers = recipe.datasets[0].analyses.markers;
    assert.equal(markers.mode, "import");
    assert.equal(markers.sources[0].mapping, "single");
    assert.equal(markers.sources[0].level, levels[0]);
    await attachDone(page);
    await page.waitForSelector('[data-field="markers.made"]', { timeout: 120_000 });
    console.log(`markers import: ${await page.locator('[data-field="markers.made"]').textContent()}`);
    await page.screenshot({ path: path.join(shots, "attach-02-markers.png") });
  });

  test("a table that cannot be told which level it is for is refused with the way out, and nothing is added", async () => {
    const file = path.join(app.tmp, "xyzzy.csv");
    writeFileSync(file, "gene,avg_log2FC\nA,1\n");
    await typeInto(page, "attach.markers.path", file);
    await page.waitForFunction(() => /cannot tell which/.test(window.__bldProbe.notice ?? ""), null, { timeout: 20_000 });
    assert.equal(await page.locator("[data-marker-source]").count(), 1);
  });

  test("the level the user names is the level of the table, whatever its name", async () => {
    await page.locator('[data-field="attach.markers.level"]').selectOption(levels[1]);
    const file = path.join(app.tmp, "xyzzy.csv");
    await typeInto(page, "attach.markers.path", file);
    await page.waitForFunction(() => document.querySelectorAll("[data-marker-source]").length === 2, null, { timeout: 20_000 });
    const text = await page.locator('[data-marker-source="1"]').textContent();
    assert.match(text, new RegExp(`is for level ${levels[1]}`));
  });

  test("an extra table that is broken at line 2 says so on the page of the data set", async () => {
    const file = path.join(app.tmp, "broken.csv");
    writeFileSync(file, "id,score\na,1,2\n");
    await typeInto(page, "attach.tables.path", file);
    await page.waitForSelector('[data-attached="tables"]', { timeout: 20_000 });
    await page.waitForSelector('[data-field="attach.tables.error"]', { timeout: 120_000 });
    const error = await page.locator('[data-field="attach.tables.error"]').textContent();
    assert.match(error, /broken\.csv/);
    assert.match(error, /line 2/);
    await page.screenshot({ path: path.join(shots, "attach-03-error.png") });
  });

  test("taking the table out clears the error and the task runs again", async () => {
    await page.locator('[data-action="attach-remove-tables"]').click();
    await page.waitForFunction(() => !document.querySelector('[data-field="attach.tables.error"]') && !document.querySelector('[data-attached="tables"]'), null, { timeout: 120_000 });
  });

  test("the page raised no errors", async () => {
    assert.deepEqual(page.problems, []);
  });
});
