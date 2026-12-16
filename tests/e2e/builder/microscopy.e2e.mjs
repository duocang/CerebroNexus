// Install the current build in an isolated library first. CNX_E2E_LIB selects
// it for Builder and R_LIBS makes it available to the exported app.
import assert from "node:assert/strict";
import { readdirSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { ROOT, startBrowser, startBuilder } from "./harness.mjs";

test("VIV-10: preview TIFF channels and planes without editing the recipe", async (t) => {
  assert.ok(process.env.CNX_E2E_LIB && process.env.R_LIBS, "set CNX_E2E_LIB and R_LIBS to the current installation");
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "picture-list-"));
  const answer = path.join(tmp, "pick.txt");
  process.env.CNX_E2E_PICS = tmp;
  process.env.CNX_E2E_PICK_IMAGE_FILE = answer;
  process.env.CNX_E2E_PICK = path.join(ROOT, "inst/extdata/examples/small_spatialdata.zip");
  writeFileSync(answer, path.join(tmp, "stack.ome.tif"));
  process.env.CNX_E2E_OUT = path.join(tmp, "output");
  mkdirSync(process.env.CNX_E2E_OUT);
  process.env.CNX_E2E_PICKLOG = path.join(tmp, "picks.txt");
  const browser = await startBrowser();
  t.after(() => browser.close());
  const app = await startBuilder({ setup: readFileSync(path.join(import.meta.dirname, "pictures.R"), "utf8") +
    "\nwrite_test_tiff(file.path(pics,'stack.ome.tif'),tiff_test_planes(128L,256L,12L),levels=3L,ome=sub('SizeY=\"30\"','SizeY=\"256\"',sub('SizeX=\"40\"','SizeX=\"128\"',tiff_test_stack_xml(2L,3L,2L))))\noptions(cerebro.builder.launcher = NULL)\nadd$value\n" });
  t.after(() => app.stop());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(e.stack));
  await page.goto(app.address);
  await page.waitForSelector("#bld-app[data-ready=true]");
  await page.locator("[data-action=add-files]").click();
  await page.locator("[data-action=preview-view-spatial]").click({ timeout: 240000 });
  await page.locator(".bld-pictures summary").press("Enter");
  const section = page.locator(".bld-pictures fieldset").first();
  const source = section.locator("[data-image-source]");
  await source.locator("summary").click();
  await source.getByLabel("Image label").fill("Remote slide");
  const remote = source.getByRole("button", {name: "Add remote image"});
  const address = source.getByLabel("Remote image URL");
  await address.fill("https://example.invalid/slide.ome.tif?temporary=1");
  assert.ok(await remote.isDisabled());
  await address.fill("https://example.invalid/slide.ome.tif");
  assert.ok(await remote.isDisabled());
  await source.getByRole("button", {name: "Allow example.invalid for this app"}).click();
  await remote.click();
  const added = section.locator('[data-picture="Remote slide"]');
  await added.waitFor();
  await page.waitForFunction(() => window.__bldProbe.recipe.json.includes("example.invalid"));
  page.once("dialog", dialog => dialog.accept());
  await added.getByRole("button", {name: "Remove"}).click();
  await added.waitFor({state:"detached"});
  if (!await source.getByLabel("Image label").isVisible()) await source.locator("summary").click();
  await source.getByRole("button", {name: "Remove host example.invalid"}).click();
  await page.waitForFunction(() => !window.__bldProbe.recipe.json.includes("example.invalid"));
  const add = section.getByRole("button", { name: "Add PNG, JPEG or TIFF" });
  const name = section.getByLabel("New picture name");
  await add.press("Enter");
  assert.match(await section.getByRole("alert").innerText(), /Enter/);
  await name.fill("Test stain");

  await add.press("Enter");
  const tiles = [];
  page.context().on("response", r => {
    const u = new URL(r.url());
    if (u.searchParams.has("picture")) tiles.push([r.status(), u.searchParams.get("z"), u.searchParams.get("t")]);
  });
  const control = page.locator(".bld-preview fieldset").filter({hasText:"Preview only"}).first();
  await control.waitFor({ timeout:120000 });
  await section.getByText(/Z 3.*T 2/).waitFor();
  const recipe = await page.evaluate(()=>window.__bldProbe.recipe.json);
  const sliders = control.locator("input[type=range]");
  assert.equal(await sliders.count(), 2);
  await sliders.first().press("End");
  await sliders.last().press("End");
  await control.getByRole("checkbox").first().click();
  await page.waitForFunction(() => window.__bldProbe.preview.tiles?.delivered > 0);
  if (!tiles.some(([status,z,t])=>status===200 && z==='2' && t==='1')) await page.waitForResponse(r => {
    const u = new URL(r.url());
    return u.searchParams.get("z") === "2" && u.searchParams.get("t") === "1" && r.ok();
  }, {timeout: 30000}).catch(e => {
    if (!tiles.some(([status,z,t])=>status===200 && z==="2" && t==="1")) throw e;
  });
  assert.equal(await page.evaluate(()=>window.__bldProbe.preview.tiles.errors),0);

  assert.equal(await page.evaluate(()=>window.__bldProbe.recipe.json),recipe);
  assert.ok(tiles.some(([status,z,t])=>status===200 && z==="2" && t==="1"), JSON.stringify(tiles));
  assert.ok(tiles.every(([status])=>status===200));
  await page.screenshot({path:path.join(tmp,"planes.png")});
  const settings = section.locator("[data-channel-defaults]").first();
  await settings.locator("summary").click();
  const first = settings.locator("fieldset").first();
  await first.getByLabel("Display name").fill("Nuclei");
  await first.getByLabel("Colour", {exact:true}).fill("#33cc99");
  await first.getByLabel("Colour map").selectOption("magma");
  await first.getByLabel("Minimum").fill("15");
  const apply = settings.getByRole("button", { name: "Apply channel defaults" });
  assert.ok(await apply.isDisabled());
  await first.getByLabel("Maximum").fill("5");
  assert.ok(await apply.isDisabled());
  await first.getByLabel("Maximum").fill("201");
  await apply.click();
  await page.waitForFunction(() => window.__bldProbe.recipe.json.includes("Nuclei"));
  await control.getByText("Nuclei", {exact: true}).waitFor();
  const beforeFlip = await page.evaluate(() => window.__bldProbe.recipe.json);
  const flip = control.getByRole("button", {name: "Flip preview horizontally"});
  if (await flip.getAttribute("aria-pressed") !== "true") await flip.click();
  const vertical = control.getByRole("button", {name: "Flip preview vertically"});
  if (await vertical.getAttribute("aria-pressed") === "true") await vertical.click();
  assert.equal(await page.evaluate(() => window.__bldProbe.recipe.json), beforeFlip);
  await control.getByRole("button", {name: "Save orientation"}).click();
  await page.waitForFunction(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.flip_x === true);
  const registration = section.locator("[data-registration]").first();
  await registration.locator("summary").click();
  const matrix = registration.getByLabel("Pixel transform");
  const save = registration.getByRole("button", {name: "Apply registration"});
  await matrix.fill("1,2,2,4,0,0");
  assert.ok(await save.isDisabled());
  await registration.locator("input[type=file]").setInputFiles({
    name: "registration.csv", mimeType: "text/csv", buffer: Buffer.from("1,0,7\n0,-1,9\n0,0,1\n"),
  });
  await save.click();
  await page.waitForFunction(() => window.__bldProbe.recipe.json.includes("registration"));
  await page.getByText(/^Spatial sections /).click();
  await page.getByLabel("ROI column", {exact:true}).selectOption({label:"cell_type"});
  const roi = section.locator("[data-picture]").first().locator("label").filter({hasText:/^ROI/}).locator("select");
  await roi.locator("option").nth(1).waitFor({state:"attached"});
  const [region] = await roi.selectOption({index:1});
  assert.ok(region);
  await page.waitForFunction(() => window.__bldProbe.recipe.json.includes('"region"'));
  for (const [label, relative] of [["Bands", "multi-tiff"], ["Blob", "ome-zarr/blobs_image_v04.ome.zarr"]]) {
    writeFileSync(answer, path.join(ROOT, "tests/testthat/fixtures/viv", relative));
    if (!await source.getByLabel("Image label").isVisible()) await source.locator("summary").click();
    await source.getByLabel("Image label").fill(label);
    await source.getByRole("button", {name: "Choose TIFF or OME-Zarr folder"}).click();
    const addedFolder = section.locator('[data-picture="' + label + '"]');
    await addedFolder.locator("[data-channel-defaults]").waitFor({timeout: 30000});
    await addedFolder.locator(".bld-panel-fields select").first().selectOption("cell_box");
    await page.waitForFunction(n => window.__bldProbe.recipe.json.split("cell_box").length > n, label === "Bands" ? 1 : 2);
  }
  const slide = process.env.CNX_E2E_REMOTE_SLIDE;
  if (slide) {
    assert.equal(new URL(slide).hostname, "127.0.0.1");
    if (!await source.getByLabel("Image label").isVisible()) await source.locator("summary").click();
    await source.getByLabel("Image label").fill("Remote slide");
    await address.fill(slide);
    await source.getByRole("button", {name: "Allow 127.0.0.1 for this app"}).click();
    await remote.click();
    await added.waitFor();
    await page.waitForFunction(value => window.__bldProbe.recipe.json.includes(value), slide);
  }
  await page.locator(".bld-build").click();
  await page.waitForFunction(() => ["done", "failed"].includes(window.__bldProbe.buildState.phase), null, { timeout: 300000 });
  assert.equal(await page.evaluate(() => window.__bldProbe.buildState.phase), "done",
    (await page.locator(".bld-notice").allTextContents()).join(" "));
  const root = process.env.CNX_E2E_OUT;
  const manifests = readdirSync(root, {recursive:true}).filter(f => path.basename(f) === "manifest.json");
  const pictures = manifests.flatMap(f => JSON.parse(readFileSync(path.join(root,f), "utf8")).spatial?.sections ?? [])
    .flatMap(s => s.images);
  assert.equal(pictures.find(p => p.label === "Bands")?.channels.length, 3);
  assert.equal(pictures.find(p => p.label === "Blob")?.source.format, "ome-zarr");
  if (slide) {
    const linked = pictures.find(p => p.label === "Remote slide");
    assert.ok(linked);
    assert.ok(JSON.stringify(linked.source).includes(slide));
    assert.equal(linked.channels.length, 1);
  }
  const stain = pictures.find(p => p.label === "Test stain");
  // JSON preserves signed zero on some R builds. Both zeros map to the same pixel.
  assert.deepEqual(stain.affine.map(x => x === 0 ? 0 : x), [-1,0,0,-1,135,9]);
  assert.equal(stain.region, region);
  assert.ok(stain.roi);
  const channels = stain.channels;
  assert.equal(channels?.length, 2);
  assert.equal(channels[0].name, "Nuclei");
  assert.equal(channels[0].colormap, "magma");
  assert.equal(channels[0].color.toLowerCase(), "#33cc99");
  assert.deepEqual([channels[0].min, channels[0].max], [15, 201]);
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
