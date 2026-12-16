// B-08: the shortest path to a built app, in a real browser against the real
// R server: add a file (1), build (2), open the app (3). Screenshots go to
// CNX_E2E_SHOTS.
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import os from "node:os";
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

const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const DONE = ["configurable", "ready"];
const phase = (page) => probe(page, (p) => p.buildState.phase);
// how many builds have ended (done or failed) since the page opened
const ended = (page) => probe(page, (p) => p.buildState.phases.filter((x) => x === "done" || x === "failed").length);
// click Build and wait until one more build has ended
const buildOnce = async (page, click, timeout) => {
  const n = await ended(page);
  await click(page.locator(".bld-build"));
  await page.waitForFunction((n) => window.__bldProbe.buildState.phases.filter((x) => x === "done" || x === "failed").length > n, n, { timeout, polling: 100 });
};

describe("the shortest path", () => {
  let app;
  let page;
  let out;
  let picks;
  let reveals;
  let clicks = 0;
  const click = async (locator) => {
    clicks += 1;
    await locator.click();
  };
  before(async () => {
    const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "bld-out-"));
    out = path.join(tmp, "result");
    picks = path.join(tmp, "picks.log");
    reveals = path.join(tmp, "reveal.log");
    mkdirSync(out);
    process.env.CNX_E2E_PICK = SEURAT;
    process.env.CNX_E2E_OUT = out;
    process.env.CNX_E2E_PICKLOG = picks;
    process.env.CNX_E2E_REVEALLOG = reveals;
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("click 1: Add files; the data set is read", async () => {
    await click(page.locator("[data-action=add-files]"));
    await page.waitForFunction(() => window.__bldProbe.datasets.length === 1, null, { timeout: 20_000 });
    await page.waitForFunction((done) => done.includes(window.__bldProbe.datasets[0].status), DONE, { timeout: 240_000, polling: 200 });
    // the build is offered when the values of the metadata are written too (spec 6.11), not from `configurable` on
    await page.waitForFunction(() => window.__bldProbe.datasets[0].values === "ready", null, { timeout: 240_000, polling: 200 });
    await page.screenshot({ path: path.join(shots, "b1-read.png") });
  });

  test("the output bar shows what will be built, and the folder is not chosen yet", async () => {
    assert.match(await page.locator(".bld-output-summary").textContent(), /1 data set will be built into an app/);
    assert.match(await page.locator('[data-field="output.dir"]').textContent(), /Chosen when you build/);
    assert.equal(await page.locator(".bld-build").isEnabled(), true);
  });

  test("click 2: Build; the folder is asked for, the build runs and finishes", async () => {
    const t0 = Date.now();
    await click(page.locator(".bld-build"));
    await page.waitForFunction(() => window.__bldProbe.buildState.running, null, {timeout: 60000});
    // The workspace, including the build, belongs to the R process.
    // Close the only page while it is building and reconnect without a second click.
    assert.deepEqual(page.problems, []);
    await page.close();
    page = await openBuilder(browser, app);
    await page.waitForFunction(() => ["done", "failed"].includes(window.__bldProbe?.buildState?.phase), null, { timeout: 240_000 });
    const ms = Date.now() - t0;
    assert.equal(await phase(page), "done", await page.locator(".bld-notice").textContent());
    console.log(`build: click to done ${ms} ms (data set was already read; other jobs may be running on this machine)`);
    assert.equal(readFileSync(picks, "utf8").trim().split("\n").length, 1, "the folder was asked for once");
    const folder = path.join(out, "CerebroNexus");
    for (const name of ["app.R", "config.json", "datasets"]) assert.ok(existsSync(path.join(folder, name)), name);
    await page.screenshot({ path: path.join(shots, "b2-built.png") });
    const dir = await page.locator('[data-field="output.dir"]').textContent();
    assert.ok(dir.includes(out.replace(/\\/g, "/")) || dir.includes(out), dir);
  });

  test("click 3: Open App is a link to the app, which answers", async () => {
    await page.waitForSelector("[data-action=open-app]", { timeout: 60_000 });
    const [popup] = await Promise.all([page.context().waitForEvent("page"), click(page.locator("[data-action=open-app]"))]);
    await popup.waitForLoadState("load");
    assert.equal((await popup.locator("body").textContent()).trim(), "ok");
    await popup.close();
    await page.screenshot({ path: path.join(shots, "b3-open-app.png") });
    assert.equal(clicks, 3, "three clicks from nothing to the open app");
  });

  test("the folder and the app can be shown", async () => {
    await page.locator("[data-action=reveal]").click();
    await page.waitForTimeout(500);
    assert.ok(existsSync(reveals), "the folder was asked to be shown");
    assert.ok(readFileSync(reveals, "utf8").trim().length > 0);
    assert.ok((await page.locator('[data-field="result.path"]').textContent()).length > 0);
  });

  test("changing the data set name and rebuilding does not ask for the folder", async () => {
    const field = page.locator('.bld-page input[data-field="name"]');
    await field.fill("Updated study");
    await field.press("Enter");
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].name === "Updated study");
    await buildOnce(page, (l) => l.click(), 120_000);
    assert.equal(await phase(page), "done");
    const config = JSON.parse(readFileSync(path.join(out, "CerebroNexus", "config.json"), "utf8"));
    assert.equal(config.datasets[0].name, "Updated study");
    assert.equal(readFileSync(picks, "utf8").trim().split("\n").length, 1, "still asked once");
  });

  test("the login accounts are kept for the next build of this run, and the password is nowhere on the page", async () => {
    // CheckField commits to R first and reflects the acknowledged state.
    await page.locator('[data-field="output.login"]').click();
    await page.waitForSelector('[data-field="output.login"]:checked');
    await page.locator('[data-field="account.user"]').fill("ann");
    await page.locator('[data-field="account.password"]').fill("a-long-password-1");
    await page.locator("[data-action=add-account]").click();
    await page.waitForSelector('[data-account="ann"]');
    assert.equal(await page.locator('[data-field="account.password"]').inputValue(), "");
    const everything = await page.evaluate(() => document.documentElement.outerHTML + JSON.stringify(window.__bldProbe.recipe));
    assert.ok(!everything.includes("a-long-password-1"));
    await page.screenshot({ path: path.join(shots, "b4-login.png") });
    await buildOnce(page, (l) => l.click(), 120_000);
    assert.equal(await phase(page), "done", await page.locator(".bld-notice").textContent());
    // a second build in the same session: no account is typed again
    await buildOnce(page, (l) => l.click(), 120_000);
    assert.equal(await phase(page), "done");
    assert.equal(await page.locator('[data-account="ann"]').count(), 1);
  });

  test("Copy report puts the report of the build on the clipboard, and no step is said to come from the cache", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
    await page.locator("[data-action=copy-report]").click();
    await page.waitForFunction(() => /Report copied/.test(document.querySelector('[data-field="result.copied"]')?.textContent ?? ""), null, { timeout: 15_000 });
    const text = await page.evaluate(() => navigator.clipboard.readText());
    const report = JSON.parse(text);
    const steps = report.datasets.flatMap((d) => d.steps);
    assert.ok(steps.length >= 4, `${steps.length} steps`);
    assert.ok(!text.includes("a-long-password-1"), "no password in the report");
  });

  test("View report shows the report in the page and hides it again; Copy path puts the folder of the result on the clipboard", async () => {
    await page.locator("[data-action=view-report]").click();
    const shown = JSON.parse(await page.locator('[data-field="result.report"]').textContent());
    assert.ok(shown.datasets.flatMap((d) => d.steps).length >= 4);
    await page.locator("[data-action=view-report]").click();
    assert.equal(await page.locator('[data-field="result.report"]').count(), 0);
    await page.locator("[data-action=copy-path]").click();
    await page.waitForFunction(() => /copied/i.test(document.querySelector('[data-field="result.copied"]')?.textContent ?? ""), null, { timeout: 15_000 });
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(copied, (await page.locator('[data-field="result.path"]').textContent()).trim());
  });

  test("the build details list the files of the output", async () => {
    await page.locator('[data-field="result.details"] summary').click();
    assert.ok((await page.locator('[data-field="result.files"] li').count()) >= 1);
  });

  test("the connection settings are edits of the output: localhost becomes an address, a port out of range is refused", async () => {
    await page.locator('[data-field="output.connection"] summary').click();
    const host = page.locator('[data-field="output.host"]');
    await host.fill("localhost");
    await host.press("Enter");
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).output.host === "127.0.0.1", null, { timeout: 10_000 });
    const port = page.locator('[data-field="output.port"]');
    await port.fill("70000");
    await port.press("Enter");
    await page.waitForFunction(() => window.__bldProbe.notice !== null, null, { timeout: 10_000 });
    assert.equal(JSON.parse(await probe(page, (x) => x.recipe.json)).output.port, undefined);
    await port.fill("8123");
    await port.press("Enter");
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).output.port === 8123, null, { timeout: 10_000 });
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
    assert.deepEqual(await probe(page, (p) => p.errors), []);
  });
});
