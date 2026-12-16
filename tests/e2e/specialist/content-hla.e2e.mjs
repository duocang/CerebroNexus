// FP-09: the HLA & TCR Motifs page on the specialist-content data set `hla-dextramer` (real 10x CD8 T cells of four donors, a
// typing of four samples), read through `window.__cnxProbe` and compared with the numbers the OLD page gives for the same
// object (tests/reference/content/pages/hla-dextramer.json, made by tools/reference/capture_hla_page.R from the old `hla_*`
// functions, in the order the old page calls them). Nothing in the reference comes from the new code.
//
//   CNX_CONTENT_DATA=<folder of the exported .cnx data sets> CNX_E2E_TMP=<temp> node --test tests/e2e/specialist/content-hla.e2e.mjs
//
// The data set is the one the exporter writes from the recipe of tools/reference/content_specs.R (`content.hla` declares the
// split by V gene, the selection and the lineage column the old demo declared; `meta.groups` the grouping columns it declared).
// It skips when the folder has no such data set, or when the data set was exported without that declaration.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { choose, openOn, settled, snapshot, startBrowser, startMany, variant } from "./harness.mjs";

const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const DATA = process.env.CNX_CONTENT_DATA ?? "C:/Users/wangx/Projects/data/large-examples/cnx-content";
const SOURCE = path.join(DATA, "hla-dextramer.cnx");
const REFERENCE = path.join(ROOT, "tests", "reference", "content", "pages", "hla-dextramer.json");
const manifest = existsSync(path.join(SOURCE, "manifest.json")) ? JSON.parse(readFileSync(path.join(SOURCE, "manifest.json"), "utf8")) : null;
const declared = manifest?.hla?.receptor_key === "v_gene+cdr3" && Object.keys(manifest.hla.filters ?? {}).length > 1;
const skip = declared ? false : "the data set hla-dextramer is not exported with the declarations of the old demo (CNX_CONTENT_DATA)";
const ref = existsSync(REFERENCE) ? JSON.parse(readFileSync(REFERENCE, "utf8")) : null;

let app;
let browser;
before(async () => {
  if (skip) return;
  app = await startMany((tmp) => [{ id: "h", name: "HLA", dir: variant(tmp, SOURCE, "h", () => undefined) }], "hla_tcr_motifs");
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const open = async () => {
  const page = await openOn(browser, app, "page=hla_tcr_motifs&dataset=h", { width: 1440, height: 900 });
  await page.waitForFunction(() => window.__cnxProbe.panels().length > 0 && window.__cnxProbe.controls().alleles != null, null, { timeout: 90_000 });
  return page;
};
const TAB = (page, name) => page.locator(`[data-tab="${name}"]`).click();
const drawer = (page) => page.locator(".cnx-drawer[aria-label=Settings]");
async function openDrawer(page) {
  if ((await drawer(page).count()) === 0) await page.locator(".cnx-settings-button").click();
  await drawer(page).waitFor();
}
const slider = (page, value) => page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Minimum motif size" }) }).locator("input").fill(String(value));
const view = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    const n = p.stats().network ?? {};
    return { nodes: p.panels()[0]?.nVisible ?? null, edges: p.panels()[0]?.lines?.segments ?? null, motifs: n.motifs ?? null, cells: n.cellsInScope ?? n.cellsInCohort ?? null, line: p.controls().cohortLine, min: p.controls().minSize, unconnected: p.controls().showUnconnected, chain: p.controls().chain, allele: p.controls().allele, scope: p.controls().scope };
  });
/** Puts the drawn view at `min` and `unconnected`, and returns what the page then draws. */
async function setView(page, min, unconnected) {
  await openDrawer(page);
  await slider(page, min);
  const box = page.getByLabel("Show unconnected CDR3s");
  if ((await box.isChecked()) !== unconnected) await box.setChecked(unconnected);
  await page.waitForFunction((w) => window.__cnxProbe.controls().minSize === w.min && window.__cnxProbe.controls().showUnconnected === w.unconnected, { min, unconnected });
  await settled(page, 120);
  return view(page);
}
/** Waits until the page counts `n` cells in the cohort (the cohort is made after a read of the grouping columns). */
const cohortOf = (page, n) =>
  page
    .waitForFunction((want) => {
      const s = window.__cnxProbe.stats().network ?? {};
      return (s.cellsInScope ?? s.cellsInCohort) === want;
    }, n, { timeout: 15_000 })
    .catch(() => undefined);
const chainOf = (page, chain) => choose(page, "Chain", chain).then(() => page.waitForFunction((c) => window.__cnxProbe.controls().chain === c, chain));
const same = (got, want, label) => assert.deepEqual({ nodes: got.nodes, edges: got.edges, motifs: got.motifs }, { nodes: want.nodes, edges: want.edges, motifs: want.motifs }, label);

describe("the numbers of the Motif Network are the old page's", { skip }, () => {
  test("the data set is the one the reference was made from", () => {
    assert.ok(ref !== null, "the reference is in tests/reference/content/pages");
    assert.deepEqual(ref.samples, app.datasets[0].manifest.hla.filters.sample);
    assert.equal(app.datasets[0].manifest.hla.receptor_key, "v_gene+cdr3");
    for (const chain of app.datasets[0].manifest.hla.chains) {
      assert.equal(chain.n_nodes, ref.chains[chain.chain].raw.nodes, `${chain.chain} nodes`);
      assert.equal(chain.n_edges, ref.chains[chain.chain].raw.edges, `${chain.chain} edges`);
    }
  });

  test("the guide closes from the bottom and can reopen on the same tab", async () => {
    const page = await open();
    const info = page.locator(".cnx-page-info");
    const dialog = page.getByRole("dialog", { name: "HLA & TCR Motifs — guide" });
    await info.click();
    await dialog.locator("[data-topic]").last().click();
    const close = dialog.locator(".cnx-guide-close");
    await close.scrollIntoViewIfNeeded();
    if (process.env.CNX_E2E_SHOTS) {
      await page.screenshot({path: path.join(process.env.CNX_E2E_SHOTS, "guide-close.png")});
    }
    await close.click();
    await dialog.waitFor({state: "detached"});
    await info.click();
    await dialog.waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({state: "detached"});
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("every chain, minimum motif size and 'Show unconnected': nodes, edges and motifs", async () => {
    const page = await open();
    for (const chain of ["TRA", "TRB"]) {
      await chainOf(page, chain);
      const r = ref.chains[chain];
      for (const v of r.views) same(await setView(page, v.min, v.unconnected), v, `${chain} min ${v.min} alone ${v.unconnected}`);
      // the size the page opens on is the old one
      await page.reload();
      await page.waitForFunction(() => window.__cnxProbe.panels().length > 0 && window.__cnxProbe.controls().alleles != null, null, { timeout: 90_000 });
      await chainOf(page, chain);
      assert.equal((await view(page)).min, r.default_min, `${chain} default size`);
    }
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("the nodes the page lists in Network data are the old graph's nodes, with their cells", async () => {
    const page = await open();
    for (const chain of ["TRA", "TRB"]) {
      await chainOf(page, chain);
      await TAB(page, "Network data");
      await page.waitForFunction((c) => {
        const s = window.__cnxProbe.stats();
        return s.kind === "hla_network_table" && s.ready === true && s.chain === c && s.grain === "node";
      }, chain);
      const s = await page.evaluate(() => window.__cnxProbe.stats());
      const at = (name) => s.columns.indexOf(name);
      const rows = s.rows.map((r) => `${r[at("V")]}|${r[at("CDR3")]}|${r[at("cells")]}`);
      // the table pages 25 rows; the whole list is the reference's number of nodes
      assert.equal(s.total, ref.chains[chain].default_view.nodes, `${chain} nodes of the table`);
      const keys = ref.chains[chain].default_view.keys;
      assert.ok(rows.every((k) => keys.includes(k)), `${chain}: the first page's rows are nodes of the old graph`);
      await TAB(page, "Motif Network");
    }
    await page.close();
  });

  test("the alleles, in the old order, with the old carrier / non-carrier split", async () => {
    const page = await open();
    const c = ref.alleles;
    const order = c.allele
      .map((a, i) => ({ a, carrier: c.n_carrier[i], non: c.n_noncarrier[i] }))
      .sort((x, y) => Math.min(y.carrier, y.non) - Math.min(x.carrier, x.non) || y.carrier - x.carrier || (x.a < y.a ? -1 : 1));
    const s = await snapshot(page);
    assert.deepEqual(s.controls.alleles, order.map((o) => o.a));
    await choose(page, "Network scope:", "One HLA allele");
    await page.waitForFunction(() => window.__cnxProbe.controls().scope === "allele");
    await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "HLA allele" }) }).locator("button").click();
    const options = await page.locator("[role=option]").allInnerTexts();
    assert.deepEqual(options, order.map((o) => `${o.a}\n${o.carrier} carrier / ${o.non} non-carrier`));
    // the untyped samples are not in the picker (the old page does not show them either): the summary of HLA Associations has them
    await page.keyboard.press("Escape");
    await page.close();
  });

  test("One HLA allele: the cells of the scope, and the nodes, edges and motifs of every allele on both chains", async () => {
    const page = await open();
    await choose(page, "Network scope:", "One HLA allele");
    await page.waitForFunction(() => window.__cnxProbe.controls().scope === "allele");
    for (const chain of ["TRA", "TRB"]) {
      await chainOf(page, chain);
      const r = ref.chains[chain];
      for (const [min, unconnected] of [[2, true], [2, false], [r.default_min, false]]) {
        await setView(page, min, unconnected);
        for (const allele of Object.keys(r.allele_scope)) {
          await choose(page, "HLA allele", allele);
          await page.waitForFunction((a) => window.__cnxProbe.controls().allele === a, allele);
          await settled(page, 100);
          const want = r.allele_scope[allele];
          const got = await view(page);
          const label = `${chain} ${allele} min ${min} alone ${unconnected}`;
          assert.equal(got.cells, want.cells, `${label}: cells`);
          same(got, want.views.find((v) => v.min === min && v.unconnected === unconnected), label);
        }
      }
    }
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("the cohort filters: the cells, nodes and edges the old page counts for a choice of donors and of antigens", async () => {
    const page = await open();
    await openDrawer(page);
    const group = (name) => page.locator("fieldset.cnx-multiselect", { has: page.locator("legend", { hasText: name }) });
    // an empty choice is no filter in the page (the old one then had no cells), so the levels to leave out are unchecked
    const keep = async (name, levels) => {
      const g = group(name);
      await g.getByRole("button", { name: "All" }).click();
      for (const box of await g.locator("input[type=checkbox]").all()) {
        const label = await box.evaluate((el) => el.closest("label")?.innerText.trim() ?? "");
        if (!levels.includes(label) && (await box.isChecked())) await box.uncheck();
      }
    };
    const all = async (name) => group(name).getByRole("button", { name: "All" }).click();
    for (const chain of ["TRA", "TRB"]) {
      await chainOf(page, chain);
      const r = ref.chains[chain];
      for (const c of r.cohorts) {
        await keep("sample", [].concat(c.filter.sample));
        await cohortOf(page, c.cells);
        await settled(page, 150);
        const label = `${chain} donors ${[].concat(c.filter.sample)}`;
        const wide = await setView(page, 2, true);
        assert.equal(wide.cells, c.cells, `${label}: cells`);
        assert.match(wide.line, new RegExp(`; ${c.cdr3} unique CDR3s in the active cohort\\.$`), `${label}: the cohort line`);
        same(wide, c.raw, `${label}: all nodes`);
        for (const v of c.views) same(await setView(page, v.min, v.unconnected), v, `${label}: min ${v.min} alone ${v.unconnected}`);
      }
      await all("sample");
      for (const c of r.antigen_cohorts) {
        await keep("dextramer_antigen", [c.filter.dextramer_antigen]);
        await cohortOf(page, c.cells);
        await settled(page, 150);
        const label = `${chain} antigen ${c.filter.dextramer_antigen}`;
        const wide = await setView(page, 2, true);
        assert.equal(wide.cells, c.cells, `${label}: cells`);
        assert.match(wide.line, new RegExp(`; ${c.cdr3} unique CDR3s in the active cohort\\.$`), `${label}: the cohort line`);
        same(wide, c.raw, `${label}: all nodes`);
      }
      await all("dextramer_antigen");
    }
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

// ---- the R-served tabs ----

const P = "hla_tcr_motifs";
const pick = (page, id, value) => page.locator(`[id="${P}-${id}"]`).selectOption(value);
const rstats = (page) => page.evaluate(() => window.__cnxProbe.stats());
async function ready(page, check, arg = null) {
  await page.waitForFunction(
    ({ src, arg }) => {
      const s = window.__cnxProbe.stats();
      return s.kind === "hla_tcr_motifs" && s.ready === true && new Function("s", "arg", `return (${src})(s, arg)`)(s, arg);
    },
    { src: check.toString(), arg },
    { timeout: 30_000 },
  );
  return rstats(page);
}
const num = (s) => (s === "" ? null : Number(s));

describe("the numbers of HLA Associations and Data & QC are the old page's", { skip }, () => {
  test("the three tables, cell by cell, for every motif and node feature the old page lists and every allele", async () => {
    const page = await open();
    await TAB(page, "HLA Associations");
    await ready(page, (x) => x.controls.feature?.choices?.length > 0 && x.tables.breadth !== undefined);
    for (const chain of ["TRA", "TRB"]) {
      await pick(page, "chain", chain);
      const r = ref.chains[chain];
      // the features of the old page: the motifs largest first, and the CDR3 nodes
      for (const f of r.features) {
        await page.locator(`input[name="${P}-feature_type"][value="${f.type}"]`).check({ force: true });
        const first = f.members[0].cdr3;
        const s = await ready(page, (x, w) => x.controls.chain.value === w.chain && x.controls.feature_type.value === w.type && x.controls.feature?.choices?.some((c) => c === w.id || (w.type === "node" && c.endsWith(w.cdr3))), { chain, type: f.type, id: f.id, cdr3: first });
        const choices = s.controls.feature.choices;
        // A motif's first member can still be present in the previous node menu.
        const id = f.type === "motif" || choices.includes(f.id) ? f.id : choices.find((c) => c.endsWith(first));
        await pick(page, "feature", id);
        for (const allele of Object.keys(f.overlap)) {
          const want = f.overlap[allele];
          await pick(page, "allele", allele);
          const rows = want.units.map((u) => [u.analysis_unit, u.unit_type, u.hla_status, String(u.feature_present), String(u.n_cells), String(u.n_feature_cells), String(u.n_unique_clonotypes), String(u.n_feature_clonotypes), String(u.unique_clonotype_fraction), String(u.cell_fraction)]);
          const summary = want.summary.map((u) => [u.status, String(u.units), String(u.with_feature), u.prevalence]);
          const label = `${chain} ${f.type} ${f.id} ${allele}`;
          // The two outputs can arrive in separate updates. Check both for this selection.
          const got = await ready(
            page,
            (x, w) => x.controls.allele.value === w.a && x.controls.feature.value === w.f &&
              JSON.stringify(x.tables.breadth?.rows) === JSON.stringify(w.rows) &&
              JSON.stringify(x.tables.summary?.rows) === JSON.stringify(w.summary),
            { a: allele, f: id, rows, summary },
          ).catch(() => rstats(page));
          assert.equal(got.controls.allele.value, allele, label);
          assert.equal(got.controls.feature.value, id, label);
          assert.deepEqual(got.tables.breadth.rows, rows, `${label}: per-unit breadth`);
          assert.deepEqual(got.tables.summary.rows, summary, `${label}: overlap summary`);
        }
      }
      // the matrix does not depend on the feature or the allele
      const s = await rstats(page);
      const columns = ["analysis_unit", "unit_type", ...[...ref.alleles.allele].sort()];
      assert.deepEqual(s.tables.matrix.columns, columns, `${chain}: matrix columns`);
      assert.deepEqual(
        s.tables.matrix.rows.map((r) => [r[0], r[1], ...r.slice(2).map(num)]),
        ref.data_qc.matrix.map((row) => columns.map((c, i) => (i < 2 ? row[c] : (row[c] ?? null) === null ? null : Number(row[c])))),
        `${chain}: unit x allele matrix`,
      );
    }
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("Data & QC: the samples, the coverage, the normalized preview and the unit mapping", async () => {
    const page = await open();
    await TAB(page, "Data & QC");
    const s = await ready(page, (x) => x.tables.coverage !== undefined && x.tables.preview !== undefined && x.tables.mapping !== undefined);
    const q = ref.data_qc;
    assert.equal(s.texts.sample_count, `Immune-repertoire samples: ${q.n_ir_samples}`);
    assert.deepEqual(s.tables.coverage.rows, q.coverage.map((c) => [c.sample, String(c.n_alleles), c.loci]));
    assert.equal(s.tables.preview.total, q.normalized_rows);
    assert.deepEqual(s.tables.preview.columns, q.normalized_columns);
    assert.deepEqual(s.tables.mapping.rows, q.unit_map.map((u) => [u.sample, u.analysis_unit, u.unit_type]));
    assert.match(s.texts.source, /^Active HLA source: stored/);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

test("V gene grouping rebuilds the network and restores the opening graph", { skip }, async () => {
  const page = await open();
  try {
    await openDrawer(page);
    const split = page.locator("[data-by-v]");
    assert.equal(await split.isEnabled(), true);
    assert.equal(await split.isChecked(), true);
    const count = () => page.evaluate(() => window.__cnxProbe.stats().network.nPoints);
    const initial = await count();
    await split.uncheck();
    await page.waitForFunction((n) => {
      const current = window.__cnxProbe.stats().network?.nPoints;
      return current > 0 && current < n;
    }, initial);
    await split.check();
    await page.waitForFunction((n) => window.__cnxProbe.stats().network?.nPoints === n, initial);
    assert.deepEqual(page.problems, []);
  } finally {
    await page.close();
  }
});

test("HL-01 to HL-16 network scopes, export entry and result tabs", { skip }, async () => {
  const page = await open();
  const shot = async (name) => {
    if (process.env.CNX_T_SHOTS) await page.screenshot({ path: path.join(process.env.CNX_T_SHOTS, name + ".png") });
  };
  try {
    await settled(page, 500);
    await shot("all");
    const scopes = [["One HLA allele", "allele"]];
    // Only offer the paired view when both classes are present.
    if (process.env.CNX_HLA_PAIR === "1") scopes.push(["Class I x Class II pair", "pair"]);
    else {
      await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Network scope:" }) }).locator("button").click();
      assert.equal(await page.locator("[role=option]", { hasText: "Class I x Class II pair" }).count(), 0);
      await page.keyboard.press("Escape");
    }
    for (const [label, scope] of scopes) {
      await choose(page, "Network scope:", label);
      await page.waitForFunction((s) => window.__cnxProbe.controls().scope === s, scope);
      await settled(page, 400);
      await shot(scope);
    }
    await choose(page, "Network scope:", "All cells");
    await TAB(page, "Network data");
    await page.waitForFunction(() => window.__cnxProbe.stats().ready === true);
    await shot("network");
    await TAB(page, "Motif Network");
    await chainOf(page, "TRA");
    await setView(page, 5, true);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: /Download analysis/ }).click();
    await ready(page, (x) => x.tables.breadth !== undefined);
    await page.locator("#hla_tcr_motifs-pkg_min").waitFor();
    const size = page.locator("#hla_tcr_motifs-pkg_min");
    await page.waitForFunction(() => document.activeElement?.id === "hla_tcr_motifs-pkg_min");
    await page.waitForFunction(() =>
      document.getElementById("hla_tcr_motifs-chain")?.value === "TRA" &&
      document.getElementById("hla_tcr_motifs-pkg_min")?.value === "5" &&
      document.getElementById("hla_tcr_motifs-pkg_isolated")?.checked);
    const box = await size.boundingBox();
    assert.ok(box && box.y >= 0 && box.y + box.height <= page.viewportSize().height);
    await shot("package");
    // Editing the package is local to the export. A fresh click restores
    // the network settings even when the network itself did not change.
    await size.fill("7");
    await size.blur();
    await page.locator("#hla_tcr_motifs-pkg_isolated").uncheck();
    await TAB(page, "Motif Network");
    await page.waitForFunction(() => window.__cnxProbe.controls().minSize === 5);
    assert.equal((await view(page)).unconnected, true);
    await page.getByRole("button", { name: /Download analysis/ }).click();
    await page.waitForFunction(() => document.getElementById("hla_tcr_motifs-pkg_min")?.value === "5" &&
      document.getElementById("hla_tcr_motifs-pkg_isolated")?.checked);
    await TAB(page, "HLA Associations");
    await page.locator("[data-tab='HLA Associations']").scrollIntoViewIfNeeded();
    await shot("associations");
    await TAB(page, "Data & QC");
    await ready(page, (x) => x.tables.coverage !== undefined);
    await shot("qc");
  } finally {
    await page.close();
  }
});
