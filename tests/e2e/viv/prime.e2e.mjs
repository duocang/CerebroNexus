// VIV-1102. Use tools/reference/xenium_focus.R with the original outs.zip.
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { openSettings, settled, startAppOn, startBrowser } from "../projection/harness.mjs";

const source = process.env.CNX_PRIME;
test("Prime 5K displays the four focus channels and restores cell polygons after zoom", { skip: !source }, async (t) => {
  const published = process.env.CNX_DEMO_APP;
  const tilePath = published ? "/cnx-tiles-v1/" : "/tile/";
  const app = await startAppOn(source, { published });
  t.after(() => app.stop());
  const browser = await startBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  let requests = 0;
  page.on("request", r => { if (r.url().includes(tilePath)) requests++; });
  const tiles = [];
  page.on("response", r => {
    if (r.url().includes(tilePath)) tiles.push(r.status());
  });
  await page.goto(app.url + "?page=spatial&dataset=" + (published ? "d01" : "a"), { waitUntil: "networkidle" });
  await settled(page, 600);
  const panel = () => page.evaluate(() => window.__cnxProbe.panels()[0]);
  assert.equal((await panel()).nPoints, 63162);
  await page.locator(".cnx-channels-toggle").click();
  assert.equal(await page.locator(".cnx-channels-panel .cnx-channel-color").count(), 4);
  await page.locator(".cnx-channels-toggle").click();
  for (let i = 0; i < 6; i++) await page.locator('.cnx-tools button[aria-label="Zoom in"]').first().click();
  await settled(page, 800);
  const before = (await panel()).overlays.boundaries;
  console.log("visible polygons", before);
  assert.ok(before.on && before.polygons > 0 && before.vertices >= 3 * before.polygons);
  const cycle = async (count) => {
    await openSettings(page);
    const drawer = page.locator(".cnx-drawer[aria-label=Settings]");
    for (let i = 0; i < count; i++) await drawer.locator("button", { hasText: /^Cells: / }).click();
    await drawer.locator(".cnx-drawer-close").click();
    await settled(page, 600);
  };
  await cycle(2);
  assert.equal((await panel()).overlays.boundaries.polygons, 0);
  await cycle(1);
  assert.deepEqual((await panel()).overlays.boundaries, before);
  assert.equal(await page.evaluate(() => window.__cnxProbe.requests().filter(r => r.url.endsWith("/bounds.bin")).length), 1);
  assert.ok(tiles.includes(200) && tiles.every(s => s < 400));
  await page.locator(".cnx-channels-toggle").click();
  const controls = page.locator(".cnx-channels-panel");
  const checks = controls.locator('input[type="checkbox"]');
  const colors = controls.locator(".cnx-channel-color");
  const plot = page.locator(".cnx-canvas-frame canvas").first();
  const capture = async () => {
    await page.mouse.move(1, 1);
    await settled(page, 600);
    // The channel controls float above the canvas. Compare a fixed tissue crop.
    const box = await plot.boundingBox();
    return page.screenshot({ clip: { x: box.x + box.width / 2 - 100, y: box.y + box.height / 2 - 100, width: 200, height: 200 } });
  };
  assert.equal(await checks.count(), 4);
  const original = [];
  for (let i = 0; i < 4; i++) {
    original.push(await checks.nth(i).isChecked());
    await checks.nth(i).check();
  }
  const all = await capture();
  const loaded = requests;
  for (let i = 0; i < 4; i++) {
    const color = colors.nth(i);
    const saved = await color.inputValue();
    await color.fill(saved === "#ff00ff" ? "#00ff00" : "#ff00ff");
    const painted = await capture();
    assert.ok(!painted.equals(all), "channel " + i + " recoloured");
    await checks.nth(i).uncheck();
    assert.ok(!(await capture()).equals(painted), "channel " + i + " hidden");
    await color.fill(saved);
    await checks.nth(i).check();
    assert.ok((await capture()).equals(all), "channel " + i + " restored");
    assert.equal(requests, loaded);
  }
  console.log("four channels restored with no additional tile requests");
  for (let i = 0; i < 4; i++) await checks.nth(i).setChecked(original[i]);
  await page.locator(".cnx-channels-toggle").click();
  await settled(page, 600);
  if (process.env.CNX_E2E_SHOTS) await page.screenshot({path: path.join(process.env.CNX_E2E_SHOTS, "prime-real.png")});
});

// Reopen in an independent browser context so session memory cannot mask a missing field.
test("Prime 5K Linked views restores channel colours and split choices from JSON", { skip: !source }, async (t) => {
  const published = process.env.CNX_DEMO_APP;
  const tilePath = published ? "/cnx-tiles-v1/" : "/tile/";
  const app = await startAppOn(source, { published });
  t.after(() => app.stop());
  const browser = await startBrowser();
  t.after(() => browser.close());
  const errors = [];
  const open = async () => {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(app.url + "?page=linked_views", { waitUntil: "networkidle" });
    await settled(page, 600);
    return page;
  };
  const show = async page => {
    const panel = page.locator(".cnx-channels-panel");
    if (!await panel.isVisible()) await page.locator(".cnx-channels-toggle").click({ timeout: 10000 });
    await panel.waitFor();
    return panel;
  };
  const page = await open();
  const panel = await show(page);
  const color = panel.locator(".cnx-channel-color").first();
  const next = await color.inputValue() === "#00abef" ? "#aa5500" : "#00abef";
  await color.fill(next);
  await panel.locator(".cnx-channels-split").click();
  const right = panel.locator(".cnx-channel-right");
  assert.equal(await right.count(), 4);
  for (let i = 0; i < 4; i++) await right.nth(i).setChecked(i % 2 === 0);
  await settled(page, 600);
  await page.locator(".cnx-share-button").click();
  const wait = page.waitForEvent("download");
  await page.locator("dialog button", { hasText: "Download JSON" }).click();
  const file = await (await wait).path();
  const fresh = await open();
  await fresh.locator("input[aria-label='View file']").setInputFiles(file);
  await fresh.waitForFunction(() => window.__cnxProbe.controls().viewNote !== null);
  await settled(fresh, 600);
  const restored = await show(fresh);
  assert.equal(await restored.locator(".cnx-channel-color").first().inputValue(), next);
  assert.deepEqual(await restored.locator(".cnx-channel-right").evaluateAll(inputs => inputs.map(i => i.checked)), [true, false, true, false]);
  assert.equal(await fresh.getByRole("separator", { name: "Split divider" }).count(), 1);
  await fresh.getByRole("button", { name: "Dismiss view message" }).click();
  assert.equal(await fresh.locator("[data-view-note]").count(), 0);
  assert.deepEqual(errors, []);
});
