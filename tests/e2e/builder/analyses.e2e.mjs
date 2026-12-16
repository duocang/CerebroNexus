// B-15 and B-17, in a real browser against the real R server: the analyses start
// when they are ticked, one that fails does not stop the build, and the author's
// presets reach the built data set's manifest while a change of them only
// builds `assemble` again. Enrichr cannot be reached in this Builder
// (analyses.R), so the pathways fail every time. Screenshots go to
// CNX_E2E_SHOTS.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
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
const recipeOf = async (page) => JSON.parse(await probe(page, (p) => p.recipe.json));
const analysis = (page, name) => page.locator(`[data-analysis="${name}"]`);
const stateOf = (page, name) => analysis(page, name).getAttribute("data-state");
const waitState = (page, name, states, timeout = 240_000) =>
  page.waitForFunction(([n, wanted]) => wanted.includes(document.querySelector(`[data-analysis="${n}"]`)?.getAttribute("data-state")), [name, states], { timeout, polling: 100 });
const ended = (page) => probe(page, (p) => p.buildState.phases.filter((x) => x === "done" || x === "failed").length);
const buildOnce = async (page, timeout = 240_000) => {
  const n = await ended(page);
  await page.locator(".bld-build").click();
  await page.waitForFunction((n) => window.__bldProbe.buildState.phases.filter((x) => x === "done" || x === "failed").length > n, n, { timeout, polling: 100 });
};
const find = (dir, name) => {
  for (const e of readdirSync(dir)) {
    const p = path.join(dir, e);
    if (e === name) return p;
    if (statSync(p).isDirectory()) {
      const found = find(p, name);
      if (found !== null) return found;
    }
  }
  return null;
};
const copyReport = async (page) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: new URL(page.url()).origin });
  await page.locator("[data-action=copy-report]").click();
  await page.waitForFunction(() => /Report copied/.test(document.querySelector('[data-field="result.copied"]')?.textContent ?? ""), null, { timeout: 15_000 });
  return JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
};

describe("the analyses and the author's presets", () => {
  let app;
  let page;
  let out;
  before(async () => {
    const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "bld-out-"));
    out = path.join(tmp, "result");
    mkdirSync(out);
    process.env.CNX_E2E_PICK = SEURAT;
    process.env.CNX_E2E_OUT = out;
    process.env.CNX_E2E_PICKLOG = path.join(tmp, "picks.log");
    process.env.CNX_E2E_REVEALLOG = path.join(tmp, "reveal.log");
    app = await startBuilder({ setup: readFileSync(path.join(here, "analyses.R"), "utf8") });
    page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
    await page.locator("[data-action=add-files]").click();
    await page.waitForFunction(() => window.__bldProbe.datasets.length === 1 && window.__bldProbe.datasets[0].values === "ready", null, { timeout: 240_000, polling: 200 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("the analyses are offered once the values are written, none is ticked, and the pathways wait for the markers", async () => {
    await page.waitForSelector('[data-section="analyses"]');
    for (const name of ["percent_mt_ribo", "most_expressed", "markers", "pathways"]) {
      assert.equal(await page.locator(`[data-field="analyses.${name}"]`).isChecked(), false, name);
    }
    assert.equal(await page.locator('[data-field="analyses.pathways"]').isDisabled(), true);
    assert.equal(await page.locator('[data-field="analyses.must_succeed"]').count(), 0);
    await page.screenshot({ path: path.join(shots, "a1-offered.png") });
  });

  test("ticking starts the analysis at once, and it ends done", async () => {
    await page.locator('[data-field="analyses.most_expressed"]').click();
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].analyses?.most_expressed === true, null, { timeout: 20_000 });
    await waitState(page, "most_expressed", ["queued", "running", "done"], 20_000);
    await waitState(page, "most_expressed", ["done"]);
    await page.locator('[data-field="analyses.markers"]').click();
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].analyses?.markers?.mode === "compute", null, { timeout: 20_000 });
    await waitState(page, "markers", ["queued", "running", "done"], 20_000);
    await waitState(page, "markers", ["done"]);
    await page.screenshot({ path: path.join(shots, "a2-done.png") });
  });

  test("an analysis that fails says why and can be tried again, and the data set is not an error", async () => {
    assert.equal(await page.locator('[data-field="analyses.pathways"]').isDisabled(), false);
    await page.locator('[data-field="analyses.pathways"]').click();
    await waitState(page, "pathways", ["failed"]);
    assert.match(await page.locator('[data-field="analyses.pathways.error"]').textContent(), /Enrichr|reach/i);
    assert.equal(await page.locator('[data-analysis="pathways"] [data-action="retry-analysis"]').count(), 1);
    assert.equal(await probe(page, (p) => p.datasets[0].status), "ready");
    const warn = await probe(page, (p) => p.problems.filter((x) => x.code === "BI-A13"));
    assert.equal(warn.length, 1);
    assert.equal(warn[0].level, "warn");
    // the others are untouched
    assert.equal(await stateOf(page, "markers"), "done");
    assert.equal(await stateOf(page, "most_expressed"), "done");
    // try again: it runs and fails the same way (Enrichr is not reachable here)
    await page.locator('[data-analysis="pathways"] [data-action="retry-analysis"]').click();
    await waitState(page, "pathways", ["failed"]);
    await page.screenshot({ path: path.join(shots, "a3-failed.png") });
  });

  test("the build goes on without the failed analysis, and the report says so", async () => {
    assert.equal(await page.locator(".bld-build").isEnabled(), true);
    await buildOnce(page);
    assert.equal(await probe(page, (p) => p.buildState.phase), "done", await page.locator(".bld-notice").textContent());
    const report = await copyReport(page);
    const notes = report.datasets[0].left_out ?? [];
    assert.ok(notes.some((n) => /pathways/i.test(JSON.stringify(n))), JSON.stringify(notes));
    const manifest = JSON.parse(readFileSync(find(out, "manifest.json"), "utf8"));
    assert.ok(manifest.defaults !== undefined);
    const tables = JSON.stringify(manifest);
    assert.ok(tables.includes("marker_genes"), "the markers are in");
    assert.ok(!tables.includes("enriched_pathways"), "the pathways are not");
  });

  test("requiring success makes the failure block the build; and not requiring it again lets it go", async () => {
    await page.locator('[data-field="analyses.must_succeed"]').click();
    await page.waitForFunction(() => window.__bldProbe.problems.some((x) => x.code === "BI-A11" && x.level === "block"), null, { timeout: 20_000 });
    assert.equal(await page.locator(".bld-build").isEnabled(), false);
    await page.locator('[data-field="analyses.must_succeed"]').click();
    await page.waitForFunction(() => !window.__bldProbe.problems.some((x) => x.code === "BI-A11"), null, { timeout: 20_000 });
    assert.equal(await page.locator(".bld-build").isEnabled(), true);
  });

  test("unticking the pathways drops the failure", async () => {
    await page.locator('[data-field="analyses.pathways"]').click();
    await page.waitForFunction(() => !window.__bldProbe.problems.some((x) => x.code === "BI-A13"), null, { timeout: 20_000 });
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].analyses?.pathways === undefined, null, { timeout: 20_000 });
  });

  test("the presets are edits of the recipe's appearance", async () => {
    await page.locator('[data-section="appearance"] summary').first().click();
    const size = page.locator('[data-field="appearance.point_size"]');
    await size.fill("2.5");
    await size.press("Enter");
    const opacity = page.locator('[data-field="appearance.point_opacity"]');
    await opacity.fill("0.35");
    await opacity.press("Enter");
    for (const [key, value] of [["cell_percent", "60"], ["spatial_cell_percent", "25"]]) {
      const percent = page.locator(`[data-field="appearance.display.${key}"]`);
      await percent.fill(value);
      await percent.press("Enter");
    }
    await page.locator('[data-field="appearance.display.projection_group_labels"]').selectOption("on");
    await page.locator('[data-field="appearance.immune_tabs.Abundance"]').click();
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].appearance?.immune_tabs?.length === 1, null, { timeout: 20_000 });
    const a = (await recipeOf(page)).datasets[0].appearance;
    assert.equal(a.point_size, 2.5);
    assert.equal(a.point_opacity, 0.35);
    assert.equal(a.display.projection_group_labels, true);
    assert.equal(a.display.cell_percent, 60);
    assert.equal(a.display.spatial_cell_percent, 25);
    assert.deepEqual(a.immune_tabs, ["Abundance"]);
    await page.screenshot({ path: path.join(shots, "a4-appearance.png") });
  });

  test("a value outside the limits is refused and the box shows what is kept", async () => {
    const size = page.locator('[data-field="appearance.point_size"]');
    await size.fill("99");
    await size.press("Enter");
    await page.waitForFunction(() => window.__bldProbe.notice !== null, null, { timeout: 10_000 });
    await page.waitForFunction(() => document.querySelector('[data-field="appearance.point_size"]').value === "2.5", null, { timeout: 10_000 });
    assert.equal((await recipeOf(page)).datasets[0].appearance.point_size, 2.5);
  });

  test("the built data set has the presets in its defaults, and only assemble ran again", async () => {
    await buildOnce(page);
    assert.equal(await probe(page, (p) => p.buildState.phase), "done", await page.locator(".bld-notice").textContent());
    const manifest = JSON.parse(readFileSync(find(out, "manifest.json"), "utf8"));
    const d = manifest.defaults;
    assert.equal(d.point_size, 2.5);
    assert.equal(d.point_opacity, 0.35);
    assert.equal(d.display.projection_group_labels, true);
    assert.equal(d.display.cell_percent, 60);
    assert.equal(d.display.spatial_cell_percent, 25);
    assert.deepEqual(d.immune_tabs, ["Abundance"]);
    // one more edit of a preset: the queue is asked for no step before `assemble` again
    const seen = new Set((await probe(page, (p) => p.jobs)).map((j) => j.id));
    const size = page.locator('[data-field="appearance.point_size"]');
    await size.fill("3");
    await size.press("Enter");
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].appearance.point_size === 3, null, { timeout: 10_000 });
    await buildOnce(page);
    assert.equal(await probe(page, (p) => p.buildState.phase), "done", await page.locator(".bld-notice").textContent());
    const fresh = (await probe(page, (p) => p.jobs)).filter((j) => !seen.has(j.id)).map((j) => j.step);
    assert.ok(fresh.includes("assemble"), `assemble was asked for again: ${fresh.join(", ")}`);
    assert.deepEqual(
      fresh.filter((step) => !["assemble", "package"].includes(step)),
      [],
      `steps asked for again: ${fresh.join(", ")}`,
    );
    assert.equal(JSON.parse(readFileSync(find(out, "manifest.json"), "utf8")).defaults.point_size, 3);
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
    assert.deepEqual(await probe(page, (p) => p.errors), []);
  });
});
