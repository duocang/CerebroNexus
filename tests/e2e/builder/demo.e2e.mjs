// B-20 / B-21: the demonstration Builder in a real browser against the real R
// server. A visitor adds an example, builds it, reads the report and downloads
// the result; a second visitor is told the demonstration is busy; the page
// never shows a path of the server.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { openBuilder, startBrowser, startBuilder } from "./harness.mjs";

const here = import.meta.dirname;
const shots = process.env.CNX_E2E_SHOTS ?? path.join(process.env.TEMP ?? ".", "bld-shots");
mkdirSync(shots, { recursive: true });

let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);

describe("the demonstration Builder", () => {
  let app;
  let page;
  before(async () => {
    app = await startBuilder({ setup: readFileSync(path.join(here, "demo.R"), "utf8") });
    page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("the page offers examples only: no file chooser, no typed path, no folder, no connection settings", async () => {
    assert.match(await page.locator('[data-field="demo.note"]').textContent(), /examples only/);
    assert.ok((await page.locator("[data-example]").count()) >= 1);
    for (const gone of ["[data-action=add-files]", "[data-action=add-folder]", "input[type=file]", "textarea", '[data-field="output.connection"]', '[data-field="output.dir"]']) {
      assert.equal(await page.locator(gone).count(), 0, gone);
    }
  });

  test("a second visitor is told the demonstration is busy, and gets no page of the Builder", async () => {
    const other = await browser.newPage();
    const response = await other.goto(app.address, { waitUntil: "load" });
    assert.equal(response.status(), 503);
    assert.match(await other.locator("body").textContent(), /busy/);
    assert.equal(await other.locator("#bld-app").count(), 0);
    await other.close();
  });

  test("an example is added, read and built, in the check of full", async () => {
    await page.locator("[data-example=pbmc_seurat]").click();
    await page.waitForFunction(() => window.__bldProbe.datasets.length === 1, null, { timeout: 30_000 });
    await page.waitForFunction(() => ["configurable", "ready"].includes(window.__bldProbe.datasets[0].status) && window.__bldProbe.datasets[0].values === "ready", null, { timeout: 240_000, polling: 200 });
    await page.locator(".bld-build").click();
    await page.waitForFunction(() => window.__bldProbe.buildState.phases.some((x) => x === "done" || x === "failed"), null, { timeout: 480_000, polling: 200 });
    assert.equal(await probe(page, (p) => p.buildState.phase), "done", await page.locator(".bld-notice").textContent());
    await page.screenshot({ path: path.join(shots, "d1-built.png") });
  });

  test("the result says no path of the server, and has a download and no way to open the app or the folder", async () => {
    const shown = (await page.locator('[data-field="result.path"]').textContent()).trim();
    assert.ok(shown.length > 0 && !/[\\/]/.test(shown), `a name, not a path: ${shown}`);
    for (const gone of ["[data-action=open-app]", "[data-action=reveal]", "[data-action=copy-path]"]) {
      assert.equal(await page.locator(gone).count(), 0, gone);
    }
    const recipe = await probe(page, (p) => p.recipe.json);
    assert.ok(!/"dir"/.test(JSON.stringify(JSON.parse(recipe).output ?? {})), "the recipe has no output folder");
  });

  test("the report can be viewed, and the build details list the output", async () => {
    await page.locator("[data-action=view-report]").click();
    const report = JSON.parse(await page.locator('[data-field="result.report"]').textContent());
    assert.ok(report.datasets.flatMap((d) => d.steps).length >= 4);
    assert.ok(!JSON.stringify(report).includes(app.tmp.replace(/\\/g, "/")), "no path of the server in the report");
    await page.locator("[data-action=view-report]").click();
    assert.equal(await page.locator('[data-field="result.report"]').count(), 0);
    await page.locator('[data-field="result.details"] summary').click();
    assert.ok((await page.locator('[data-field="result.files"] li').count()) >= 1);
  });

  test("the download is a zip of the result", async () => {
    const link = page.locator("[data-action=download]");
    const href = await link.getAttribute("href");
    const response = await page.request.get(new URL(href, page.url()).href);
    assert.equal(response.status(), 200);
    const bytes = await response.body();
    assert.ok(bytes.length > 1000, `${bytes.length} bytes`);
    assert.equal(bytes.subarray(0, 2).toString("latin1"), "PK");
    assert.match(response.headers()["content-type"] ?? "", /zip/);
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
    assert.deepEqual(await probe(page, (p) => p.errors), []);
  });
});
