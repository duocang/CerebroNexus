import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { ROOT, startBrowser, startBuilder } from "./harness.mjs";

test("align a picture locally and commit once per edit", async (t) => {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "picture-list-"));
  const answer = path.join(tmp, "pick.txt");
  process.env.CNX_E2E_PICS = tmp;
  process.env.CNX_E2E_PICK_IMAGE_FILE = answer;
  process.env.CNX_E2E_PICK = path.join(ROOT, "inst/extdata/examples/small_spatialdata.zip");
  writeFileSync(answer, path.join(tmp, "ok.png"));
  const browser = await startBrowser();
  t.after(() => browser.close());
  const app = await startBuilder({ setup: readFileSync(path.join(import.meta.dirname, "pictures.R"), "utf8") });
  t.after(() => app.stop());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(e.stack));
  let edits = 0,
    sent = 0,
    reply = 0;
  page.on("websocket", (ws) => {
    ws.on("framesent", ({ payload }) => {
      if (String(payload).includes("bld_edit")) {
        edits++;
        sent = Date.now();
      }
    });
    ws.on("framereceived", ({ payload }) => {
      if (String(payload).includes("bld_state")) reply = Date.now();
    });
  });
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
  await name.fill("Test stain");
  const start = Date.now();
  await add.press("Enter");
  await wait(() => window.__bldProbe.preview?.loadedPictures?.includes("Test stain"));
  const panel = page.locator(".bld-align");
  const picker = page.locator('[data-field="preview.section"]');
  if (await picker.count()) await picker.selectOption({ index: 1 });
  await panel.locator("summary").click({ timeout: 8000 });
  await panel.getByText("Drag image").click();
  const canvas = page.locator(".bld-preview canvas");
  await canvas.scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS ?? tmp, "align.png") });
  const box = await canvas.boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2;
  const requests = () => page.evaluate(() => window.__bldProbe.preview.requests);
  const jobs = () => page.evaluate(() => window.__bldProbe.jobs.length);
  const workers = () => {
    const rows = execFileSync("ps", ["-eo", "pid=,ppid=,comm="], { encoding: "utf8" })
      .trim()
      .split("\n")
      .map((line) => line.trim().split(/\s+/));
    const tree = new Set([String(app.pid)]);
    for (let count = 0; count !== tree.size;) {
      count = tree.size;
      for (const [pid, parent] of rows) if (tree.has(parent)) tree.add(pid);
    }
    return rows.filter(([pid, , name]) => tree.has(pid) && name === "R").map(([pid]) => pid);
  };
  const initial = await requests();
  const before = edits;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 42, y + 20, { steps: 200 });
  assert.equal(await requests(), initial);
  assert.equal(edits, before);
  await page.mouse.up();
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.dx);
  assert.equal(edits, before + 1);
  const value = () => page.evaluate(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align);
  const reset = async () => {
    await panel.getByText("Reset image").click();
    await wait(() => !JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align);
  };
  await reset();
  const count = await jobs();
  const processes = workers();
  assert.ok(processes.includes(String(app.pid)));
  const times = [];
  const observed = new Set(processes);
  const monitor = setInterval(() => workers().forEach((p) => observed.add(p)), 50);
  try {
    for (let i = 1; i <= 50; i++) {
      await panel.getByText("Right", { exact: true }).click();
      await page.waitForFunction((n) => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.dx === n, i, { timeout: 10000 });
      times.push(reply - sent);
      assert.equal(await jobs(), count);
    }
  } finally {
    clearInterval(monitor);
  }
  assert.deepEqual([...observed], processes);
  assert.equal(edits, before + 52);
  console.log(
    "drag requests 0, release 1, 50 edits, jobs",
    count,
    "R processes",
    processes.length,
    "roundtrip ms median/max",
    times.sort((a, b) => a - b)[25],
    times[49],
  );
  await reset();
  const input = panel.getByLabel("Scale X", { exact: true });
  await input.fill("0");
  assert.match(await panel.getByRole("alert").innerText(), /above zero/);
  await input.fill("1.5");
  await input.press("Enter");
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.scale_x === 1.5);
  assert.equal((await value()).scale_x, 1.5);
  await reset();
  for (const [field, amount] of [
    ["Rotation", "45"],
    ["Opacity", "0.2"],
    ["X position", "50"],
    ["Scale X", "1.5"],
  ]) {
    const original = await canvas.screenshot();
    const control = panel.getByLabel(field, { exact: true });
    await control.fill(amount);
    assert.ok(!original.equals(await canvas.screenshot()), field);
    await control.press("Enter");
    await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align);
    await reset();
  }
  const original = await canvas.screenshot();
  await panel.getByText("Flip X").click();
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.flip_x);
  assert.ok(!original.equals(await canvas.screenshot()));
  await reset();
  const horizontal = panel.getByLabel("X position", { exact: true });
  const vertical = panel.getByLabel("Y position", { exact: true });
  await horizontal.fill("2.5");
  await horizontal.press("Enter");
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.dx === 2.5);
  await vertical.fill("-3.5");
  await vertical.press("Enter");
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.dy === -3.5);
  const prior = edits;
  await panel.getByText("Round position", { exact: true }).click();
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.dy === -4);
  assert.equal((await value()).dx, 2);
  assert.equal(edits, prior + 1);
  await reset();
  const slider = panel.getByLabel("Opacity slider");
  const baseline = edits;
  await slider.press("ArrowLeft");
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images[0].align?.opacity === 0.99);
  assert.equal(edits, baseline + 1);
  assert.equal(await panel.getByLabel("Opacity", { exact: true }).inputValue(), "0.99");
  await reset();
  await page.getByText("Point appearance and orientation", { exact: false }).click();
  await page.getByLabel("Rotate points only", { exact: false }).check();
  const turn = page.getByLabel("View rotation", { exact: true });
  const turnStart = edits;
  await turn.fill("30");
  await turn.press("Tab");
  await wait(() => JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial.images.some(i => i.align?.rotation === -30));
  assert.equal(edits, turnStart + 1);
  assert.deepEqual(page.problems, []);
});
