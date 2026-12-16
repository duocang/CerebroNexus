// Install the current build in an isolated library first. CNX_E2E_LIB selects
// it for Builder and R_LIBS makes it available to the exported app.
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { ROOT, startBrowser, startBuilder } from "./harness.mjs";

async function openEditor(t, visium, wide = false) {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "picture-list-"));
  const answer = path.join(tmp, "pick.txt");
  process.env.CNX_E2E_PICS = tmp;
  process.env.CNX_E2E_PICK_IMAGE_FILE = answer;
  process.env.CNX_E2E_PICK = path.join(ROOT, visium
    ? "inst/builder/fixtures/spatial_alignment/visium_breast_cancer.rds"
    : "inst/extdata/examples/small_spatialdata.zip");
  const label = visium ? "H&E" : "Test stain";
  if (visium) copyFileSync(path.join(ROOT, "inst/builder/fixtures/spatial_alignment/visium_breast_cancer_he.jpg"), path.join(tmp, "stain.jpg"));
  writeFileSync(answer, path.join(tmp, visium ? "stain.jpg" : wide ? "wide.png" : "ok.png"));
  process.env.CNX_E2E_OUT = path.join(tmp, "output");
  mkdirSync(process.env.CNX_E2E_OUT);
  process.env.CNX_E2E_PICKLOG = path.join(tmp, "picks.txt");
  const browser = await startBrowser();
  t.after(() => browser.close());
  const app = await startBuilder({ setup: "options(cerebro.builder.recent_file = tempfile())\n" + readFileSync(path.join(import.meta.dirname, "pictures.R"), "utf8") +
    (wide ? '\npng::writePNG(pixels(8201L, 300L), file.path(pics, "wide.png"))' : "") +
    "\noptions(cerebro.builder.launcher = NULL)\nadd$value\n" });
  t.after(() => app.stop());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(e.stack));
  await page.goto(app.address);
  const wait = (fn) => page.waitForFunction(fn, null, { timeout: 120000 });
  await page.waitForSelector("#bld-app[data-ready=true]");
  await page.locator("[data-action=add-files]").click();
  await page.locator("[data-action=preview-view-spatial]").click({ timeout: 240000 });
  await page.locator(".bld-pictures summary").press("Enter");
  const section = page.locator(".bld-pictures fieldset").first();
  const add = section.getByRole("button", { name: "Add PNG, JPEG or TIFF" });
  const name = section.getByLabel("New picture name");
  await add.press("Enter");
  assert.match(await section.getByRole("alert").innerText(), /Enter/);
  await name.fill(label);
  const start = Date.now();
  await add.press("Enter");
  await page.waitForFunction(value => window.__bldProbe.preview?.loadedPictures?.includes(value), label, { timeout: 120000 });
  const panel = page.locator(".bld-align");
  const picker = page.locator('[data-field="preview.section"]');
  console.log("picture ready ms", Date.now() - start);
  const title = await section.locator("legend").innerText();
  if (await picker.count()) await picker.selectOption({ label: title });
  const choice = page.getByLabel("Picture in " + title, { exact: true });
  if (await choice.count()) await choice.selectOption({ label });
  await page.screenshot({ path: path.join(tmp, "selected.png") });
  return { page, panel, tmp, wait };
}

test("B-13l: add a source and picture, align, build and open the real Viewer", async (t) => {
  assert.ok(process.env.CNX_E2E_LIB && process.env.R_LIBS, "set CNX_E2E_LIB and R_LIBS to the current installation");
  const { page, panel, tmp, wait } = await openEditor(t, false);
  assert.ok(await page.evaluate(() => window.__bldProbe.problems.some((p) => p.code === "BI-P11")));
  await panel.locator("summary").click({ timeout: 30000 });
  const jobs = () => page.evaluate(() => window.__bldProbe.jobs.length);
  const before = await jobs();
  const turn = panel.getByLabel("Scale X", { exact: true });
  await turn.fill("3");
  const edit = Date.now();
  await turn.press("Enter");
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.scale_x === 3);
  console.log("alignment acknowledged ms", Date.now() - edit);
  const vertical = panel.getByLabel("Scale Y", { exact: true });
  await vertical.fill("3");
  await vertical.press("Enter");
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.scale_y === 3);
  assert.equal(await jobs(), before);
  await wait(() => !window.__bldProbe.problems.some((p) => p.code === "BI-P11"));
  await page.screenshot({ path: path.join(tmp, "alignment.png") });
  await page.locator(".bld-build").click();
  await page.waitForFunction(() => ["done", "failed"].includes(window.__bldProbe.buildState.phase), null, { timeout: 300000 });
  assert.equal(await page.evaluate(() => window.__bldProbe.buildState.phase), "done",
    (await page.locator(".bld-notice").allTextContents()).join(" "));
  await page.waitForSelector("[data-action=open-app]", { timeout: 120000 });
  const [viewer] = await Promise.all([
    page.context().waitForEvent("page", { timeout: 120000 }),
    page.locator("[data-action=open-app]").click({ timeout: 120000 }),
  ]);
  await viewer.locator("#cnx-app").waitFor({ state: "visible", timeout: 120000 });
  await viewer.waitForFunction(() => document.querySelector("#cnx-app")?.innerText.includes("Spatial"), null, { timeout: 120000 });
  await viewer.screenshot({ path: path.join(tmp, "viewer.png") });
  assert.deepEqual(page.problems, []);
});

test("B-13l: show the Visium breast fixture and its H&E in the alignment editor", async (t) => {
  const { page, panel, tmp } = await openEditor(t, true);
  await panel.locator("summary").click();
  await panel.getByLabel("Scale X", { exact: true }).waitFor();
  await page.screenshot({ path: path.join(tmp, "visium-editor.png") });
  assert.deepEqual(page.problems, []);
});

test("BI-P17: a wide picture is reduced and the user can see why in the build report", async t => {
  const { page, panel, wait } = await openEditor(t, false, true);
  await panel.locator("summary").click();
  for (const [axis, scale] of [["X", 3], ["Y", 100]]) {
    const field = panel.getByLabel("Scale " + axis, { exact: true });
    await field.fill(String(scale));
    await field.press("Enter");
    await page.waitForFunction(([axis, scale]) =>
      JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.["scale_" + axis.toLowerCase()] === scale,
      [axis, scale]);
  }
  await wait(() => !window.__bldProbe.problems.some(p => p.code === "BI-P11"));
  await page.locator(".bld-build").click();
  await page.waitForFunction(() => ["done", "failed"].includes(window.__bldProbe.buildState.phase), null, { timeout: 300000 });
  assert.equal(await page.evaluate(() => window.__bldProbe.buildState.phase), "done");
  await page.locator("[data-action=view-report]").click();
  const report = await page.locator('[data-field="result.report"]').textContent();
  assert.match(report, /8201 x 300 pixels.*halved 1 time, to 4101 x 150/);
  assert.deepEqual(page.problems, []);
});
