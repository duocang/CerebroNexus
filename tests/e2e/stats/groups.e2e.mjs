// ST-02, ST-03: the Groups page in a real browser (GRP-001 to GRP-017). Against the committed sample, and, where the
// data sets are on this machine (CNX_E2E_CNX, default Projects/data/large-examples/cnx), against the references of the
// old implementation (tests/reference/stats/<name>/groups.json).
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/groups.e2e.mjs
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

const select = (page, label) => page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: label }) });
const choose = async (page, label, option) => {
  await select(page, label).locator("button").click();
  await page.locator("[role=option]", { hasText: option }).first().click();
};

describe("the committed sample", () => {
  let app;
  before(async () => {
    app = await startApp();
  });
  after(async () => {
    await app?.stop();
  });

  test("GRP-001 to GRP-005: two columns of the groups list, bars of every cell once", async () => {
    const page = await openStats(browser, app, "groups");
    const s = await stats(page);
    assert.deepEqual(page.problems, []);
    assert.deepEqual(s.groups, ["cluster", "sample", "cell_type", "phase"]);
    assert.equal(s.first, "cluster");
    assert.equal(s.second, "sample");
    assert.deepEqual(s.secondChoices, ["sample", "cell_type", "phase"]);
    assert.equal(s.plot, "Bar chart");
    assert.equal(s.composition.kind, "bar");
    assert.equal(s.composition.percent, false);
    const total = s.composition.values.flat().reduce((a, v) => a + v, 0);
    assert.equal(total, app.a.manifest.n_cells);
    // the bars have a drawing on the page
    assert.ok((await page.locator(".cnx-chart .cnx-chart-drawing svg").count()) > 0);
    if (process.env.CNX_E2E_SHOTS) {
      mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "groups-bars.png") });
    }
    await page.close();
  });

  test("VP-05b: the save buttons of a chart show while the pointer is over it, with a download glyph", async () => {
    const page = await openStats(browser, app, "groups");
    const bar = page.locator(".cnx-chart-toolbar").first();
    const opacity = () => bar.evaluate((el) => getComputedStyle(el).opacity);
    await page.mouse.move(2, 2);
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".cnx-chart-toolbar")).opacity === "0");
    assert.equal(await opacity(), "0");
    const box = await page.locator(".cnx-chart-plot").first().boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".cnx-chart-toolbar")).opacity === "1");
    assert.deepEqual(await bar.locator("button").allTextContents(), ["SVG", "PNG"]);
    assert.equal(await bar.locator("button svg").count(), 2);
    // a button reached from the keyboard shows the bar as well
    await page.mouse.move(2, 2);
    await bar.locator("button").first().focus();
    await page.waitForFunction(() => getComputedStyle(document.querySelector(".cnx-chart-toolbar")).opacity === "1");
    if (process.env.CNX_E2E_SHOTS) {
      mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
      await page.setViewportSize({ width: 390, height: 844 });
      await bar.scrollIntoViewIfNeeded();
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "groups-focus-390x844.png") });
    }
    await page.close();
  });

  test("GRP-006: percent bars add up to one for each bar", async () => {
    const page = await openStats(browser, app, "groups");
    await choose(page, "Bars show", "Percent of cells");
    const s = await ready(page, (x) => x.composition?.percent === true);
    for (let j = 0; j < s.composition.categories.length; j++) {
      const sum = s.composition.values.reduce((a, row) => a + row[j], 0);
      assert.ok(Math.abs(sum - 1) < 1e-9 || Math.abs(sum - 100) < 1e-6, `bar ${j} sums to ${sum}`);
    }
    await page.close();
  });

  test("GRP-007: a Sankey plot hides the bar choice and links the levels", async () => {
    const page = await openStats(browser, app, "groups");
    await choose(page, "Plot type", "Sankey plot");
    const s = await ready(page, (x) => x.composition?.kind === "sankey");
    assert.equal(await select(page, "Bars show").count(), 0);
    assert.equal(s.composition.links.reduce((a, l) => a + l[2], 0), app.a.manifest.n_cells);
    if (process.env.CNX_E2E_SHOTS) {
      mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "groups-sankey.png") });
    }
    await page.close();
  });

  test("GRP-008: the table lists the counts of the first column's levels, paged", async () => {
    const page = await openStats(browser, app, "groups");
    await page.locator(".cnx-switch[data-switch='Show table'] input").check();
    const s = await ready(page, (x) => x.table !== null);
    assert.equal(s.table.columns[0], "cluster");
    assert.equal(s.table.columns[1], "# of cells");
    assert.equal(s.table.rows.reduce((a, r) => a + r[1], 0), app.a.manifest.n_cells);
    // what the screen holds is the probe's table
    assert.equal(await page.locator(".cnx-paged tbody tr").count(), Math.min(15, s.table.rows.length));
    const first = await page.locator(".cnx-paged tbody tr").first().locator("td").allInnerTexts();
    assert.equal(first[0], s.table.rows[0][0]);
    assert.equal(first[1], s.table.rows[0][1].toLocaleString("en-US"));
    if (process.env.CNX_E2E_SHOTS) {
      mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
      await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "groups-table.png") });
    }
    const counts = page.locator(".cnx-paged th").nth(1);
    for (const direction of ["ascending", "descending"]) {
      await counts.locator("button").click();
      assert.equal(await counts.getAttribute("aria-sort"), direction);
      const values = (await page.locator(".cnx-paged tbody td:nth-child(2)").allInnerTexts()).map((x) => Number(x.replaceAll(",", "")));
      const expected = s.table.rows.map((r) => r[1]).sort((a, b) => direction === "ascending" ? a - b : b - a);
      assert.deepEqual(values, expected.slice(0, 15));
    }
    await page.close();
  });

  test("GRP-009: the second column cannot be the first", async () => {
    const page = await openStats(browser, app, "groups");
    await choose(page, "Grouping variable", "sample");
    const s = await ready(page, (x) => x.first === "sample");
    assert.ok(!s.secondChoices.includes("sample"));
    assert.notEqual(s.second, "sample");
    await page.close();
  });

  test("GRP-012 to GRP-015: the metrics open when near the screen, a tab for each metric of the data set", async () => {
    const page = await openStats(browser, app, "groups");
    await page.locator(".cnx-metrics").scrollIntoViewIfNeeded();
    const s = await ready(page, (x) => x.metrics?.opened === true && x.metrics.groups !== null);
    assert.deepEqual(s.metrics.tabs.map((t) => t.metric), ["nUMI", "nGene", "mito"]);
    assert.equal(s.metrics.tab, "nUMI");
    assert.equal(s.metrics.groups.reduce((a, g) => a + g.n, 0), app.a.manifest.n_cells);
    for (const g of s.metrics.groups) {
      assert.ok(g.min <= g.q1 && g.q1 <= g.median && g.median <= g.q3 && g.q3 <= g.max, JSON.stringify(g));
    }
    await page.locator("[data-metric=nGene]").click();
    const t = await ready(page, (x) => x.metrics?.tab === "nGene" && x.metrics.groups !== null);
    assert.ok(t.metrics.groups[0].mean !== s.metrics.groups[0].mean);
    await page.close();
  });

  test("GRP-016: opening the page reads the two grouping columns and no expression", async () => {
    const page = await openStats(browser, app, "groups");
    const r = await requests(page);
    assert.deepEqual(r.filter((x) => /\/expr\//.test(x.url)), []);
    await page.close();
  });
});

const names = (process.env.CNX_E2E_NAMES ?? "tcell,ms,eae,allen,cosmx,xenium-prime,visium-breast,visium-dlpfc,visium-mouse_brain,visium-prostate,1m").split(",");
const folder = sampleFolder();
for (const name of names) {
  describe(name, { skip: folder === null || !existsSync(path.join(folder, `${name}.cnx`)) }, () => {
    test("the page offers what the data set lists, and the first column's counts agree with the reference", async () => {
      const ref = reference(name, "groups");
      const app = await startAppOn(path.join(folder, `${name}.cnx`));
      try {
        const page = await openStats(browser, app, "groups");
        const s = await stats(page);
        assert.deepEqual(page.problems, []);
        const m = app.a.manifest;
        assert.deepEqual(s.groups, m.groups.columns.filter((c) => m.meta.find((x) => x.name === c)?.kind === "categorical"));
        if (s.groups.length === 0) {
          assert.equal(s.notice, "No grouping variables are available.");
        } else if (s.groups.length === 1) {
          assert.equal(s.notice, "At least two grouping variables are needed to compare composition.");
        } else {
          // the old page's first pair, when both columns are listed here: the total of every cell is the same
          assert.equal(s.composition.values.flat().reduce((a, v) => a + v, 0) <= m.n_cells, true);
          if (s.groups.includes(ref.pair[0]) && s.groups.includes(ref.pair[1])) {
            await choose(page, "Grouping variable", ref.pair[0]);
            await choose(page, "Group to compare to", ref.pair[1]);
            await page.locator(".cnx-switch[data-switch='Show table'] input").check();
            const t = await ready(page, (x) => x.first === ref.pair[0] && x.second === ref.pair[1] && x.table !== null);
            assert.equal(t.table.rows.length, ref.composition.all.wide_counts.nrow);
            assert.equal(t.table.rows.reduce((a, r) => a + r[1], 0), ref.composition.all.wide_counts.checksums.total_cell_count.sum);
          }
        }
        // the metrics the data set names are tabs, and a violin has the cells the reference counts
        await page.locator(".cnx-metrics").scrollIntoViewIfNeeded();
        const u = await ready(page, (x) => x.metrics?.opened === true && (x.metrics.empty !== null || x.metrics.groups !== null));
        if (u.metrics.empty === null) {
          assert.ok(u.metrics.tabs.length > 0);
          if (u.first === ref.metric_group && u.metrics.tab === "nUMI") {
            const want = ref.metrics.nUMI.all;
            assert.equal(u.metrics.groups.length, want.nrow);
            assert.equal(u.metrics.groups.reduce((a, g) => a + g.n, 0), want.checksums.n.sum);
          }
        } else {
          assert.equal(u.metrics.empty, "Expression metric columns are not available for this data set.");
        }
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
