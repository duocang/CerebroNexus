// ST-13, ST-14: Extra material, Gene ID conversion and About in a real browser,
// served by R, on the committed sample (one extra table, "qc summary").
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/misc.e2e.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { startApp, startBrowser } from "../projection/harness.mjs";
import { openStats, readZip, ready } from "./helpers.mjs";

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

test("large extra tables page and filter on the server and export the filtered rows", async () => {
  const large = await startApp({ beforeStart(tmp, config) {
    for (const [dataset, count] of [[config.datasets[0], 50000], [config.datasets[1], 6]]) {
      const dir = dataset.path;
      const manifestFile = path.join(dir, "manifest.json");
      const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
      const entry = manifest.tables.find((item) => item.kind === "extra_table");
      const file = path.join(dir, entry.res.path);
      execFileSync("Rscript", ["-e", 'args <- commandArgs(TRUE); rows <- seq_len(as.integer(args[2])); labels <- sprintf("row-%05d", rows); labels[1:4] <- c("group2", "group10", "group2", "group10"); qs2::qs_save(data.frame(metric = labels, value = rows), args[1])', file, String(count)]);
      const data = readFileSync(file);
      entry.n_rows = count;
      entry.res.bytes = data.length;
      entry.res.hash = `md5:${createHash("md5").update(data).digest("hex")}`;
      const json = JSON.stringify(manifest);
      writeFileSync(manifestFile, json);
      dataset.fingerprint = `cnx1-${createHash("md5").update(json).digest("hex")}`;
    }
    writeFileSync(path.join(tmp, "config.json"), JSON.stringify(config));
  } });
  try {
    const page = await openStats(browser, large, "extra_material");
    const first = await ready(page, (s) => s.tables.table?.total === 50000);
    assert.equal(first.tables.table.rows.length, 20);
    const table = page.locator('[id="extra_material-table"]');
    await table.getByRole("button", { name: "Next", exact: true }).click();
    await ready(page, (s) => s.tables.table?.rows[0]?.[0] === "row-00021");
    await table.getByRole("button", { name: "value", exact: true }).click();
    await table.getByRole("button", { name: "value", exact: true }).click();
    await ready(page, (s) => s.tables.table?.rows[0]?.[0] === "row-50000");
    await table.getByRole("spinbutton", { name: "Filter value min" }).fill("49998");
    await ready(page, (s) => s.tables.table?.total === 3);
    await table.getByRole("searchbox").fill("row-49999");
    await ready(page, (s) => s.tables.table?.total === 1);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      table.getByRole("button", { name: "CSV", exact: true }).click(),
    ]);
    assert.match(readFileSync(await download.path(), "utf8"), /"row-49999",49999\n$/);
    const smallPage = await openStats(browser, large, "extra_material", "b");
    for (const sortedPage of [page, smallPage]) {
      const sorted = sortedPage.locator('[id="extra_material-table"]');
      await sorted.getByRole("spinbutton", { name: "Filter value min" }).fill("");
      await sorted.getByRole("searchbox").fill("group");
      await ready(sortedPage, (s) => s.tables.table?.total === 4);
      await sorted.getByRole("button", { name: "metric", exact: true }).click();
      const expectOrder = async (rows) => {
        await ready(sortedPage, (s) => JSON.stringify(s.tables.table?.rows) === JSON.stringify(rows));
      };
      await expectOrder([["group10", "2"], ["group10", "4"], ["group2", "1"], ["group2", "3"]]);
      await sorted.getByRole("button", { name: "metric", exact: true }).click();
      await expectOrder([["group2", "1"], ["group2", "3"], ["group10", "2"], ["group10", "4"]]);
      await sorted.getByRole("button", { name: "value", exact: true }).click({ modifiers: ["Shift"] });
      await sorted.getByRole("button", { name: "value", exact: true }).click({ modifiers: ["Shift"] });
      await expectOrder([["group2", "3"], ["group2", "1"], ["group10", "4"], ["group10", "2"]]);
    }
    assert.deepEqual(smallPage.problems, []);
    await smallPage.close();
    assert.deepEqual(page.problems, []);
    await page.close();
  } finally {
    await large.stop();
  }
});

describe("Gene ID conversion", () => {
  test("GID-001 to GID-003: the species table, the search box, no column filters, the four buttons", async () => {
    const page = await openStats(browser, app, "gene_id_conversion");
    const s = await ready(page, (x) => x.tables.table !== undefined);
    assert.deepEqual(page.problems, []);
    assert.deepEqual(s.tables.table.columns, ["gencode", "ensembl", "havana", "symbol", "type"]);
    assert.equal(s.tables.table.total, 53379);
    const grid = page.locator('[id="gene_id_conversion-table"]');
    assert.equal(await grid.locator(".dataTables_length, .dt-length").count(), 0);
    assert.equal(await grid.locator("tbody tr").count(), 50);
    assert.equal(s.tables.table.filters, false);
    assert.equal(s.controls.organism.value, "mouse");
    await page.getByRole("button", { name: "About Gene ID/symbol conversion" }).click();
    const info = page.getByRole("dialog", { name: "Gene ID/symbol conversion" });
    assert.match(await info.innerText(), /mouse M16; human 27/);
    await page.keyboard.press("Escape");

    const buttons = await page.locator(".cnx-geneid-toolbar button").allInnerTexts();
    assert.deepEqual(buttons, ["Copy", "Excel", "CSV", "Print"]);
    assert.equal(await page.getByRole("searchbox").count(), 1);
    const box = await page.locator(".cnx-geneid .cnx-card").boundingBox();
    const search = await page.getByRole("searchbox").boundingBox();
    assert.ok(search.x + search.width <= box.x + box.width + 1);
    await page.screenshot({ path: `${SHOTS}/gene-id-mouse.png` });
    await page.locator('[id="gene_id_conversion-organism"]').selectOption("human");
    const h = await ready(page, (x) => x.tables.table?.total === 58288);
    assert.equal(h.tables.table.total, 58288);
    await page.screenshot({ path: `${SHOTS}/gene-id.png` });
    await page.close();
  });

  test("GID-003: rows picked are the ones the copy button takes", async () => {
    const page = await openStats(browser, app, "gene_id_conversion");
    await ready(page, (x) => x.tables.table !== undefined);
    const rows = page.locator('[id="gene_id_conversion-table"] tbody tr');
    await rows.nth(0).click();
    await rows.nth(2).click();
    const selected = page.locator('[id="gene_id_conversion-table"] tbody tr.selected');
    assert.equal(await selected.count(), 2);
    const chosen = await selected.locator("td:first-child").allInnerTexts();
    // Observe the actual write promise. Playwright's clipboard read permission
    // is not available in every engine, and writing does not require reading.
    await page.evaluate(() => {
      const clipboard = navigator.clipboard;
      const write = clipboard.writeText.bind(clipboard);
      clipboard.writeText = async (value) => {
        await write(value);
        window.copiedGeneIds = value;
      };
    });
    await page.getByRole("button", { name: /^Copy/ }).click();
    await page.waitForFunction(() => window.copiedGeneIds !== undefined, null, { timeout: 5000 });
    const copied = await page.evaluate(() => window.copiedGeneIds);
    assert.deepEqual(copied.split("\n").slice(1).map((row) => row.split("\t")[0]), chosen);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Excel", exact: true }).click(),
    ]);
    const files = readZip(await download.path());
    assert.equal(download.suggestedFilename(), "gene_id_conversion_mouse.xlsx");
    assert.equal((files["xl/worksheets/sheet1.xml"].match(/<row /g) ?? []).length, 3);
    for (const id of chosen) assert.ok(files["xl/worksheets/sheet1.xml"].includes(id));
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
