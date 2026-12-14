import assert from "node:assert/strict";
import { startBrowser } from "../../../tests/e2e/projection/harness.mjs";

const url = process.argv[2];
const browser = await startBrowser();
try {
  for (const suffix of ["", "/"]) {
    const page = await browser.newPage();
    const errors = [];
    const resources = new Set();
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", r => {
      const path = new URL(r.url()).pathname;
      if (path.includes("/cnx-data/") && r.ok()) resources.add(path);
    });
    const response = await page.goto(url + suffix, { timeout: 100000 });
    console.log("page", response.status(), new URL(page.url()).pathname);
    assert.equal(response.status(), 200);
    assert.equal(new URL(page.url()).pathname, "/demo/");
    await page.locator("[data-page=projection]").click({ timeout: 60000 });
    await page.waitForFunction(() => window.__cnxProbe?.panels().length > 0, null, { timeout: 60000 });
    const manifest = [...resources].find(p => p.endsWith("/manifest.json"));
    assert.ok(manifest?.startsWith("/demo/cnx-data/"));
    const m = await page.request.get(new URL(manifest, url).href);
    assert.ok(m.ok());
    console.log("manifest", m.status(), m.headers()["cache-control"], m.headers()["content-encoding"], "data paths", resources.size);
    assert.ok(resources.size >= 3);
    await page.locator("[data-page=groups]").click();
    await page.waitForFunction(() => window.__cnxProbe.page() === "groups");
    await page.waitForFunction(() => window.Shiny?.shinyapp?.isConnected());
    assert.deepEqual(errors, []);
    console.log("projection and groups opened");
    await page.close();
    if (!suffix) await new Promise(resolve => setTimeout(resolve, 45000));
  }
} finally {
  await browser.close();
}
