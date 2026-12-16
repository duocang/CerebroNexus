import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { ROOT, startApp, startBrowser, settled } from "../projection/harness.mjs";

test("VIV-18: remote single, companion and store tiles recover after interruption", async () => {
  const dir = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-http-"));
  const ids = ["single", "multi", "store"];
  const server = spawn("Rscript", [path.join(ROOT, "tests/e2e/viv/lib/remote.R"), ROOT, dir], { stdio: "inherit" });
  const exit = new Promise(resolve => server.once("exit", resolve));
  let app, browser;
  try {
    const limit = Date.now() + 90000;
    while (!existsSync(path.join(dir, "ready"))) {
      assert.ok(server.exitCode === null && Date.now() < limit, "fixture unavailable");
      await sleep(200);
    }
    app = await startApp({ remote_image_hosts: ["127.0.0.1"], beforeStart(tmp, config) {
      for (const id of ids) {
        const folder = path.join(dir, id + ".cnx");
        const hash = createHash("md5").update(readFileSync(path.join(folder, "manifest.json"))).digest("hex");
        config.datasets.push({ id, name: id, path: folder, fingerprint: "cnx1-" + hash });
      }
      writeFileSync(path.join(tmp, "config.json"), JSON.stringify(config));
    } });
    browser = await startBrowser();
    for (const [view, id] of [...ids.map(id => ["spatial", id]), ["linked_views", "store"]]) {
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      let offline = true;
      await page.route("**/tile/**", route => offline ?
        route.fulfill({ status: 502, body: "Temporary interruption" }) : route.continue());
      await page.goto(app.url + "?page=" + view + "&dataset=" + id);
      const retry = page.getByRole("button", { name: "Retry", exact: true });
      await retry.waitFor({ timeout: 30000 });
      offline = false;
      const response = page.waitForResponse(r => r.url().includes("/tile/"));
      await retry.click();
      assert.equal((await response).status(), 200, id);
      await retry.waitFor({ state: "hidden" });
      await settled(page, 600);
      if (view === "spatial") assert.ok(await page.locator(".cnx-channels-toggle").isVisible(), id);
      else assert.ok(await page.evaluate(() => window.__cnxProbe.panels().some(p => p.space === "section:000")));
      assert.deepEqual(errors, []);
      await page.close();
    }
  } finally {
    writeFileSync(path.join(dir, "done"), "");
    await browser?.close();
    await app?.stop();
    if (await Promise.race([exit, sleep(5000, -1, { ref: false })]) === -1) server.kill();
    await exit;
    rmSync(dir, { recursive: true, force: true });
  }
});
