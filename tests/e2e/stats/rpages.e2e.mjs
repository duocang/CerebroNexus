// ST-04, ST-05, ST-06: Marker genes, Enriched pathways and Most expressed genes
// in a real browser, served by R. Against the committed sample, and, where the
// data sets are on this machine, against the references of the old
// implementation (tests/reference/stats/<name>/marker-genes.json).
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/rpages.e2e.mjs
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { startApp, startAppOn, startBrowser } from "../projection/harness.mjs";
import { openStats, ready, reference, sampleFolder, stats } from "./helpers.mjs";

let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const pick = async (page, id, value) => {
  await page.locator(`[id="${id}"]`).selectOption(value);
};
const check = async (page, id, on) => {
  await page.locator(`[id="${id}"]`).setChecked(on);
};
// The table's "Download" button opens the menu with CSV and Excel; the
// entries press the server's download links. id is "<page>-csv" or "<page>-xlsx".
const download = async (page, id) => {
  const [name, kind] = id.split(/-(?=[^-]+$)/);
  await page.locator(`[id="${name}-table"] button`, { hasText: /^Download/ }).click();
  const entry = page.locator("div.dt-button-collection button", { hasText: kind === "csv" ? /^CSV$/ : /^Excel$/ });
  const [file] = await Promise.all([page.waitForEvent("download"), entry.click()]);
  return { name: file.suggestedFilename(), text: readFileSync(await file.path(), "utf8") };
};
const lines = (text) => text.trim().split("\n");

describe("the committed sample", () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(async () => {
    await app?.stop();
  });

  test("MRK-001 to MRK-005: the first table, its subgroup, the switches", async () => {
    const page = await openStats(browser, app, "marker_genes");
    const s = await ready(page, (x) => x.table !== null);
    assert.deepEqual(page.problems, []);
    assert.deepEqual(s.first.choices.map((c) => c.value), ["seurat"]);
    assert.equal(s.first.value, "seurat");
    assert.deepEqual(s.second.choices.map((c) => c.value), ["cluster", "cell_type"]);
    assert.equal(s.second.value, "cluster");
    assert.deepEqual(s.subgroup.choices.map((c) => c.value), ["1", "2", "3", "4", "5", "6"]);
    assert.equal(s.subgroup.value, "1");
    // the first subgroup's rows only
    assert.deepEqual(s.table.columns, ["cluster", "gene", "avg_log2FC"]);
    assert.deepEqual(s.table.rows.map((r) => r[1]), ["G001", "G002"]);
    assert.equal(s.table.total, 2);
    assert.equal(s.format, true);
    assert.equal(s.highlight, true);
    assert.equal(s.showAll, false);
    assert.ok(s.table.filters, "the filter row is there");
    assert.ok(s.table.columnMenu, "the column visibility button is there");
    // the numbers are formatted with 3 decimals (avg_log2FC is a log-fold change)
    assert.equal(s.table.rows[0][2], "2.000");
    await page.close();
  });

  test("MRK-004: all subgroups on request, and the subgroup selector goes away", async () => {
    const page = await openStats(browser, app, "marker_genes");
    await ready(page, (x) => x.table !== null);
    await check(page, "marker_genes-show_all", true);
    const s = await ready(page, (x) => x.table?.total === 12);
    assert.equal(s.subgroup, null);
    await check(page, "marker_genes-show_all", false);
    const t = await ready(page, (x) => x.table?.total === 2);
    assert.equal(t.subgroup.value, "1");
    await pick(page, "marker_genes-subgroup", "4");
    const u = await ready(page, (x) => x.table?.rows[0]?.[1] === "G007");
    assert.equal(u.table.rows.length, 2);
    await page.close();
  });

  test("MRK-005: formatting and highlighting can be switched off", async () => {
    const page = await openStats(browser, app, "marker_genes");
    await ready(page, (x) => x.table !== null);
    const colored = await page.locator(".dataTables_scrollBody table.dataTable tbody tr").first().locator("td").nth(2).evaluate((e) => getComputedStyle(e).backgroundColor);
    const numeric = page.locator(".dataTables_scrollBody tbody tr td:nth-child(3)").first();
    const background = () => numeric.evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(colored, "rgba(0, 0, 0, 0)");
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForFunction(() => document.documentElement.dataset.theme === "dark", null, { timeout: 5000 });
    const dark = await background();
    assert.notEqual(dark, colored);
    assert.notEqual(dark, "rgba(0, 0, 0, 0)");
    await page.emulateMedia({ colorScheme: "light" });
    await page.waitForFunction(() => document.documentElement.dataset.theme !== "dark", null, { timeout: 5000 });
    assert.equal(await background(), colored);
    await check(page, "marker_genes-format", false);
    const s = await ready(page, (x) => x.format === false && x.table?.rows[0]?.[2] === "2");
    assert.equal(s.table.rows[0][2], "2");
    await check(page, "marker_genes-highlight", false);
    await ready(page, (x) => x.highlight === false && x.table !== null);
    // the table is drawn again after the switch: wait until the cell has lost its colour
    await page.waitForFunction((was) => {
      const td = document.querySelector(".dataTables_scrollBody table.dataTable tbody tr td:nth-child(3)");
      return td !== null && getComputedStyle(td).backgroundColor !== was;
    }, colored, { timeout: 30_000 });
    await page.close();
  });

  test("MRK-006: the downloads have the file name and the table's rows", async () => {
    const page = await openStats(browser, app, "marker_genes");
    await ready(page, (x) => x.table !== null);
    await check(page, "marker_genes-show_all", true);
    await ready(page, (x) => x.table?.total === 12);
    const csv = await download(page, "marker_genes-csv");
    assert.equal(csv.name, "marker_genes_by_seurat_cluster.csv");
    assert.equal(lines(csv.text).length, 13);
    assert.equal(lines(csv.text)[0], '"cluster","gene","avg_log2FC"');
    // a filter typed in the table limits the rows that are downloaded
    await page.locator(".dataTables_scrollHead thead tr:nth-child(2) td").nth(1).locator("input").fill("G003");
    await ready(page, (x) => x.table?.total === 1);
    const some = await download(page, "marker_genes-csv");
    assert.equal(lines(some.text).length, 2);
    const xlsx = await download(page, "marker_genes-xlsx");
    assert.equal(xlsx.name, "marker_genes_by_seurat_cluster.xlsx");
    assert.ok(xlsx.text.startsWith("PK"));
    await page.close();
  });

  test("MRK-002: another grouping changes the table and its first column", async () => {
    const page = await openStats(browser, app, "marker_genes");
    await ready(page, (x) => x.table !== null);
    await pick(page, "marker_genes-second", "cell_type");
    const s = await ready(page, (x) => x.second?.value === "cell_type" && x.table?.columns[0] === "cell_type");
    assert.deepEqual(s.subgroup.choices.length > 0, true);
    await page.close();
  });

  test("MRK-009: the Info box has a text", async () => {
    const page = await openStats(browser, app, "marker_genes");
    await ready(page, (x) => x.table !== null);
    // the Info button opens a dialog with the old text
    await page.locator("[id=cnx-stat-marker_genes] button[data-cnx-info]").first().click();
    await page.waitForFunction(() => /Shown here are the marker genes/.test(document.querySelector("dialog.cnx-dialog")?.textContent ?? ""), undefined, { timeout: 15_000 });
    await page.close();
  });

  test("ENR-002, ENR-007: a stored result is a table, a stored status is a sentence", async () => {
    const page = await openStats(browser, app, "enriched_pathways");
    const s = await ready(page, (x) => x.table !== null);
    assert.deepEqual(s.first.choices.map((c) => c.value), ["enrichr"]);
    assert.deepEqual(s.table.columns, ["cluster", "pathway", "p_adj"]);
    assert.deepEqual(s.table.rows.map((r) => r[1]), ["Cell cycle", "Apoptosis"]);
    await pick(page, "enriched_pathways-second", "cell_type");
    const t = await ready(page, (x) => x.table === null && x.message !== "");
    assert.match(t.message, /Enrichr found no enriched pathways for this grouping variable/);
    assert.equal(t.showAll, null);
    assert.equal(t.subgroup, null);
    assert.deepEqual(t.downloads, []);
    await page.close();
  });

  test("MEG-002 to MEG-007: the stored score and the mean expression", async () => {
    const page = await openStats(browser, app, "most_expressed_genes");
    const s = await ready(page, (x) => x.table !== null);
    assert.deepEqual(s.first.choices.map((c) => c.value), ["cluster", "sample", "cell_type", "phase"]);
    assert.deepEqual(s.second.choices.map((c) => c.label), ["Stored expression score (pct)", "Mean expression"]);
    assert.equal(s.second.value, "stored");
    assert.deepEqual(s.table.columns, ["cluster", "gene", "Stored score"]);
    // a stored score is shown as stored
    assert.deepEqual(s.table.rows.map((r) => r[2]), ["5", "4.636"]);
    assert.match(s.note, /Shown as stored|Values are shown without/);
    await pick(page, "most_expressed_genes-second", "mean");
    const m = await ready(page, (x) => x.second?.value === "mean" && x.table?.columns[2] === "Mean expression");
    assert.equal(m.table.total, 120);
    assert.match(m.note, /Average expression level per gene/);
    assert.match(await page.locator("[id=cnx-stat-most_expressed_genes]").innerText(), /Mean Expression = \u03a3\(counts\) \/ \(Total cells in group\)/);
    const first = m.table.rows[0];
    const second = m.table.rows[1];
    // the highest first; the numbers are formatted with 3 significant digits
    assert.ok(Number(first[2]) >= Number(second[2]));
    const csv = await download(page, "most_expressed_genes-csv");
    assert.equal(csv.name, "mean_expression_cluster.csv");
    assert.equal(lines(csv.text).length, 121);
    // a grouping with group statistics only offers the mean
    await pick(page, "most_expressed_genes-first", "sample");
    const n = await ready(page, (x) => x.first?.value === "sample" && x.second?.choices.length === 1 && x.table !== null);
    assert.equal(n.second.value, "mean");
    await page.close();
  });

  test("MRK-010: another data set starts on its first choices", async () => {
    const page = await openStats(browser, app, "marker_genes");
    await ready(page, (x) => x.table !== null);
    await pick(page, "marker_genes-second", "cell_type");
    await ready(page, (x) => x.table?.columns[0] === "cell_type");
    await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Dataset" }) }).locator("button").click();
    await page.locator("[role=option]", { hasText: "Beta" }).first().click();
    const s = await ready(page, (x) => x.second?.value === "cluster" && x.table?.columns[0] === "cluster");
    assert.equal(s.table.columns[0], "cluster");
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

const names = (process.env.CNX_E2E_NAMES ?? "ms,eae").split(",");
const folder = sampleFolder();
for (const name of names) {
  describe(name, { skip: folder === null || !existsSync(path.join(folder, `${name}.cnx`)) }, () => {
    test("every stored marker table has the rows of the old table", async () => {
      const ref = reference(name, "marker-genes").tables;
      const app = await startAppOn(path.join(folder, `${name}.cnx`));
      try {
        const page = await openStats(browser, app, "marker_genes");
        // An empty reference means the page is absent (SHL-206). The
        // fallback probe has no table property at all.
        if (Object.keys(ref).length === 0) {
          const manifest = JSON.parse(readFileSync(path.join(folder, name + ".cnx", "manifest.json"), "utf8"));
          assert.equal(manifest.tables.some((t) => t.kind === "marker_genes"), false);
          assert.equal(manifest.pages.includes("markers"), false);
          assert.equal(await page.evaluate(() => window.__cnxProbe.page()), "data_info");
          assert.equal(await page.locator('[data-page="marker_genes"], [data-page-link="marker_genes"]').count(), 0);
          assert.deepEqual(page.problems, []);
          await page.close();
          return;
        }
        let s = await ready(page, (x) => x.kind === "marker_genes" && x.table != null);
        const methods = s.first.choices.map((c) => c.value);
        let compared = 0;
        await check(page, "marker_genes-show_all", true);
        for (const method of methods) {
          await pick(page, "marker_genes-first", method);
          s = await ready(page, (x) => x.first?.value === method);
          for (const group of s.second.choices.map((c) => c.value)) {
            await pick(page, "marker_genes-second", group);
            // the table is drawn again after a choice: wait for the rows of this one, not the previous
            const want = ref[`${method}::${group}`].nrow;
            const t = await ready(page, (x) => x.first?.value === method && x.second?.value === group && x.table?.columns[0] === group && x.table?.total === want);
            assert.equal(t.table.total, ref[`${method}::${group}`].nrow, `${method} ${group}`);
            assert.deepEqual(t.table.columns.slice(0, 2), [group, "gene"], `${method} ${group}`);
            compared++;
          }
        }
        assert.equal(compared, Object.keys(ref).length);
        assert.deepEqual(page.problems, []);
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
