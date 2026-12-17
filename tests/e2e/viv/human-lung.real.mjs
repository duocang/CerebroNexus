// Opt-in 10x preview. Build the fixture with tools/reference/viv_human_lung.R.
import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { startAppOn, startBrowser, settled } from "../projection/harness.mjs";

const mosaic = Boolean(process.env.CNX_MERSCOPE);
const label = mosaic ? "Vizgen mosaic" : "human lung H&E";
test("registered " + label + " loads behind real cells", async () => {
  const app = await startAppOn(process.env.CNX_MERSCOPE || process.env.CNX_LUNG);
  let browser;
  try {
    browser = await startBrowser();
    const page = await browser.newPage({ viewport: { width: 1440, height: 980 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(app.url + "?page=spatial&dataset=a");
    await page.waitForFunction(() => window.__cnxProbe?.gpu().tileTextures > 0, null, { timeout: 90000 });
    await settled(page, 1200);
    const count = await page.evaluate(() => window.__cnxProbe.requests().filter(r => r.kind === "tile" && r.ok).length);
    assert.ok(count > 0);
    console.log(label, "tiles", count);
    assert.deepEqual(errors, []);
    if (process.env.CNX_E2E_SHOTS) {
      await page.screenshot({path: path.join(process.env.CNX_E2E_SHOTS, mosaic ? "vizgen.png" : "human-lung.png")});
    }
  } finally {
    await browser?.close();
    await app.stop();
  }
});
