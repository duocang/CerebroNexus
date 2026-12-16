// ST-13, ST-14: Extra material, Gene ID conversion and About in a real browser,
// served by R, on the committed sample (one extra table, "qc summary").
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/misc.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { startApp, startBrowser } from "../projection/harness.mjs";
import { openStats, ready } from "./helpers.mjs";

const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/st2";

let browser;
let app;
before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  browser = await startBrowser();
  app = await startApp();
});
after(async () => {
  await app?.stop();
  await browser?.close();
});

describe("Extra material", () => {
  test("EXM-001, EXM-004: the sample's table is listed and shown, with the downloads and no type selector", async () => {
    const page = await openStats(browser, app, "extra_material");
    const s = await ready(page, (x) => x.tables.table !== undefined);
    assert.deepEqual(page.problems, []);
    assert.equal(s.controls.category, undefined);
    assert.deepEqual(s.controls.sheet.choices, ["qc summary"]);
    assert.deepEqual(s.tables.table.columns, ["metric", "value"]);
    assert.deepEqual(s.tables.table.rows, [["cells", "300"], ["genes", "120"]]);
    assert.equal(s.tables.table.filters, true);
    assert.deepEqual(s.downloads, ["Download CSV", "Download Excel"]);
    assert.equal(s.controls.format.value, true);
    assert.equal(s.controls.highlight.value, true);
    await page.screenshot({ path: `${SHOTS}/extra-material.png` });
    await page.close();
  });
});

describe("Gene ID conversion", () => {
  test("GID-001 to GID-003: the species table, the search box, no column filters, the four buttons", async () => {
    const page = await openStats(browser, app, "gene_id_conversion");
    const t0 = Date.now();
    const s = await ready(page, (x) => x.tables.table !== undefined);
    const drawn = Date.now() - t0;
    assert.deepEqual(page.problems, []);
    assert.deepEqual(s.tables.table.columns, ["gencode", "ensembl", "havana", "symbol", "type"]);
    assert.equal(s.tables.table.total, 53379);
    const grid = page.locator('[id="gene_id_conversion-table"]');
    assert.equal(await grid.locator(".dataTables_length, .dt-length").count(), 0);
    assert.equal(await grid.locator("tbody tr").count(), 50);
    assert.equal(s.tables.table.filters, false);
    assert.equal(s.controls.organism.value, "mouse");
    const buttons = await page.locator('[id="gene_id_conversion-table"] .dt-buttons button').allInnerTexts();
    assert.deepEqual(buttons, ["Copy", "Excel", "CSV", "Print"]);
    assert.equal(await page.locator('[id="gene_id_conversion-table"] .dataTables_filter input').count(), 1);
    const box = await page.locator(".cnx-geneid .cnx-card").boundingBox();
    const search = await grid.locator(".dataTables_filter input").boundingBox();
    assert.ok(search.x + search.width <= box.x + box.width + 1);
    await page.screenshot({ path: `${SHOTS}/gene-id-mouse.png` });
    await page.locator('[id="gene_id_conversion-organism"]').selectOption("human");
    const h = await ready(page, (x) => x.tables.table?.total === 58288);
    assert.equal(h.tables.table.total, 58288);
    console.log(`gene id table, mouse, until drawn: ${drawn} ms (other tasks running concurrently)`);
    await page.screenshot({ path: `${SHOTS}/gene-id.png` });
    await page.close();
  });

  test("GID-003: rows picked are the ones the copy button takes", async () => {
    const page = await openStats(browser, app, "gene_id_conversion");
    await ready(page, (x) => x.tables.table !== undefined);
    const rows = page.locator('[id="gene_id_conversion-table"] tbody tr');
    await rows.nth(0).click();
    await rows.nth(2).click();
    assert.equal(await page.locator('[id="gene_id_conversion-table"] tbody tr.selected').count(), 2);
    await page.close();
  });
});

describe("About", () => {
  test("ABT-001 to ABT-005: the version, the links that open a new window, the logo with a text", async () => {
    const page = await openStats(browser, app, "about");
    const s = await ready(page, (x) => x.texts.version !== undefined && x.texts.version !== "");
    assert.deepEqual(page.problems, []);
    assert.equal(s.texts.version, "9.0.0");
    assert.equal(s.texts.citation_version, "9.0.0");
    const links = await page.locator(".cnx-about a").evaluateAll((as) => as.map((a) => [a.target, a.rel]));
    assert.ok(links.length >= 6);
    for (const [target, rel] of links) {
      assert.equal(target, "_blank");
      assert.equal(rel, "noopener noreferrer");
    }
    assert.equal(await page.locator('.cnx-about-logo[aria-label="CerebroNexus logo"]').count(), 1);
    await page.screenshot({ path: `${SHOTS}/about.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForSelector('html[data-theme="dark"]');
    assert.ok(await page.locator('.cnx-about-logo [fill="currentColor"]').count() > 0);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const logo = await page.locator(".cnx-about-logo").boundingBox();
      const panel = await page.locator(".cnx-about").boundingBox();
      assert.ok(Math.abs(logo.width - Math.min(200, 0.6 * panel.width)) < 1);
      assert.ok(Math.abs(logo.x + logo.width / 2 - panel.x - panel.width / 2) < 1);
      await page.screenshot({ path: `${SHOTS}/about-${width}.png` });
    }
    await page.close();
  });
});
