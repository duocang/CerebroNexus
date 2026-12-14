import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { ROOT, settled, startAppOn, startBrowser } from "../projection/harness.mjs";

const require = createRequire(path.join(ROOT, "srcts", "package.json"));
const dir = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-spatial-tiff-"));
let app;
before(async () => {
  execFileSync("Rscript", [path.join(ROOT, "tests/e2e/viv/lib/make-rtiff.R"), ROOT, dir, "spatial"], { stdio: "inherit" });
  app = await startAppOn(path.join(dir, "rtiff.cnx"));
});
after(async () => {
  await app?.stop();
  rmSync(dir, { recursive: true, force: true });
});

for (const backend of ["webgl2", "canvas2d"]) {
  test(`VIV-19: spatial TIFF screen and PNG agree on ${backend}`, async (t) => {
    const browser = backend === "webgl2" ? await startBrowser() : await require("playwright-core").chromium.launch({
      channel: process.env.CNX_E2E_CHANNEL ?? "chrome", headless: true, args: ["--disable-3d-apis"],
    });
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 });
    const errors = [];
    const tiles = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", r => {
      if (r.url().includes("/tile/")) tiles.push(r.status());
      if (r.status() >= 400) errors.push(r.url());
    });
    await page.goto(app.url + "?page=spatial&dataset=a", { waitUntil: "networkidle" });
    await settled(page, 600);
    assert.equal(await page.evaluate(() => window.__cnxProbe.gpu().backend), backend);
    await page.locator(".cnx-channels-toggle").click();
    const overview = page.locator(".cnx-channels-overview");
    if (await overview.getAttribute("aria-pressed") === "true") await overview.click();
    await page.locator(".cnx-channels-toggle").click();
    await settled(page, 600);
    // A cold R tile reader can still be opening the TIFF when the cells
    // are already visible. The first export waits for every active source.
    const save = () => Promise.all([
      page.waitForEvent("download", { timeout: 90000 }),
      page.locator('.cnx-tools button[aria-label="Download PNG"]').click(),
    ]);
    await save();
    await settled(page, 600);
    console.log(backend, "tile responses", tiles, errors);
    assert.ok(tiles.length && tiles.every(s => s === 200));
    await page.evaluate(() => {
      const c = document.querySelector(".cnx-canvas-frame canvas");
      const copy = document.createElement("canvas");
      copy.width = c.width;
      copy.height = c.height;
      const ctx = copy.getContext("2d");
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue("--cnx-color-canvas").trim();
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(c, 0, 0);
      window.screenCopy = copy;
    });
    const [download] = await save();
    const result = await page.evaluate(async data => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const c = window.screenCopy;
      const ctx = c.getContext("2d");
      const bytes = () => ctx.getImageData(0, 0, c.width, c.height).data;
      const screen = bytes();
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0);
      const png = bytes();
      let different = 0, coloured = 0;
      for (let i = 0; i < png.length; i += 4) {
        if (screen[i] !== png[i] || screen[i+1] !== png[i+1] || screen[i+2] !== png[i+2] || screen[i+3] !== png[i+3]) different++;
        if (screen[i] !== screen[i+1] || screen[i] !== screen[i+2]) coloured++;
      }
      return { screen: [c.width, c.height], png: [img.width, img.height], different, coloured };
    }, readFileSync(await download.path()).toString("base64"));
    console.log(backend, result);
    assert.deepEqual(result.screen, result.png);
    assert.ok(result.coloured > 1000);
    assert.equal(result.different, 0);
    assert.deepEqual(errors, []);
  });
}
