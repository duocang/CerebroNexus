// ST-10, ST-11: the HLA & TCR motifs page in a real browser, served by R, on the
// committed sample (a TRB network of two motifs, a typing of two samples).
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/hla.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { startApp, startBrowser } from "../projection/harness.mjs";
import { csvRows, openStats, readZip, ready } from "./helpers.mjs";

const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/st2";
const P = "hla_tcr_motifs";

let browser;
let app;
let uploading;
before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  browser = await startBrowser();
  app = await startApp();
  uploading = await startApp({ upload_ui: true });
});
after(async () => {
  await app?.stop();
  await uploading?.stop();
  await browser?.close();
});

const pick = (page, id, value) => page.locator(`[id="${P}-${id}"]`).selectOption(value);
// the tabs are the page's own row (the radio of R's page is hidden and set by it)
const TAB_NAME = { associations: "HLA Associations", data_qc: "Data & QC" };
const tab = (page, id) => page.locator(`[data-tab="${TAB_NAME[id]}"]`).click();
const rows = (s, name) => s.tables[name]?.rows ?? [];

describe("the HLA & TCR motifs page", () => {
  test("HLA-025: Associations follows the network minimum without editing package controls", async () => {
    const page = await openStats(browser, app, P);
    await ready(page, (s) => s.controls.feature?.choices?.length === 2);
    await page.locator('[data-tab="Motif Network"]').click();
    await page.waitForFunction(() => window.__cnxProbe.controls().chain === "TRB");
    await page.locator(".cnx-settings-button").click();
    const slider = page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Minimum motif size" }) }).locator("input");
    await slider.fill("3");
    await page.waitForFunction(() => window.__cnxProbe.controls().minSize === 3);
    await page.keyboard.press("Escape");
    await page.locator('[data-tab="HLA Associations"]').click();
    const narrowed = await ready(page, (s) => s.controls.feature?.choices?.length === 1);
    assert.deepEqual(narrowed.controls.feature.choices, ["M13_3"]);
    assert.equal(String(narrowed.controls.pkg_min.value), "2");
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("HLA-001, HLA-035: the subtitle, the warning for the way the receptors were chosen, the tabs", async () => {
    const page = await openStats(browser, app, P);
    const s = await ready(page, (x) => x.controls.chain?.choices?.length === 2 && x.tables.summary !== undefined);
    assert.deepEqual(page.problems, []);
    const subtitle = await page.locator(".cnx-page-meta").innerText();
    assert.equal(subtitle, "Exploratory HLA context and association — not inferred restriction.");
    // the tabs are the page's own row of four, and R's radio of two is hidden and set by it
    assert.deepEqual(await page.locator("[data-tab]").evaluateAll((els) => els.map((e) => e.dataset.tab)), ["Motif Network", "Network data", "HLA Associations", "Data & QC"]);
    assert.equal(await page.locator("[data-tab][aria-selected=true]").getAttribute("data-tab"), "HLA Associations");
    assert.equal(s.texts.selection_headline, "Fabricated fixture - nothing below is a measurement.");
    assert.match(s.texts.selection_body, /constructed/);
    await page.close();
  });

  test("HLA-002, HLA-012, HLA-025: the chain, the alleles and the features follow the data set", async () => {
    const page = await openStats(browser, app, P);
    const s = await ready(page, (x) => x.controls.feature?.choices?.length === 2 && x.tables.summary !== undefined);
    assert.deepEqual(s.controls.chain.choices, ["TRB", "TRA"]);
    assert.equal(s.controls.chain.value, "TRB");
    assert.deepEqual(s.controls.allele.choices.slice().sort(), ["HLA-A*01:01", "HLA-A*02:01", "HLA-B*07:02"]);
    // the biggest motif first
    assert.deepEqual(s.controls.feature.choices, ["M13_3", "M13_1"]);
    assert.equal(s.controls.feature_type.value, "motif");
    // the CDR3 nodes of the network, searched
    await page.locator(`input[name="${P}-feature_type"][value="node"]`).check({ force: true });
    const nodes = await ready(page, (x) => x.controls.feature?.choices?.length === 5);
    assert.ok(nodes.controls.feature.choices.includes("CASSLGQAYEQYF"));
    await page.locator(`[id="${P}-search"]`).fill("rdrg");
    const found = await ready(page, (x) => x.controls.feature?.choices?.length === 2);
    assert.deepEqual(found.controls.feature.choices, ["CASRDRGNTEAFF", "CASRDRGNTEAFY"]);
    await page.close();
  });

  test("HLA-026, HLA-027, HLA-028: the three tables, and a new feature swaps the rows in place", async () => {
    const page = await openStats(browser, app, P);
    const s = await ready(page, (x) => x.tables.breadth !== undefined && x.tables.summary !== undefined && x.tables.matrix !== undefined && rows(x, "breadth").length === 3);
    assert.deepEqual(s.tables.summary.columns, ["HLA status", "Analysis units", "Units with feature", "Observed feature prevalence"]);
    assert.deepEqual(
      rows(s, "summary").map((r) => r[0]),
      ["carrier", "non-carrier", "untyped"],
    );
    assert.equal(rows(s, "summary").reduce((a, r) => a + Number(r[1]), 0), 3);
    assert.deepEqual(s.tables.breadth.columns.slice(0, 5), ["analysis_unit", "unit_type", "hla_status", "feature_present", "n_cells"]);
    assert.deepEqual(rows(s, "breadth").map((r) => r[0]), ["s1", "s2", "s3"]);
    // M13_3 is three CDR3s of the 6 clonotypes of each sample, 30 of the 60 cells
    assert.equal(rows(s, "breadth")[0][5], "30");
    assert.equal(rows(s, "breadth")[2][4], "0");
    assert.deepEqual(s.tables.matrix.columns, ["analysis_unit", "unit_type", "HLA-A*01:01", "HLA-A*02:01", "HLA-B*07:02"]);
    assert.equal(rows(s, "matrix").length, 3);
    // the widget stays when the feature changes: only its rows are swapped
    await page.evaluate(() => {
      document.querySelector('[id="hla_tcr_motifs-breadth-table"] .dataTables_wrapper').dataset.kept = "yes";
    });
    await pick(page, "feature", "M13_1");
    const t = await ready(page, (x) => rows(x, "breadth")[0]?.[5] === "20");
    assert.equal(t.tables.breadth.rows.length, 3);
    const kept = await page.evaluate(() => document.querySelector('[id="hla_tcr_motifs-breadth-table"] .dataTables_wrapper').dataset.kept);
    assert.equal(kept, "yes");
    await page.screenshot({ path: `${SHOTS}/hla-associations.png` });
    await page.close();
  });

  test("HLA-032, HLA-033, HLA-034: Data & QC", async () => {
    const page = await openStats(browser, app, P);
    await ready(page, (x) => x.controls.chain?.choices?.length === 2);
    await tab(page, "data_qc");
    const s = await ready(page, (x) => x.tables.coverage !== undefined && x.tables.preview !== undefined && x.tables.mapping !== undefined && x.tables.qc !== undefined);
    assert.equal(s.texts.source, "Active HLA source: stored (unknown)");
    assert.equal(s.texts.sample_count, "Immune-repertoire samples: 3");
    assert.deepEqual(s.tables.coverage.columns, ["Sample", "# alleles", "Loci"]);
    assert.deepEqual(rows(s, "coverage"), [
      ["s1", "2", "HLA-A, HLA-B"],
      ["s2", "1", "HLA-A"],
    ]);
    assert.equal(rows(s, "preview").length, 3);
    assert.deepEqual(rows(s, "mapping").map((r) => r[0]), ["s1", "s2", "s3"]);
    assert.equal(rows(s, "mapping")[0][2], "sample");
    assert.match(rows(s, "qc")[0].join(" "), /descriptive context only/);
    assert.equal(s.texts.untyped_note, "IR samples without HLA typing: s3");
    assert.equal(s.texts.qc_message, "");
    // an app that takes no uploads has no upload control
    assert.equal(s.controls.source_type, undefined);
    assert.deepEqual(s.downloads, ["Download normalized CSV"]);
    await page.screenshot({ path: `${SHOTS}/hla-data-qc.png` });
    await page.close();
  });

  test("HLA-019: the analysis package is a zip of the tables of the network, the typing, the overlap and a manifest", async () => {
    const page = await openStats(browser, app, P);
    const s = await ready(page, (x) => x.controls.feature?.choices?.length === 2 && x.tables.summary !== undefined);
    assert.ok(s.downloads.includes("Download analysis (tables + manifest)"));
    assert.equal(String(s.controls.pkg_min.value), "2");
    const get = async () => {
      const [download] = await Promise.all([page.waitForEvent("download"), page.locator(`[id="${P}-package"]`).click()]);
      const file = path.join(process.env.CNX_E2E_TMP ?? ".", "hla-package.zip");
      await download.saveAs(file);
      return { name: download.suggestedFilename(), files: readZip(file) };
    };
    const first = await get();
    assert.match(first.name, /^hla_tcr_motifs_TRB_\d{4}-\d{2}-\d{2}\.zip$/);
    assert.deepEqual(Object.keys(first.files).sort(), ["allele_overlap.csv", "edges.csv", "hla_typing.csv", "manifest.csv", "motifs.csv", "nodes.csv"]);
    // the tiny TRB network: 5 nodes of 2 motifs, 3 edges, the typing of 2 samples
    assert.equal(csvRows(first.files["nodes.csv"]).length - 1, 5);
    assert.equal(csvRows(first.files["edges.csv"]).length - 1, 3);
    assert.equal(csvRows(first.files["motifs.csv"]).length - 1, 2);
    const manifest = Object.fromEntries(csvRows(first.files["manifest.csv"]).slice(1));
    assert.equal(manifest.chain, "TRB");
    assert.equal(manifest.n_nodes, "5");
    assert.equal(manifest.minimum_motif_nodes, "2");
    assert.equal(manifest.hla_input_channel, "stored");
    assert.match(manifest.interpretation_warning, /FABRICATED FIXTURE/);
    assert.match(manifest.allele_overlap, /not written|written for/);
    // a larger smallest size leaves fewer nodes in the file; the controls of the package are not those of the picture
    await page.locator(`[id="${P}-pkg_min"]`).fill("3");
    await page.locator(`[id="${P}-pkg_min"]`).blur();
    await ready(page, (x) => String(x.controls.pkg_min?.value) === "3");
    const second = await get();
    assert.equal(csvRows(second.files["nodes.csv"]).length - 1, 3);
    assert.equal(Object.fromEntries(csvRows(second.files["manifest.csv"]).slice(1)).minimum_motif_nodes, "3");
    // the other chain: its own network (one node, no edge) and the size it brings
    await pick(page, "chain", "TRA");
    await ready(page, (x) => x.controls.chain?.value === "TRA");
    const tra = await get();
    assert.match(tra.name, /^hla_tcr_motifs_TRA_/);
    assert.equal(csvRows(tra.files["edges.csv"]).length - 1, 0);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("HLA-031: an upload is for the session, and clearing it brings back the data set's typing", async () => {
    const file = path.join(process.env.CNX_E2E_TMP ?? ".", "hla-typing.csv");
    writeFileSync(file, "sample,locus,allele\ns1,HLA-A,A*02:01\ns1,HLA-A,A*01:01\ns2,HLA-A,A*03:01\ns2,HLA-A,A*24:02\ns3,HLA-A,A*02:01\ns3,HLA-A,A*02:01\n");
    const page = await openStats(browser, uploading, P);
    await ready(page, (x) => x.controls.chain?.choices?.length === 2);
    await tab(page, "data_qc");
    const before = await ready(page, (x) => x.controls.source_type !== undefined && x.tables.coverage !== undefined);
    assert.deepEqual(before.controls.source_type.choices, ["genotyped", "imputed", "synthetic", "unknown"]);
    assert.equal(before.controls.source_type.value, "unknown");
    assert.deepEqual(before.downloads, ["Download CSV template", "Download normalized CSV"]);
    await pick(page, "source_type", "genotyped");
    await page.locator(`[id="${P}-upload"]`).setInputFiles(file);
    const after = await ready(page, (x) => x.texts.upload_message?.startsWith("Loaded") === true && rows(x, "coverage").length === 3);
    assert.equal(after.texts.upload_message, "Loaded 4 alleles for 3 samples (session only).");
    assert.equal(after.texts.source, "Active HLA source: session override (genotyped)");
    assert.equal(after.texts.untyped_note, "");
    // the associations follow: A*24:02 is a new allele
    await tab(page, "associations");
    const a = await ready(page, (x) => x.controls.allele?.choices?.includes("HLA-A*24:02") === true);
    assert.equal(a.controls.allele.choices.length, 4);
    const network = async (uploaded) => {
      await page.locator('[data-tab="Motif Network"]').click();
      await page.waitForFunction((wanted) => {
        const alleles = window.__cnxProbe.controls()?.alleles;
        return Array.isArray(alleles) && alleles.length > 0 && alleles.includes("HLA-A*24:02") === wanted;
      }, uploaded, { timeout: 20000 });
      await page.locator(".cnx-settings-button").click();
      const evidence = page.locator('[data-evidence="typing"]');
      assert.match(await evidence.innerText(), uploaded ? /session override .*genotyped/ : /stored .*unknown/);
      await page.keyboard.press("Escape");
    };
    await network(true);
    await tab(page, "data_qc");
    await page.locator(`[id="${P}-clear"]`).click();
    const cleared = await ready(page, (x) => x.texts.upload_message === "Session HLA override cleared.");
    assert.equal(cleared.texts.source, "Active HLA source: stored (unknown)");
    await network(false);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});
