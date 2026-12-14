// B-05, B-06: adding data sets and watching the work, in a real browser against
// the real R server and its queue of worker processes. The page is read through
// `window.__bldProbe` and the elements it draws; screenshots go to
// CNX_E2E_SHOTS (the folder is made).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { gzipSync } from "node:zlib";
import { openBuilder, ROOT, startBrowser, startBuilder } from "./harness.mjs";

const here = import.meta.dirname;
const shots = process.env.CNX_E2E_SHOTS ?? path.join(process.env.TEMP ?? ".", "bld-shots");
mkdirSync(shots, { recursive: true });
const examples = path.join(ROOT, "inst", "extdata", "examples");
const fixtures = path.join(ROOT, "tests", "testthat", "fixtures", "anndata");
const SEURAT = path.join(examples, "pbmc_seurat.rds");
const SCE = path.join(examples, "pbmc_SCE.rds");
const H5AD = path.join(fixtures, "small_csr.h5ad");

let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const ready = (page) => page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const statuses = (page) => probe(page, (p) => Object.fromEntries(p.datasets.map((d) => [d.id, d.status])));
const DONE = ["configurable", "ready", "failed", "blocked"];
const allDone = (page, n) =>
  page.waitForFunction(
    ([n, done]) => window.__bldProbe.datasets.length === n && window.__bldProbe.datasets.every((d) => done.includes(d.status)),
    [n, DONE],
    { timeout: 240_000, polling: 200 },
  );
const edit = (page, p, value) =>
  page.evaluate(([p, value]) => window.Shiny.setInputValue("bld_edit", JSON.stringify({ rid: 9000 + Math.floor(Math.random() * 900), path: p, value }), { priority: "event" }), [p, value]);
const typePath = async (page, p) => {
  await page.locator('[data-field="add.path"]').fill(p);
  await page.locator('[data-field="add.path"]').press("Enter");
};

describe("adding data sets", () => {
  let app;
  let page;
  before(async () => {
    // two files nobody has read yet: a file read already (the typed path above)
    // is a task in the cache, and a second data set of it shares that task, so
    // it would not make a second task to run at the same time
    process.env.CNX_E2E_PICK = [SCE, H5AD].join("|");
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await ready(page);
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("the bar says there is nothing yet, and offers the three ways to add", async () => {
    assert.equal(await page.locator(".bld-databar .bld-empty").textContent(), "No data sets yet.");
    for (const a of ["add-files", "add-folder", "upload"]) assert.equal(await page.locator(`[data-action=${a}]`).isEnabled(), true, a);
    await page.screenshot({ path: path.join(shots, "01-empty.png") });
  });

  test("a typed path is a data set in the bar at once, before its file is read", async () => {
    const t0 = Date.now();
    await typePath(page, SEURAT);
    await page.waitForSelector('[data-dataset="d01"]', { timeout: 10_000 });
    const ms = Date.now() - t0;
    const first = await page.locator('[data-dataset="d01"]').getAttribute("data-status");
    console.log(`typed path: data set in the bar after ${ms} ms, first state ${first}`);
    assert.ok(["queued", "probing"].includes(first), `first state ${first}`);
    assert.ok(ms < 3000, `${ms} ms`);
    await page.screenshot({ path: path.join(shots, "02-typed-added.png") });
    await allDone(page, 1);
    const s = await statuses(page);
    assert.ok(["configurable", "ready"].includes(s.d01), JSON.stringify(s));
    const history = await probe(page, (p) => p.datasets[0].statusHistory);
    assert.ok(history.includes("probing") || history.includes("configurable"), history.join(">"));
    await page.screenshot({ path: path.join(shots, "03-typed-read.png") });
  });

  test("the defaults of the data set are written into the recipe, and the name comes from the file", async () => {
    await page.waitForFunction(() => window.__bldProbe.datasets[0].status === "ready", null, { timeout: 120_000, polling: 200 });
    const recipe = JSON.parse(await probe(page, (p) => p.recipe.json));
    const d = recipe.datasets[0];
    assert.equal(d.name, "pbmc_seurat");
    assert.equal(d.source.kind, "file");
    assert.equal(d.source.format, "seurat_rds");
    assert.ok(d.expression?.assay, "an assay was chosen");
    assert.ok(d.meta?.main_group, "a main group was chosen");
    assert.ok(d.projections?.default, "a default projection was chosen");
  });

  test("a file that is not a data set is refused with the reason, and nothing is added", async () => {
    const before = await probe(page, (p) => p.datasets.length);
    await typePath(page, path.join(ROOT, "DESCRIPTION"));
    await page.waitForFunction(() => window.__bldProbe.notice !== null, null, { timeout: 10_000 });
    const notice = await probe(page, (p) => p.notice);
    assert.match(notice, /DESCRIPTION is not in a format the Builder reads/);
    assert.match(notice, /\.h5ad/);
    assert.equal(await probe(page, (p) => p.datasets.length), before);
    await page.screenshot({ path: path.join(shots, "04-refused.png") });
  });

  test("a path outside the folders the Builder may read is refused", async () => {
    await typePath(page, path.join(path.parse(ROOT).root, "Windows", "notepad.exe"));
    await page.waitForFunction(() => /outside/.test(window.__bldProbe.notice ?? ""), null, { timeout: 10_000 });
  });

  test("the system dialog adds several files at once; the page stays usable while it is open and the files are read in parallel", async () => {
    await page.locator('[data-action=add-files]').click();
    // the dialog is a process that takes two seconds: the page is not held
    await page.locator('[data-field="add.path"]').fill("typing while the dialog is open");
    assert.equal(await page.locator('[data-field="add.path"]').inputValue(), "typing while the dialog is open");
    await page.locator('[data-field="add.path"]').fill("");
    await page.waitForFunction(() => window.__bldProbe.datasets.length === 3, null, { timeout: 20_000 });
    // watch the tasks until everything is read: how many ran at once
    let most = 0;
    const seen = new Set();
    const end = Date.now() + 240_000;
    for (;;) {
      const jobs = await probe(page, (p) => p.jobs.map((j) => [j.state, j.step]));
      most = Math.max(most, jobs.filter(([s]) => s === "running").length);
      for (const [, step] of jobs) seen.add(step);
      const st = Object.values(await statuses(page));
      if (st.length === 3 && st.every((s) => DONE.includes(s))) break;
      if (Date.now() > end) throw new Error(`not read: ${JSON.stringify(await statuses(page))} ${JSON.stringify(jobs)}`);
      await page.waitForTimeout(100);
    }
    console.log(`system dialog: three data sets, at most ${most} tasks running at once; steps seen ${[...seen].join(",")}`);
    assert.ok(most >= 2, `parallel: ${most}`);
    const names = await probe(page, (p) => p.datasets.map((d) => d.name));
    assert.deepEqual(names, ["pbmc_seurat", "pbmc_SCE", "small_csr"]);
    await page.screenshot({ path: path.join(shots, "05-dialog-three.png") });
  });

  test("an upload from the browser becomes a data set whose source is the upload", async () => {
    await page.locator('[data-field="upload.files"]').setInputFiles(SCE);
    await page.waitForFunction(() => window.__bldProbe.datasets.length === 4, null, { timeout: 30_000 });
    await allDone(page, 4);
    const recipe = JSON.parse(await probe(page, (p) => p.recipe.json));
    const d = recipe.datasets[3];
    assert.equal(d.name, "pbmc_SCE (2)");
    assert.equal(d.source.kind, "upload");
    assert.match(d.source.path, /^sources\/pbmc_SCE\.rds$/);
    assert.equal(d.source.format, "sce_rds");
    await page.screenshot({ path: path.join(shots, "06-uploaded.png") });
  });

  test("an upload that is not a data set is refused with the reason", async () => {
    await page.locator('[data-field="upload.files"]').setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.waitForFunction(() => /notes\.txt is not in a format the Builder reads/.test(window.__bldProbe.notice ?? ""), null, { timeout: 15_000 });
    assert.equal(await probe(page, (p) => p.datasets.length), 4);
  });

  test("a file that cannot be read says so on its data set and does not hold the others up", async () => {
    const bad = path.join(app.tmp, "bad.rds");
    writeFileSync(bad, gzipSync(Buffer.from("this is not a serialised R object")));
    await typePath(page, bad);
    await page.waitForFunction(() => window.__bldProbe.datasets.length === 5, null, { timeout: 10_000 });
    await allDone(page, 5);
    const s = await statuses(page);
    assert.equal(s.d05, "failed", JSON.stringify(s));
    const detail = await page.locator('[data-dataset="d05"]').getAttribute("title");
    assert.ok(detail && detail.length > 5, `a reason: ${detail}`);
    assert.ok(["configurable", "ready"].includes(s.d04));
    await page.locator('[data-dataset="d05"]').click();
    await page.screenshot({ path: path.join(shots, "07-failed.png") });
  });

  test("the page showed no error", async () => {
    // the browser logs the 422 of the upload that was refused on purpose; nothing else may be there
    assert.deepEqual(
      page.problems.filter((m) => !/status of 422/.test(m)),
      [],
    );
    assert.deepEqual(await probe(page, (p) => p.errors), []);
  });
});

describe("adding and editing while others are read", () => {
  let app;
  let page;
  before(async () => {
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await ready(page);
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("a data set can be renamed and another added while the first is still being read", async () => {
    await typePath(page, SEURAT);
    await page.waitForSelector('[data-dataset="d01"]');
    const state = await page.locator('[data-dataset="d01"]').getAttribute("data-status");
    assert.ok(["queued", "probing", "configurable"].includes(state), `d01 is still being read: ${state}`);
    await page.locator('[data-field="name"]').fill("First");
    await page.locator('[data-field="name"]').press("Enter");
    await typePath(page, H5AD);
    await page.waitForSelector('[data-dataset="d02"]');
    await page.locator('[data-dataset="d01"]').click();
    await page.screenshot({ path: path.join(shots, "08-edit-while-reading.png") });
    await allDone(page, 2);
    const names = await probe(page, (p) => p.datasets.map((d) => d.name));
    assert.deepEqual(names, ["First", "small_csr"]);
    const s = await statuses(page);
    assert.ok(["configurable", "ready"].includes(s.d01) && ["configurable", "ready"].includes(s.d02), JSON.stringify(s));
  });
});

describe("stopping and trying again (B-06)", () => {
  let app;
  let page;
  before(async () => {
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await ready(page);
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("a data set that is cancelled says so, nothing of it runs on, and Try again reads it", async () => {
    await typePath(page, SEURAT);
    await page.waitForSelector('[data-dataset="d01"]');
    await page.locator("[data-action=cancel]").click();
    await page.waitForFunction(() => window.__bldProbe.datasets[0].status === "failed", null, { timeout: 30_000, polling: 100 });
    const detail = await page.locator('[data-dataset="d01"]').getAttribute("title");
    assert.match(detail ?? "", /cancelled/);
    // what the page shows is what the queue holds: no job of the data set is queued or running
    const live = await probe(page, (p) => p.jobs.filter((j) => j.state === "queued" || j.state === "running").length);
    assert.equal(live, 0, "no job runs on");
    await page.screenshot({ path: path.join(shots, "09-cancelled.png") });
    await page.locator("[data-action=retry]").click();
    await page.waitForFunction(() => ["configurable", "ready"].includes(window.__bldProbe.datasets[0].status), null, { timeout: 240_000, polling: 200 });
    await page.screenshot({ path: path.join(shots, "10-retried.png") });
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
    assert.deepEqual(await probe(page, (p) => p.errors), []);
  });
});

describe("a warning that was acknowledged stays so (B-07)", () => {
  let app;
  let page;
  before(async () => {
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await ready(page);
    await typePath(page, SEURAT);
    await page.waitForFunction(() => window.__bldProbe.datasets[0]?.status === "ready", null, { timeout: 240_000, polling: 200 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("the count of notes, a click on it, Got it: the note is acknowledged in the recipe", async () => {
    // leaving the only projection out leaves the data set without one: a warning
    await edit(page, ["datasets", "d01", "projections", "exclude"], ["umap"]);
    await page.waitForFunction(() => window.__bldProbe.problems.some((x) => x.code === "BI-J05" && !x.acknowledged), null, { timeout: 10_000 });
    const warns = await probe(page, (p) => p.problems.filter((x) => x.level === "warn" && !x.acknowledged).map((x) => x.code));
    assert.deepEqual(warns, ["BI-J05"]);
    assert.match(await page.locator(".bld-notes").textContent(), /note/);
    await page.screenshot({ path: path.join(shots, "11-note.png") });
    await page.locator(".bld-notes").click();
    await page.locator('[data-level="warning"] button').first().click();
    await page.waitForFunction(() => window.__bldProbe.problems.filter((x) => x.level === "warn").every((x) => x.acknowledged), null, { timeout: 10_000 });
    assert.equal(await page.locator(".bld-notes").count(), 0, "the count of notes is gone");
    const recipe = JSON.parse(await probe(page, (p) => p.recipe.json));
    assert.ok(recipe.datasets[0].acknowledged?.length >= 1, "written into the recipe");
    await page.screenshot({ path: path.join(shots, "12-acknowledged.png") });
  });

  test("an edit of another field does not bring it back, nor does a refresh of the page", async () => {
    await page.locator('[data-field="name"]').fill("Renamed");
    await page.locator('[data-field="name"]').press("Enter");
    await page.waitForFunction(() => window.__bldProbe.datasets[0].name === "Renamed");
    assert.equal(await probe(page, (p) => p.problems.filter((x) => x.level === "warn" && !x.acknowledged).length), 0);
    await page.reload();
    await ready(page);
    assert.equal(await probe(page, (p) => p.problems.filter((x) => x.level === "warn" && !x.acknowledged).length), 0);
  });

  test("the page showed no error", async () => {
    assert.deepEqual(await probe(page, (p) => p.errors), []);
  });
});
