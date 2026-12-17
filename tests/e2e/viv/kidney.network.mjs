import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { ROOT, startApp, startBrowser, settled } from "../projection/harness.mjs";

// Explicit network check. Run separately from the offline suite.
test("Vanderbilt kidney loads through the Viewer tile route", async () => {
  const dir = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-kidney-"));
  const ids = ["kidney"];
  let app, browser;
  try {
    execFileSync("Rscript", ["tools/reference/viv_kidney.R", dir], { cwd: ROOT, stdio: "inherit", timeout: 150000 });
    app = await startApp({ remote_image_hosts: ["viv-demo.storage.googleapis.com"], beforeStart(tmp, config) {
      for (const id of ids) {
        const folder = path.join(dir, id + ".cnx");
        const hash = createHash("md5").update(readFileSync(path.join(folder, "manifest.json"))).digest("hex");
        config.datasets.push({ id, name: id, path: folder, fingerprint: "cnx1-" + hash });
      }
      writeFileSync(path.join(tmp, "config.json"), JSON.stringify(config));
    } });
    browser = await startBrowser();
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const first = page.waitForResponse(r => r.url().includes("/tile/") && r.ok(), { timeout: 90000 });
    await page.goto(app.url + "?page=spatial&dataset=kidney");
    const bytes = await (await first).body();
    assert.ok(bytes.length > 8);
    await page.locator(".cnx-channels-toggle").waitFor();
    await settled(page, 1000);
    if (process.env.CNX_E2E_SHOTS) {
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "kidney.png") });
    }
    console.log("first tile response bytes", bytes.length);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await app?.stop();
    rmSync(dir, { recursive: true, force: true });
  }
});
