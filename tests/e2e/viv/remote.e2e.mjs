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
      const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 1 });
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
      if (id === "single") await checkChannelEdits(page);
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

// VIV-C-102/103/204/205. Compare the same plot area with the drawer open
// throughout. Editing the display of a loaded channel needs no new tiles.
async function checkChannelEdits(page) {
  await page.locator(".cnx-channels-toggle").click();
  const panel = page.locator(".cnx-channels-panel");
  const checkbox = panel.locator('input[type="checkbox"]').first();
  const colour = panel.locator(".cnx-channel-color:enabled").first();
  const plot = page.locator(".cnx-canvas-frame canvas").first();
  const capture = async () => {
    await settled(page, 500);
    return plot.screenshot({ animations: "disabled" });
  };
  await checkbox.waitFor();
  const before = await capture();
  let requests = 0;
  page.on("request", req => { if (req.url().includes("/tile/")) requests++; });
  const original = await colour.inputValue();
  const next = original === "#ff00ff" ? "#00ff00" : "#ff00ff";
  await colour.fill(next);
  assert.equal(await colour.inputValue(), next);
  const recoloured = await capture();
  assert.ok(!before.equals(recoloured), "changing colour updates the picture");
  await checkbox.uncheck();
  const hidden = await capture();
  assert.ok(!hidden.equals(recoloured), "hiding the channel updates the picture");
  assert.equal(requests, 0);
  await checkbox.check();
  await settled(page, 400);
  for (const selector of [".cnx-channels-overview", ".cnx-channels-split"]) {
    const button = panel.locator(selector);
    const previous = await button.getAttribute("aria-pressed");
    await button.click();
    assert.notEqual(await button.getAttribute("aria-pressed"), previous);
    if (selector === ".cnx-channels-split") {
      const handle = page.getByRole("separator", { name: "Split divider" });
      await handle.waitFor({ timeout: 5000 });
      const knob = handle.locator("circle").last();
      const bounds = await knob.boundingBox();
      assert.ok(bounds);
      const x = bounds.x + bounds.width / 2;
      const y = bounds.y + bounds.height / 2;
      const beforeDrag = requests;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 24, y, { steps: 6 });
      await page.mouse.up();
      await settled(page, 400);
      const moved = await knob.boundingBox();
      assert.ok(moved && moved.x > bounds.x + 1, "the divider follows a horizontal drag");
      assert.equal(requests, beforeDrag, "dragging the divider needs no new tiles");
    }
    await button.click();
    assert.equal(await button.getAttribute("aria-pressed"), previous);
  }
  // The stack has two depth planes and two times. Both controls are
  // one-based. A return to a resident plane should not contact the server.
  const baseline = await capture();
  for (const axis of ["Z", "T"]) {
    const slider = panel.getByRole("slider", { name: axis + " plane", exact: true });
    const first = await slider.inputValue({ timeout: 5000 });
    const target = first === "1" ? "2" : "1";
    const response = page.waitForResponse(r => r.url().includes("/tile/"), { timeout: 10000 });
    await slider.fill(target);
    assert.equal((await response).status(), 200);
    const changed = await capture();
    assert.ok(!changed.equals(baseline), axis + " changes the visible picture");
    const count = requests;
    await slider.fill(first);
    const restored = await capture();
    assert.equal(requests, count, axis + " reuses the loaded plane");
    assert.ok(restored.equals(baseline), axis + " restores the previous pixels");
  }
}
