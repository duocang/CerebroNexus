// VIV-1102. Use tools/reference/xenium_focus.R with the original outs.zip.
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { openSettings, settled, startAppOn, startBrowser } from "../projection/harness.mjs";

const source = process.env.CNX_PRIME;
test("Prime 5K displays the four focus channels and restores cell polygons after zoom", { skip: !source }, async (t) => {
  const app = await startAppOn(source);
  t.after(() => app.stop());
  const browser = await startBrowser();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const tiles = [];
  page.on("response", r => {
    if (r.url().includes("/tile/")) tiles.push(r.status());
  });
  await page.goto(app.url + "?page=spatial&dataset=a", { waitUntil: "networkidle" });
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
  if (process.env.CNX_E2E_SHOTS) await page.screenshot({path: path.join(process.env.CNX_E2E_SHOTS, "prime-real.png")});
});
