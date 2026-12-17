// The original Xenium V1 image is local. See tools/reference/xenium_v1.R.
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { settled, startAppOn, startBrowser } from "../projection/harness.mjs";

const source = process.env.CNX_XENIUM;
test("V1 changes resolution without losing the field of view", { skip: !source }, async t => {
  const published = process.env.CNX_DEMO_APP;
  const tilePath = published ? "/cnx-tiles-v1/" : "/tile/";
  const app = await startAppOn(source, { published });
  t.after(() => app.stop());
  const browser = await startBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [], tiles = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("response", r => { if (r.url().includes(tilePath)) tiles.push(r.status()); });
  const panel = () => page.evaluate(() => window.__cnxProbe.panels()[0]);
  const pick = async option => {
    await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Background image" }) }).first().locator("button").click();
    await page.locator("[role=option]", { hasText: option }).first().click();
    await settled(page, 800);
  };
  await page.goto(app.url + "?page=spatial&dataset=" + (published ? "d01" : "a"), { waitUntil: "networkidle" });
  await settled(page, 600);
  assert.equal((await panel()).nPoints, 2000);
  assert.equal((await panel()).image.id, "000");
  assert.deepEqual(tiles, []);
  const initial = (await panel()).camera;
  assert.ok(initial);
  await pick("Morphology");
  assert.deepEqual((await panel()).camera, initial);
  for (let i = 0; i < 3; i++) await page.locator('.cnx-tools button[aria-label="Zoom in"]').first().click();
  await settled(page, 1200);
  const zoom = (await panel()).camera;
  assert.notDeepEqual(zoom, initial);
  await page.locator(".cnx-channels-toggle").click();
  const color = page.locator(".cnx-channels-panel .cnx-channel-color");
  assert.equal(await color.count(), 1);
  const capture = async () => {
    await page.mouse.move(1, 1);
    await settled(page, 600);
    const box = await page.locator(".cnx-canvas-frame canvas").first().boundingBox();
    return page.screenshot({ clip: { x: box.x + box.width / 2 - 100, y: box.y + box.height / 2 - 100, width: 200, height: 200 } });
  };
  const z = page.getByRole("slider", { name: "Z plane" });
  assert.equal(await z.getAttribute("max"), "11");
  // tifffile and NumPy, nearest quantiles of nonzero samples in the coarsest level.
  const highs = [1158, 1095, 1110, 1123, 1129, 1133, 1133, 1125, 1110, 1099, 588];
  const checkAuto = async () => {
    await page.locator(".cnx-channel-auto").click({ timeout: 15000 });
    await settled(page, 400);
    const index = Number(await z.inputValue()) - 1;
    assert.equal(await page.locator(".cnx-channel-window").textContent(), "1–" + highs[index]);
  };
  await checkAuto();
  const old = await capture();
  const count = tiles.length;
  assert.ok(count && tiles.every(s => s === 200));
  await color.fill(await color.inputValue() === "#ff0000" ? "#00ff00" : "#ff0000");
  assert.ok(!old.equals(await capture()));
  assert.equal(tiles.length, count);
  for (const key of ["End", "Home"]) {
    await z.press(key);
    await settled(page, 900);
    assert.equal(await z.inputValue(), key === "End" ? "11" : "1");
    await checkAuto();
    assert.deepEqual((await panel()).camera, zoom);
  }
  if (process.env.CNX_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "v1.png") });
  await page.locator(".cnx-channels-toggle").click();
  await pick("DAPI");
  assert.equal((await panel()).image.id, "000");
  assert.deepEqual((await panel()).camera, zoom);
  assert.deepEqual(errors, []);
});
