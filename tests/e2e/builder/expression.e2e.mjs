// B-10 and B-12 in a real browser against the real engine: the assay and layer
// the matrix is read from, the species, and the projections of a data set. The
// data set is a small Seurat object made for this (`expression-object.R`): two
// assays, four projections, gene names that do not say the species.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { openBuilder, startBrowser, startBuilder } from "./harness.mjs";

const here = import.meta.dirname;
const work = path.join(process.env.CNX_E2E_TMP ?? process.env.TEMP ?? ".", "bld-expression");
mkdirSync(work, { recursive: true });

let browser;
let app;
let page;
let file;
before(async () => {
  file = path.join(work, "tiny.rds");
  const made = spawnSync("Rscript", [path.join(here, "expression-object.R"), file], { encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  process.env.CNX_E2E_PICK = file;
  browser = await startBrowser({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
  page = await openBuilder(browser, app);
  await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
  await page.locator("[data-action=add-files]").click();
  await ready();
});
after(async () => {
  await page?.close();
  await app?.stop();
  await browser?.close();
});

const probe = (read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const recipe = async () => JSON.parse(await probe((p) => p.recipe.json)).datasets[0];
// the data set is ready again: its matrix is written and nothing is queued or running
const ready = (timeout = 240_000) =>
  page.waitForFunction(
    () => window.__bldProbe.datasets[0]?.status === "ready" && window.__bldProbe.jobs.every((j) => j.state === "done" || j.state === "failed" || j.state === "cancelled"),
    null,
    { timeout, polling: 100 },
  );
const jobs = () => probe((p) => p.jobs.map((j) => ({ id: j.id, step: j.step, state: j.state })));
const edit = (p, value) =>
  page.evaluate(([p, value]) => window.Shiny.setInputValue("bld_edit", JSON.stringify({ rid: 9000 + Math.floor(Math.random() * 900), path: p, value }), { priority: "event" }), [p, value]);
const optionsOf = (field) => page.$$eval(`select[data-field="${field}"] option`, (os) => os.map((o) => o.value));
const issuesAt = (field) => page.evaluate((f) => window.__bldProbe.problems.filter((x) => x.field === f).map((x) => `${x.code}:${x.level}`), field);

describe("the projections", () => {
  test("are the file's own, with their dimensions; the recipe keeps the two-dimensional pca out and shows umap first", async () => {
    const names = await page.$$eval("[data-reduction]", (os) => os.map((o) => o.getAttribute("data-reduction")));
    assert.deepEqual(names, ["pca", "umap", "tsne", "umap3"]);
    const dims = await page.$$eval("[data-reduction] small:not(.bld-hint)", (os) => os.map((o) => o.textContent));
    assert.deepEqual(dims, ["2 dimensions", "2 dimensions", "2 dimensions", "3 dimensions"]);
    const r = await recipe();
    assert.deepEqual(r.projections, { exclude: ["pca"], default: "umap" });
    const included = await page.$$eval('input[data-action="projection-include"]', (os) => os.map((o) => o.checked));
    assert.deepEqual(included, [false, true, true, true]);
    assert.equal(await page.locator('input[data-action="projection-default"][data-projection="umap"]').isChecked(), true);
  });

  test("another default is one edit, the preview follows it, and no step runs", async () => {
    const before = await jobs();
    await page.locator('input[data-action="projection-default"][data-projection="tsne"]').check();
    await page.waitForFunction(() => window.__bldProbe.preview?.projection === "tsne", null, { timeout: 30_000 });
    assert.deepEqual((await recipe()).projections, { exclude: ["pca"], default: "tsne" });
    assert.deepEqual(await jobs(), before);
  });

  test("a three-dimensional projection can be shown first", async () => {
    await page.locator('input[data-action="projection-default"][data-projection="umap3"]').check();
    await page.waitForFunction(() => window.__bldProbe.preview?.projection === "umap3", null, { timeout: 30_000 });
    assert.equal((await recipe()).projections.default, "umap3");
  });

  test("leaving the default out gives the first of the others its place, in the same edit", async () => {
    const before = await jobs();
    await page.locator('input[data-action="projection-include"][data-projection="umap3"]').uncheck();
    await page.waitForFunction(() => window.__bldProbe.recipe.version > 0 && JSON.parse(window.__bldProbe.recipe.json).datasets[0].projections.exclude.includes("umap3"), null, { timeout: 30_000 });
    const r = await recipe();
    assert.deepEqual(r.projections.exclude, ["pca", "umap3"]);
    assert.equal(r.projections.default, "umap", "the engine's rule: the first umap");
    assert.deepEqual(await issuesAt("projections.default"), []);
    assert.equal(await page.locator('input[data-action="projection-default"][data-projection="umap3"]').isDisabled(), true);
    await page.waitForFunction(() => window.__bldProbe.preview?.projection === "umap", null, { timeout: 30_000 });
    assert.deepEqual(await jobs(), before);
  });

  test("none kept is a note, not a block; keeping one again gives it the first place", async () => {
    // one change at a time: an edit is made from the recipe the page has, so the next waits for R's answer to the one before
    await page.locator('input[data-action="projection-include"][data-projection="umap"]').uncheck();
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].projections.exclude.includes("umap"), null, { timeout: 30_000 });
    await page.locator('input[data-action="projection-include"][data-projection="tsne"]').uncheck();
    await page.waitForFunction(() => window.__bldProbe.problems.some((x) => x.code === "BI-J05"), null, { timeout: 30_000 });
    assert.deepEqual(await issuesAt("projections"), ["BI-J05:warn"]);
    assert.equal((await recipe()).projections.default, undefined);
    assert.equal(await probe((p) => p.buildState.blocking), 0);
    await page.locator('input[data-action="projection-include"][data-projection="tsne"]').check();
    await page.waitForFunction(() => !window.__bldProbe.problems.some((x) => x.code === "BI-J05"), null, { timeout: 30_000 });
    assert.equal((await recipe()).projections.default, "tsne");
  });

  test("a pca that is put back stays a choice, not the first", async () => {
    await page.locator('input[data-action="projection-include"][data-projection="pca"]').check();
    await page.waitForFunction(() => !JSON.parse(window.__bldProbe.recipe.json).datasets[0].projections.exclude.includes("pca"), null, { timeout: 30_000 });
    const r = await recipe();
    assert.equal(r.projections.default, "tsne");
    assert.equal(await page.locator('input[data-action="projection-default"][data-projection="pca"]').isEnabled(), true);
  });
});

describe("the expression source", () => {
  test("lists the assays of the file and the layers of the one chosen, the recipe's choice selected", async () => {
    assert.deepEqual(await optionsOf("expression.assay"), ["RNA", "ADT"]);
    assert.deepEqual(await optionsOf("expression.layer"), ["data", "counts"]);
    assert.equal(await page.locator('select[data-field="expression.assay"]').inputValue(), "RNA");
    assert.equal(await page.locator('select[data-field="expression.layer"]').inputValue(), "data");
    assert.deepEqual((await recipe()).expression, { assay: "RNA", layer: "data" });
  });

  test("another layer cancels what was made from the old one and reads the matrix again; the file's head and values are not read again", async () => {
    const before = await jobs();
    const oldKey = before.find((j) => j.step === "expression").id;
    await page.locator('select[data-field="expression.layer"]').selectOption("counts");
    await page.waitForFunction((old) => window.__bldProbe.jobs.some((j) => j.step === "expression" && j.id !== old), oldKey, { timeout: 30_000 });
    await ready();
    const after = await jobs();
    const step = (list, name) => list.filter((j) => j.step === name).map((j) => j.id);
    assert.deepEqual(step(after, "probe"), step(before, "probe"));
    assert.deepEqual(step(after, "ingest"), step(before, "ingest"));
    const expression = after.filter((j) => j.step === "expression" && j.state === "done");
    assert.ok(expression.some((j) => j.id !== oldKey), "a new matrix was written");
    assert.deepEqual((await recipe()).expression, { assay: "RNA", layer: "counts" });
  });

  test("another assay is one edit with a layer the assay has: the same layer when it has it", async () => {
    await page.locator('select[data-field="expression.assay"]').selectOption("ADT");
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].expression.assay === "ADT", null, { timeout: 30_000 });
    assert.deepEqual((await recipe()).expression, { assay: "ADT", layer: "counts" });
    await ready();
    assert.deepEqual(await issuesAt("expression.layer"), []);
    await page.locator('select[data-field="expression.assay"]').selectOption("RNA");
    await page.locator('select[data-field="expression.layer"]').selectOption("data");
    await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].expression.layer === "data", null, { timeout: 30_000 });
    await ready();
    assert.deepEqual((await recipe()).expression, { assay: "RNA", layer: "data" });
  });
});

describe("the species", () => {
  test("is not recognised from these gene names, and that blocks nothing while no analysis needs it", async () => {
    assert.equal((await recipe()).organism, undefined);
    assert.equal(await page.locator('select[data-field="organism"]').inputValue(), "");
    assert.match(await page.locator('[data-field="organism.note"]').textContent(), /do not tell/);
    assert.deepEqual(await issuesAt("organism"), ["BI-C07:warn"]);
    assert.equal(await probe((p) => p.buildState.blocking), 0);
    assert.equal(await page.locator(".bld-organism").getAttribute("data-required"), "false");
  });

  test("is required once the mitochondrial share is on: a blocking problem, the field says so and the focus can go to it", async () => {
    await edit(["datasets", "d01", "analyses", "percent_mt_ribo"], true);
    await page.waitForFunction(() => window.__bldProbe.problems.some((x) => x.code === "BI-C06"), null, { timeout: 30_000 });
    assert.deepEqual(await issuesAt("organism"), ["BI-C06:block"]);
    assert.equal(await probe((p) => p.buildState.enabled), false);
    assert.equal(await page.locator(".bld-organism").getAttribute("data-required"), "true");
    assert.match(await page.locator(".bld-organism .bld-field-label").textContent(), /needed for the share of mitochondrial and ribosomal genes/);
    await page.locator(".bld-problems").click();
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-field") === "organism", null, { timeout: 5000 });
  });

  test("choosing it clears the block and runs only what depends on the species, not the matrix", async () => {
    const before = await jobs();
    await page.locator('select[data-field="organism"]').selectOption("mm");
    await page.waitForFunction(() => !window.__bldProbe.problems.some((x) => x.code === "BI-C06"), null, { timeout: 30_000 });
    assert.equal((await recipe()).organism, "mm");
    await ready();
    const after = await jobs();
    for (const step of ["probe", "ingest", "expression"]) {
      assert.deepEqual(
        after.filter((j) => j.step === step).map((j) => j.id),
        before.filter((j) => j.step === step).map((j) => j.id),
        `${step} was not made again`,
      );
    }
  });

  test("must be human or mouse for that analysis: another species blocks it, and switching the analysis off lets it be", async () => {
    await page.locator('select[data-field="organism"]').selectOption("other");
    await page.waitForFunction(() => window.__bldProbe.problems.some((x) => x.code === "BI-A10"), null, { timeout: 30_000 });
    assert.deepEqual(await issuesAt("organism"), ["BI-A10:block"]);
    await edit(["datasets", "d01", "analyses", "percent_mt_ribo"], false);
    await page.waitForFunction(() => !window.__bldProbe.problems.some((x) => x.code === "BI-A10"), null, { timeout: 30_000 });
    assert.deepEqual(await issuesAt("organism"), []);
  });

  test("handed back to the gene names, it is not set again, and only a note", async () => {
    await page.locator('select[data-field="organism"]').selectOption("");
    await page.waitForFunction(() => window.__bldProbe.problems.some((x) => x.code === "BI-C07"), null, { timeout: 30_000 });
    assert.equal((await recipe()).organism, undefined);
    assert.equal(await probe((p) => p.buildState.blocking), 0);
  });

  test("the page showed no error", () => {
    assert.deepEqual(page.problems, []);
  });
});
