// B-11: the metadata page in a real browser against the real R server: every
// control is one change of the recipe, the work the queue does is only what the
// change needs (nothing for a name or a colour; the statistics of a new grouping
// column and not the expression), the preview follows the palette without a
// request, and a data set of a thousand columns draws a screenful of them.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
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
  browser = await startBrowser({ args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
});
after(async () => {
  await browser?.close();
});

const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const recipeOf = async (page) => JSON.parse(await probe(page, (x) => x.recipe.json)).datasets[0];
const version = (page) => probe(page, (x) => x.recipe.version);
const edited = async (page, from) => page.waitForFunction((v) => window.__bldProbe.recipe.version > v, from, { timeout: 15_000, polling: 20 });
const jobKeys = (page) => probe(page, (x) => x.jobs.map((j) => `${j.id}|${j.step}|${j.state}`).sort());

describe("the metadata of a data set", () => {
  let app;
  let page;
  let out;
  before(async () => {
    out = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "bld-meta-out-"));
    process.env.CNX_E2E_PICK = SEURAT;
    process.env.CNX_E2E_OUT = out;
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
    await page.locator("[data-action=add-files]").click();
    await page.waitForFunction(() => window.__bldProbe.datasets[0]?.status === "ready" && window.__bldProbe.preview?.status === "ready", null, { timeout: 240_000, polling: 200 });
    await page.waitForSelector('[data-field="meta"] .bld-column', { timeout: 30_000 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("lists the columns the file has, with the groups R chose ticked", async () => {
    const d = await probe(page, (x) => x.datasets[0]);
    const recipe = await recipeOf(page);
    const listed = await page.$$eval(".bld-column", (r) => r.map((e) => e.dataset.column));
    assert.deepEqual(listed, d.columns.filter((c) => listed.includes(c)));
    assert.ok(listed.length >= 5, `${listed.length} columns`);
    const ticked = await page.$$eval(".bld-column", (r) => r.filter((e) => e.querySelector(".bld-column-group").checked).map((e) => e.dataset.column));
    assert.deepEqual(ticked.sort(), [...recipe.meta.groups].sort());
    assert.equal(await page.locator('[data-field="meta.main_group"]').inputValue(), recipe.meta.main_group);
    assert.equal(await page.locator('[data-field="meta.palette"]').inputValue(), recipe.meta.palette);
    await page.screenshot({ path: path.join(shots, "m1-panel.png") });
  });

  test("a name, a colour, a column left out, the palette and the roles are changes of the recipe and ask nothing of the queue", async () => {
    const jobs = await jobKeys(page);
    const column = (await recipeOf(page)).meta.main_group;
    const other = await page.$$eval(".bld-column", (r, g) => r.find((e) => !e.querySelector(".bld-column-out").disabled && e.dataset.column !== g)?.dataset.column, column);
    assert.ok(other, "a column that can be left out");

    // a name
    let v = await version(page);
    await page.locator(`[data-column="${column}"] .bld-column-name`).click();
    await page.locator('[data-field="meta.rename"]').fill("Cell type");
    await page.keyboard.press("Enter");
    await edited(page, v);
    assert.equal((await recipeOf(page)).meta.rename[column], "Cell type");
    assert.match(await page.locator(`[data-column="${column}"] .bld-column-name`).textContent(), /Cell type/);

    // a column left out, and then back
    v = await version(page);
    await page.locator(`[data-column="${other}"] .bld-column-out`).click();
    await edited(page, v);
    assert.deepEqual((await recipeOf(page)).meta.exclude, [other]);
    v = await version(page);
    await page.locator(`[data-column="${other}"] .bld-column-out`).click();
    await edited(page, v);
    assert.equal((await recipeOf(page)).meta.exclude, undefined);

    // a colour from the picker, in capitals; then taken back
    v = await version(page);
    const level = await page.locator('[data-list="levels"] li').first().getAttribute("data-level");
    await page.locator('[data-list="levels"] li').first().locator(".cnx-color-button").click();
    await page.locator('[data-list="levels"] li').first().locator(".cnx-swatch").nth(3).click();
    await edited(page, v);
    const color = (await recipeOf(page)).meta.colors[column][level];
    assert.match(color, /^#[0-9A-F]{6}$/);
    await page.keyboard.press("Escape");
    await page.locator('[data-list="levels"] li').first().locator('[data-action="color-reset"]').click();
    await page.waitForFunction((c) => !JSON.parse(window.__bldProbe.recipe.json).datasets[0].meta.colors?.[c], column, { timeout: 15_000 });

    // the palette: the preview has the colours of it, and no request is made for them
    const requests = await probe(page, (x) => x.preview.requests);
    await page.locator('[data-field="meta.palette"]').selectOption("okabe_ito");
    await page.waitForFunction(() => window.__bldProbe.preview.legend[0]?.color?.toLowerCase() === "#e69f00", null, { timeout: 10_000, polling: 20 });
    assert.equal(await probe(page, (x) => x.preview.requests), requests, "the palette is applied to what is read");
    assert.equal((await recipeOf(page)).meta.palette, "okabe_ito");

    // none of this made the queue do anything
    assert.deepEqual(await jobKeys(page), jobs);
    await page.screenshot({ path: path.join(shots, "m2-edited.png") });
  });

  test("a new grouping column adds its statistics and leaves the expression alone; taking it away leaves nothing", async () => {
    const before = await jobKeys(page);
    const expression = before.filter((j) => j.split("|")[1] === "expression");
    assert.equal(expression.length, 1);
    const groups = (await recipeOf(page)).meta.groups;
    const add = await page.$$eval(".bld-column", (r, g) => r.find((e) => !e.querySelector(".bld-column-group").disabled && !g.includes(e.dataset.column))?.dataset.column, groups);
    assert.ok(add, "a column that can be added to the groups");
    const v = await version(page);
    await page.locator(`[data-column="${add}"] .bld-column-group`).click();
    await edited(page, v);
    assert.deepEqual((await recipeOf(page)).meta.groups, [...groups, add]);
    await page.waitForFunction((c) => window.__bldProbe.jobs.some((j) => j.step === `groupstats:${c}`), add, { timeout: 60_000, polling: 100 });
    const after = await jobKeys(page);
    assert.deepEqual(after.filter((j) => j.split("|")[1] === "expression"), expression, "the expression step is the same one");
    const added = after.filter((j) => !before.includes(j));
    assert.ok(added.every((j) => j.split("|")[1].startsWith("groupstats:")), `new tasks: ${added.join(", ")}`);
    // the statistics come, and the data set is ready again
    await page.waitForFunction(() => window.__bldProbe.jobs.every((j) => j.state === "done"), null, { timeout: 120_000, polling: 200 });
    await page.waitForFunction(() => window.__bldProbe.datasets[0].status === "ready", null, { timeout: 60_000 });
  });

  test("the last grouping column cannot be taken away, and the one that is the main group moves on", async () => {
    const meta = (await recipeOf(page)).meta;
    const main = meta.main_group;
    let v = await version(page);
    await page.locator(`[data-column="${main}"] .bld-column-group`).click();
    await edited(page, v);
    const now = (await recipeOf(page)).meta;
    assert.ok(!now.groups.includes(main));
    assert.ok(now.groups.includes(now.main_group), "the main group is one of the groups");
    // down to one
    while ((await recipeOf(page)).meta.groups.length > 1) {
      v = await version(page);
      const g = (await recipeOf(page)).meta.groups.at(-1);
      await page.locator(`[data-column="${g}"] .bld-column-group`).click();
      await edited(page, v);
    }
    const last = (await recipeOf(page)).meta.groups[0];
    assert.equal(await page.locator(`[data-column="${last}"] .bld-column-group`).isDisabled(), true);
    assert.deepEqual(await probe(page, (x) => x.problems.filter((p) => p.level === "block").map((p) => p.code)), []);
  });

  test("what was chosen is what the built data set has, and the build only ran what the choices needed", async () => {
    const meta = (await recipeOf(page)).meta;
    const renamed = Object.entries(meta.rename)[0];
    // the second level of the first group goes before the first: one change, and nothing for the queue
    const first = meta.groups[0];
    await page.locator(`[data-column="${first}"] .bld-column-name`).click();
    const levelsOf = () => page.$$eval('[data-list="levels"] li', (r) => r.filter((e) => !e.querySelector(".bld-level-na")).map((e) => e.dataset.level));
    const was = await levelsOf();
    assert.ok(was.length > 1, `levels of ${first}: ${was.join(", ")}`);
    const moved = [was[1], was[0], ...was.slice(2)];
    const v = await version(page);
    await page.locator('[data-list="levels"] li').nth(1).locator('[data-action="level-earlier"]').click();
    await edited(page, v);
    assert.deepEqual((await recipeOf(page)).meta.level_order[first], moved);
    assert.deepEqual(await levelsOf(), moved);
    const keys = await jobKeys(page);
    await page.locator(".bld-build").click();
    await page.waitForFunction(() => ["done", "failed"].includes(window.__bldProbe.buildState.phase), null, { timeout: 240_000, polling: 100 });
    assert.equal(await probe(page, (x) => x.buildState.phase), "done", await page.locator(".bld-notice").textContent());
    // the expensive steps are the ones that were already done; the build adds the two that make the data set
    const costly = (list) => list.filter((j) => ["probe", "ingest", "expression"].includes(j.split("|")[1]));
    const after = await jobKeys(page);
    assert.deepEqual(costly(after), costly(keys));
    assert.deepEqual(
      after.filter((j) => !keys.includes(j) && j.split("|")[2] === "done").map((j) => j.split("|")[1]).sort(),
      ["assemble", "package"],
    );
    const found = [];
    const look = (dir) => {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory() && e.name.endsWith(".cnx")) found.push(path.join(dir, e.name));
        else if (e.isDirectory()) look(path.join(dir, e.name));
      }
    };
    look(out);
    assert.equal(found.length, 1, `the built data set under ${out}`);
    assert.ok(existsSync(path.join(found[0], "manifest.json")));
    const manifest = JSON.parse(readFileSync(path.join(found[0], "manifest.json"), "utf8"));
    const names = manifest.meta.map((m) => m.name);
    assert.ok(names.includes(renamed[1]), `the new name ${renamed[1]} is in ${names.join(", ")}`);
    assert.ok(!names.includes(renamed[0]), "the old name is not");
    assert.deepEqual(manifest.groups.columns, meta.groups.map((g) => meta.rename?.[g] ?? g));
    const group = manifest.meta.find((m) => m.name === (meta.rename?.[meta.groups[0]] ?? meta.groups[0]));
    // the levels are in the order that was given, the missing one (if any) last; each keeps the colour the palette gave it
    assert.deepEqual(group.levels.slice(0, moved.length), moved);
    assert.equal(group.colors[group.levels.indexOf(was[0])], "#e69f00", "the palette chosen is the data set's, and the level keeps its colour");
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
  });
});

describe("a data set of a thousand columns", () => {
  let app;
  let page;
  let wide;
  before(async () => {
    wide = path.join(mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "bld-wide-")), "wide.rds");
    const made = spawnSync("Rscript", [path.join(here, "wide.R"), wide, "1000"], { encoding: "utf8" });
    assert.equal(made.status, 0, made.stderr);
    // the stand-in dialog reads the environment of the process the Builder runs in, so it is set before that starts
    process.env.CNX_E2E_PICK = wide;
    app = await startBuilder({ setup: readFileSync(path.join(here, "add.R"), "utf8") });
    page = await openBuilder(browser, app);
    await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
    await page.locator("[data-action=add-files]").click();
    await page.waitForFunction(() => window.__bldProbe.datasets[0]?.status === "ready", null, { timeout: 240_000, polling: 200 });
    await page.waitForSelector('[data-field="meta"] .bld-column', { timeout: 60_000 });
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("lists all of them and draws a screenful", async () => {
    const d = await probe(page, (x) => x.datasets[0]);
    assert.equal(d.columns.length, 1000);
    const list = page.locator('[data-field="meta.groups"]');
    assert.equal(await list.getAttribute("data-count"), "1000");
    const drawn = await page.locator(".bld-column").count();
    assert.ok(drawn > 0 && drawn <= 20, `${drawn} rows drawn`);
    const nodes = await page.evaluate(() => document.querySelectorAll("*").length);
    console.log(`1000 columns: ${drawn} rows drawn, ${nodes} elements on the page`);
    assert.ok(nodes < 1500, `${nodes} elements`);
    await page.screenshot({ path: path.join(shots, "m3-wide.png") });
    const compare = page.locator('[data-field="appearance.variable_to_compare"]');
    await page.locator("details.bld-appearance > summary").click();
    await compare.focus();
    await page.waitForFunction(() => document.querySelector('[data-field="appearance.variable_to_compare"]').options.length === 1001);
    const value = await compare.inputValue();
    await compare.blur();
    await page.waitForFunction(() => document.querySelector('[data-field="appearance.variable_to_compare"]').options.length === 1);
    assert.equal(await compare.inputValue(), value);
    await page.locator("details.bld-appearance > summary").click();
  });

  test("scrolls to the other columns at the speed of a page, and finds one by its name", async () => {
    const list = page.locator('[data-field="meta.groups"]');
    const t0 = Date.now();
    await list.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await page.waitForFunction(() => [...document.querySelectorAll(".bld-column")].some((e) => e.dataset.column === "col_0995"), null, { timeout: 5_000, polling: 16 });
    const ms = Date.now() - t0;
    console.log(`1000 columns: scrolled to the end and drawn in ${ms} ms (Chrome, under load)`);
    assert.ok((await page.locator(".bld-column").count()) <= 20);
    await page.locator('[data-field="meta.filter"]').fill("col_0500");
    await page.waitForFunction(() => document.querySelector('[data-field="meta.groups"]').dataset.count === "1", null, { timeout: 5_000 });
    assert.equal(await page.locator(".bld-column").first().getAttribute("data-column"), "col_0500");
    await page.locator('[data-field="meta.filter"]').fill("");
  });

  test("a change to one of them is one change, and the defaults are the ones R chose", async () => {
    const recipe = await recipeOf(page);
    assert.ok(recipe.meta.groups.includes("seurat_clusters"));
    const v = await version(page);
    await page.locator('[data-field="meta.filter"]').fill("col_0001");
    await page.locator('[data-column="col_0001"] .bld-column-group').click();
    await edited(page, v);
    assert.ok((await recipeOf(page)).meta.groups.includes("col_0001"));
    assert.equal(await probe(page, (x) => x.problems.filter((p) => p.level === "block").length), 0);
  });

  test("the page showed no error", async () => {
    assert.deepEqual(page.problems, []);
  });
});
