// ST-01: the Data info page in a real browser (DIN-001 to DIN-008). Against the committed sample, and, where the data
// sets are on this machine (CNX_E2E_CNX, default Projects/data/large-examples/cnx), against the references of the old
// implementation (tests/reference/stats/<name>/data-info.json).
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/datainfo.e2e.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { startApp, startAppOn, startBrowser } from "../projection/harness.mjs";
import { openStats, ready, reference, requests, sampleFolder, stats } from "./helpers.mjs";

let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

describe("the committed sample", () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(async () => {
    await app?.stop();
  });

  test("DIN-001 to DIN-004, DIN-007: header, cards, compositions, source", async () => {
    const page = await openStats(browser, app, "data_info");
    const s = await stats(page);
    assert.deepEqual(page.problems, []);
    assert.equal(s.name, "tiny");
    assert.equal(s.description, "Fixed sample of the protocol tests");
    assert.equal(s.source, "synthetic");
    assert.deepEqual(s.cards, [{ label: "Cells", value: 300 }, { label: "Genes", value: 120 }, { label: "Samples", value: 3 }, { label: "Spatial views", value: 2 }]);
    // the cells per sample are the manifest's counts, biggest first, and add up to the cells
    const col = app.a.manifest.meta.find((c) => c.name === "sample");
    const want = col.levels.map((l, i) => [l, col.counts[i]]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
    assert.deepEqual(s.samples.items.map((i) => [i.label, i.count]), want);
    assert.equal(s.samples.items.reduce((a, i) => a + i.count, 0) + s.samples.missing, 300);
    // the candidates are the groups except the sample column; the first is shown
    assert.deepEqual(s.candidates, ["cluster", "cell_type", "phase"]);
    assert.equal(s.annotation.column, "cluster");
    // what is on the screen is what the probe says: the first bar's label and its count
    const first = page.locator(".cnx-share-row").first();
    assert.equal(await first.locator(".cnx-share-label").innerText(), want[0][0]);
    assert.match(await first.locator(".cnx-share-value").innerText(), new RegExp(`^${want[0][1]}\\s`));
    if (process.env.CNX_E2E_SHOTS) {
      mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "data-info.png"), fullPage: true });
    }
    await page.close();
  });

  test("the author welcome appears above the overview without replacing it", async () => {
    const custom = await startApp({ welcome: "<p>Welcome to <strong>Alpha</strong></p>" });
    try {
      const page = await openStats(browser, custom, "data_info");
      assert.equal(await page.locator(".cnx-welcome strong").innerText(), "Alpha");
      assert.equal((await stats(page)).name, "tiny");
      if (process.env.CNX_E2E_SHOTS) {
        mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
        await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "data-info-welcome.png"), fullPage: true });
      }
      await page.close();
    } finally {
      await custom.stop();
    }
  });

  test("DIN-004: choosing another group changes the bars", async () => {
    const page = await openStats(browser, app, "data_info");
    await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Group by" }) }).locator("button").click();
    await page.locator("[role=option]", { hasText: "cell_type" }).first().click();
    const s = await ready(page, (x) => x.annotation?.column === "cell_type");
    const col = app.a.manifest.meta.find((c) => c.name === "cell_type");
    assert.deepEqual(s.annotation.items.map((i) => i.label).sort(), col.levels.filter((_, i) => col.counts[i] > 0).sort());
    await page.close();
  });

  test("DIN-006: the links are the visible data pages and take the user there", async () => {
    const page = await openStats(browser, app, "data_info");
    const s = await stats(page);
    const links = s.explore.map((l) => l.page);
    // every data page the sample has, in the order of the sidebar
    const expected = ["projection", "linked_views", "groups", "marker_genes", "most_expressed_genes", "enriched_pathways", "extra_material", "immune_repertoire", "trajectory", "spatial", "trekker", "hla_tcr_motifs", "gene_expression"];
    const sidebar = await page.locator("#cnx-sidebar [data-page]").evaluateAll((buttons) => buttons.map((b) => b.dataset.page));
    assert.deepEqual(links, expected);
    assert.deepEqual(links, sidebar.filter((id) => expected.includes(id)));
    await page.locator("[data-page-link=groups]").click();
    await page.waitForFunction(() => window.__cnxProbe.page() === "groups");
    assert.equal(new URL(page.url()).searchParams.get("page"), "groups");
    await page.close();
  });

  test("DIN-008: opening the page asks for no expression and no cell names", async () => {
    const page = await openStats(browser, app, "data_info");
    const r = await requests(page);
    assert.deepEqual(r.filter((x) => /\/expr\/|\/cells\//.test(x.url)), []);
    await page.close();
  });

  test("the colours of the bars follow Colour management (SHL-601)", async () => {
    const page = await openStats(browser, app, "data_info");
    const before = await page.locator(".cnx-share-fill").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    await page.locator("[data-page=color_management]").click();
    const sample = page.locator(".cnx-colour-column", { hasText: "sample" }).first();
    await sample.locator(".cnx-color-button").first().waitFor();
    if (process.env.CNX_E2E_SHOTS) {
      mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "colour-management.png") });
    }
    // the box is open already; a colour is changed in the pop-up of its button
    await page.locator(".cnx-colour-column", { hasText: "sample" }).first().locator(".cnx-color-button").first().click();
    const input = page.locator(".cnx-colour-column", { hasText: "sample" }).first().locator(".cnx-color-pop input[type=text]").first();
    if (process.env.CNX_E2E_SHOTS) {
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "picker.png") });
    }
    await input.fill("#112233");
    await input.press("Enter");
    await page.locator("[data-page=data_info]").click();
    await ready(page);
    const after = await page.locator(".cnx-share-fill").first().evaluate((e) => getComputedStyle(e).backgroundColor);
    assert.notEqual(after, before);
    await page.close();
  });
});

const names = (process.env.CNX_E2E_NAMES ?? "tcell,ms,eae,allen,cosmx,xenium-prime,visium-breast,visium-dlpfc,visium-mouse_brain,visium-prostate,1m").split(",");
const folder = sampleFolder();
for (const name of names) {
  describe(name, { skip: folder === null || !existsSync(path.join(folder, `${name}.cnx`)) }, () => {
    test("cards and compositions agree with the reference of the old implementation", async () => {
      const ref = reference(name, "data-info");
      const app = await startAppOn(path.join(folder, `${name}.cnx`));
      try {
        const page = await openStats(browser, app, "data_info");
        const s = await stats(page);
        assert.deepEqual(page.problems, []);
        assert.equal(s.cards.find((c) => c.label === "Cells").value, ref.n_cells);
        assert.equal(s.cards.find((c) => c.label === "Genes").value, ref.n_genes);
        // a sample column, when there is one, has the levels the data set's own manifest counts
        const m = app.a.manifest;
        if (s.samples !== null) {
          const col = m.meta.find((c) => c.name === s.samples.column);
          assert.equal(s.samples.items.reduce((a, i) => a + i.count, 0) + s.samples.missing, ref.n_cells);
          assert.ok(col.counts.filter((n) => n > 0).length >= s.samples.items.length);
        }
        if (s.annotation !== null) assert.equal(s.annotation.items.reduce((a, i) => a + i.count, 0) + s.annotation.missing, ref.n_cells);
        // the card says how many sections the manifest has; the old object of xenium-prime listed 3 spatial views for
        // what the new export keeps as 1 section (docs/rebuild/issues-st.md), so the reference is only reported
        const views = s.cards.find((c) => c.label === "Spatial views")?.value ?? 0;
        assert.equal(views, m.spatial?.sections.length ?? 0);
        if (views !== (ref.spatial?.length ?? 0)) console.log(`  ${name}: ${views} spatial views against ${ref.spatial?.length ?? 0} in the old object`);
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
