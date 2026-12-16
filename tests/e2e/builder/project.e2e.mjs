import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, statSync, utimesSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { openBuilder, ROOT, startBrowser, startBuilder } from "./harness.mjs";

const ready = page => page.waitForFunction(() => {
  const p = window.__bldProbe;
  return ["ready", "configurable"].includes(p?.datasets[0]?.status) && !p.jobs.some(j => ["running", "queued"].includes(j.state));
}, null, { timeout: 180000 });

async function folder(page, dir, action) {
  await page.locator(".bld-project-typed summary").click();
  await page.locator('[data-field="project.path"]').fill(dir);
  await page.locator(`[data-action="${action}-project-here"]`).click();
  await page.locator('[data-field="project.name"]').filter({hasText: path.basename(dir)}).waitFor({ timeout: 30000 });
}

test("B-22: reopen a Project from cache, detect a source change and reread only on request", async t => {
  const base = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "project-flow-"));
  const file = path.join(base, "source.rds");
  const project = path.join(base, "Study");
  mkdirSync(project);
  copyFileSync(path.join(ROOT, "inst/extdata/examples/pbmc_seurat.rds"), file);
  const initial = new Date(Date.now() - 60000);
  utimesSync(file, initial, initial);
  process.env.CNX_E2E_PICK = file;
  const setup = 'options(cerebro.builder.recent_file = tempfile())\n' +
    readFileSync(path.join(import.meta.dirname, "add.R"), "utf8")
      .replace("c(root, dirname(scratch))", "c(root, dirname(scratch), dirname(Sys.getenv('CNX_E2E_PICK')))");
  const browser = await startBrowser();
  t.after(() => browser.close());
  const first = await startBuilder({setup});
  try {
    const page = await openBuilder(browser, first);
    await page.locator("[data-action=add-files]").click();
    await ready(page);
    await folder(page, project, "save");
    await page.close();
  } finally {
    await first.stop();
  }
  // On Linux relatime, make atime older than mtime so even one read is observable.
  const old = new Date(1000000000000);
  utimesSync(file, old, initial);
  const second = await startBuilder({setup});
  t.after(() => second.stop());
  const page = await openBuilder(browser, second);
  await page.waitForSelector("#bld-app[data-ready=true]");
  await folder(page, project, "open");
  await ready(page);
  const accessed = () => statSync(file).atimeMs > old.getTime();
  assert.equal(accessed(), false, "a cache hit needs no source read");
  const later = new Date(Date.now() + 60000);
  utimesSync(file, old, later);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await page.waitForFunction(() => window.__bldProbe.datasets[0].status === "changed");
  assert.equal(accessed(), false, "a changed source needs author confirmation");
  assert.ok(await page.evaluate(() => window.__bldProbe.problems.some(i => i.code === "BI-S06")));
  await page.locator("[data-action=reread-source]").click();
  await ready(page);
  if (process.platform === "linux") assert.ok(accessed(), "the explicit reread accesses the source");
  assert.deepEqual(page.problems, []);
});
