import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { openBuilder, ROOT, startBrowser, startBuilder } from "./harness.mjs";

async function openPictures(t, fixture) {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "picture-list-"));
  const answer = path.join(tmp, "pick.txt");
  process.env.CNX_E2E_PICS = tmp;
  process.env.CNX_E2E_PICK_IMAGE_FILE = answer;
  process.env.CNX_E2E_PICK = path.join(ROOT, fixture);
  writeFileSync(answer, path.join(tmp, "ok.png"));
  const browser = await startBrowser();
  t.after(() => browser.close());
  const app = await startBuilder({ setup: readFileSync(path.join(import.meta.dirname, "pictures.R"), "utf8") });
  t.after(() => app.stop());
  const page = await openBuilder(browser, app);
  const wait = (fn) => page.waitForFunction(fn, null, { timeout: 120000 });
  await page.waitForSelector("#bld-app[data-ready=true]");
  await page.locator("[data-action=add-files]").click();
  await page.locator("[data-action=preview-view-spatial]").click({ timeout: 240000 });
  await page.locator(".bld-pictures summary").press("Enter");
  const section = page.locator(".bld-pictures fieldset").first();
  const add = section.getByRole("button", { name: "Add PNG, JPEG or TIFF" });
  const name = section.getByLabel("New picture name");
  return { page, wait, section, add, name, answer, tmp };
}

test("manage a section picture from the keyboard and see it in the spatial preview", async (t) => {
  const { page, wait, section, add, name, answer, tmp } = await openPictures(t, "inst/extdata/examples/small_spatialdata.zip");
  await add.press("Enter");
  assert.match(await section.getByRole("alert").innerText(), /Enter/);
  await name.fill("Test stain");
  const start = Date.now();
  await add.press("Enter");
  await wait(() => window.__bldProbe.preview?.loadedPictures?.includes("Test stain"));
  console.log("PNG to loaded preview including simulated dialog (ms)", Date.now() - start);
  await name.fill("Test stain");
  await add.press("Enter");
  assert.match(await section.getByRole("alert").innerText(), /already/);
  const row = section.locator("[data-picture]").first();
  // BI-P14: a non-positive physical scale must not overwrite the valid recipe.
  await row.locator("label").filter({ hasText: "Range" }).locator("select").selectOption("units");
  const units = row.getByLabel(/Units per pixel/);
  await units.fill("0");
  await units.blur();
  await row.getByText("Enter a number above zero.").waitFor();
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].range?.per_pixel === 1);
  await units.fill("2");
  await units.blur();
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].range?.per_pixel === 2);
  await row.locator("label").filter({ hasText: "Range" }).locator("select").selectOption("fit");
  await wait(() => !JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].range);
  await row.getByLabel("Picture name").fill("Revised");
  await row.getByText("Rename", { exact: true }).click();
  await wait(() => window.__bldProbe.datasets[0].pictures.some((p) => p.label === "Revised"));
  await page.evaluate(() => {
    const images = JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images;
    images.find((p) => p.label === "Revised").align = { dx: 7 };
    window.Shiny.setInputValue("bld_edit", JSON.stringify({ rid: 9770, path: ["datasets", "d01", "spatial", "images"], value: images }), { priority: "event" });
  });
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images.some((p) => p.align?.dx === 7));
  writeFileSync(answer, path.join(tmp, "ok.jpg"));
  await row.getByText("Replace", { exact: true }).click();
  await wait(() => window.__bldProbe.datasets[0].pictures.some((p) => p.label === "Revised" && p.width === 24));
  assert.equal(await page.evaluate(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images.find((p) => p.label === "Revised").align.dx), 7);
  assert.doesNotMatch(await section.innerText(), /Test stain · Source/);
  await name.fill("");
  await page.setViewportSize({ width: 390, height: 844 });
  await row.scrollIntoViewIfNeeded();
  assert.ok(await row.evaluate((el) => el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= innerWidth));
  if (process.env.CNX_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "pictures-390.png") });
  page.once("dialog", (dialog) => dialog.accept());
  await row.getByText("Remove", { exact: true }).press("Enter");
  await wait(() => !window.__bldProbe.datasets[0].pictures.some((p) => p.label === "Revised"));
});

test("BI-P05: sharing a file does not share the range of its first section", async t => {
  const { page, wait, section, name, add } = await openPictures(t, "tests/testthat/fixtures/anndata/small_visium.h5ad");
  await name.fill("Shared");
  await add.click();
  const row = section.locator('[data-picture="Shared"]');
  await row.locator("label").filter({ hasText: "Range" }).locator("select").selectOption("pixels");
  const pictures = () => page.evaluate(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images);
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images.some(i => i.range?.mode === "pixels"));
  await row.getByRole("button", { name: "Apply to all sections" }).click();
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images.filter(i => i.label === "Shared").length === 2);
  const [first, second] = (await pictures()).filter(i => i.label === "Shared");
  assert.notEqual(first.section, second.section);
  assert.deepEqual(first.file, second.file);
  assert.equal(first.range.mode, "pixels");
  assert.equal(second.range, undefined);
  assert.equal(second.align, undefined);
});
