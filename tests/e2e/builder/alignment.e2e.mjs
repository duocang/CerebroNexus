// From srcts: CNX_E2E_TMP=<scratch> node --test ../tests/e2e/builder/alignment.e2e.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { ROOT, startBrowser } from "../projection/harness.mjs";
import { viewport } from "./lib/pixelcompare.mjs";

for (const mode of ["combined", "rotate", "flip", "scale", "shift", "large", "roi", "multi", "visium", "xenium"]) {
  test("B-13l: draft and assembled pixels agree without reloading: " + mode, async () => {
    const temp = process.env.CNX_E2E_TMP;
    if (!temp) throw new Error("CNX_E2E_TMP is required");
    const dir = mkdtempSync(path.join(temp, "alignment-"));
    execFileSync("Rscript", ["tests/e2e/builder/alignment.R", dir, mode], { cwd: ROOT, stdio: "inherit" });
    const src = path.join(ROOT, "srcts");
    const require = createRequire(path.join(src, "package.json"));
    const dist = path.join(ROOT, "inst/web/dist");
    const bundle = await require("esbuild").build({
      entryPoints: [path.join(import.meta.dirname, "lib/alignment.tsx")],
      tsconfig: path.join(src, "tsconfig.json"), nodePaths: [path.join(src, "node_modules")],
      bundle: true, write: false, format: "esm", jsx: "automatic", jsxImportSource: "preact",
    });
    const browser = await startBrowser();
    try {
      const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
      const errors = [];
      page.on("pageerror", (e) => { errors.push(e.message); console.error(e.message); });
      await page.route("http://localhost/**", async (route) => {
        const file = new URL(route.request().url()).pathname.slice(1);
        if (!file) return route.fulfill({ contentType: "text/html", body:
          '<link rel="stylesheet" href="/builder.css"><style>.bld-preview-frame{width:800px!important;height:600px!important;flex:none!important}</style>' +
          '<div id="builder"></div><canvas id="viewer" width="800" height="600"></canvas><script type="module" src="/entry.js"></script>' });
        if (file === "entry.js") return route.fulfill({ contentType: "text/javascript", body: bundle.outputFiles[0].text });
        const base = /[.](js|css)$/.test(file) ? dist : dir;
        const full = path.resolve(base, file);
        if (!full.startsWith(base + path.sep) || !existsSync(full) || !statSync(full).isFile()) return route.fulfill({ status: 404 });
        return route.fulfill({ path: full });
      });
      await page.goto("http://localhost/");
      await page.waitForFunction(() => window.compare?.ready(), undefined, { timeout: 15000 }).catch(async (err) => {
        console.error("Preview did not settle", await page.evaluate(() => window.compare?.diagnostics()), errors, await page.locator("body").innerText());
        throw err;
      });
      const requests = [];
      page.on("request", (request) => requests.push(request.url()));
      await page.evaluate(() => window.compare.edit());
      await page.waitForFunction(() => window.compare.applied());
      const result = await page.evaluate(() => window.compare.pixels());
      console.log("B-13l", mode, result);
      await page.screenshot({ path: path.join(dir, "comparison.png"), fullPage: true });
      assert.equal(result.backend, result.viewerBackend);
      assert.equal(result.reused, true);
      assert.equal(result.requests, 0);
      assert.ok(result.changed.different > 10000);
      assert.deepEqual(result.final, { different: 0, maxChannel: 0 });
      await page.evaluate(() => window.compare.reset());
      await page.waitForFunction(() => window.compare.restored());
      assert.deepEqual(await page.evaluate(() => window.compare.resetPixels()), { different: 0, maxChannel: 0 });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      assert.deepEqual(requests, []);
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  });
}
