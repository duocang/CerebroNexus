// ST-07 to ST-09: the Immune repertoire page in a real browser, served by R,
// on the committed sample (3 samples: two TCR, one BCR).
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/stats/immune.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { startBrowser } from "../projection/harness.mjs";
import { startMany, TINY, variant } from "../specialist/harness.mjs";
import { openStats, ready } from "./helpers.mjs";

const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/st2";
const P = "immune_repertoire";

let browser;
let app;
before(async () => {
  mkdirSync(SHOTS, { recursive: true });
  browser = await startBrowser();
  // the author chose three tabs for the sample; the page shows only those (IMR-002), so the others are asked for here
  app = await startMany(
    (tmp) => [{ id: "a", name: "Alpha", dir: variant(tmp, TINY, "a", (m) => (m.defaults.immune_tabs = ["Clonal UMAP", "Abundance", "Diversity", "Homeostasis", "Isotype", "Paired Scatter", "Clone Sharing", "Compare", "SizeDist"])) }],
    "immune_repertoire",
  );
});
after(async () => {
  await app?.stop();
  await browser?.close();
});

const pick = (page, id, value) => page.locator(`[id="${P}-${id}"]`).selectOption(value);
// the tabs are the page's own row (the radio of R's page is hidden and set by it)
const TAB_NAME = { abundance: "Abundance", diversity: "Diversity", homeostasis: "Homeostasis", isotype: "Isotype", scatter: "Paired Scatter", sharing: "Clone Sharing", compare: "Compare", sizes: "SizeDist" };
const tab = (page, id) => page.locator(`[data-tab="${TAB_NAME[id]}"]`).click();
/** Waits for a figure with traces; `check` tells which one. */
const figure = (page, check = () => true) =>
  ready(page, (s) => {
    const f = s.figures.figure;
    return f !== undefined && f.traces.length > 0 && check(f, s);
  });
const names = (f) => f.traces.map((t) => t.name);

describe("the immune repertoire page", () => {
  test("IMR-029: each available tab explains its illustration without changing the selection", async () => {
    const page = await openStats(browser, app, P);
    const tabs = page.locator(".cnx-immune [role=tab][data-tab]");
    assert.equal(await tabs.count(), 9);
    for (const t of await tabs.all()) {
      await t.click();
      const label = (await t.textContent()).trim();
      const button = page.getByRole("button", { name: "Example", exact: true });
      await button.click();
      const dialog = page.getByRole("dialog", { name: label + " example" });
      await dialog.waitFor();
      assert.match(await dialog.innerText(), /Illustration only/);
      const reading = dialog.locator("h4 + p").first();
      assert.ok((await reading.innerText()).length > 70);
      if (label === "Clone Sharing") assert.match(await dialog.locator("svg").textContent(), /12 \(60%\)/);
      if (label === "SizeDist") assert.match(await reading.innerText(), /branches/);
      assert.ok(await dialog.locator("svg :is(circle,rect,path)").count());
      assert.ok((await dialog.getByRole("img").getAttribute("aria-label")).length > 20);
      await page.screenshot({path: SHOTS + "/guide-" + label.replaceAll(" ", "-") + ".png"});
      await page.keyboard.press("Escape");
      await dialog.waitFor({state: "detached"});
      assert.equal(await t.getAttribute("aria-selected"), "true");
    }
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("IMR-005, IMR-014: the controls follow the data set, and Abundance draws a line per sample", async () => {
    const page = await openStats(browser, app, P);
    const s = await figure(page, (f, x) => x.controls.chain?.choices?.length === 5);
    assert.deepEqual(page.problems, []);
    assert.deepEqual(s.controls.definition.choices, ["gene", "nt", "aa", "strict"]);
    assert.equal(s.controls.definition.value, "gene");
    // the statistics count every receptor together, as the old page did: no Receptor control, all chains offered
    assert.equal(s.controls.receptor, undefined);
    assert.deepEqual(s.controls.chain.choices, ["both", "TRA", "TRB", "IGH", "IGK"]);
    assert.equal(await page.locator("[data-tab][aria-selected=true]").getAttribute("data-tab"), "Abundance");
    assert.deepEqual(names(s.figures.figure), ["s1", "s2", "s3"]);
    // the gene definition puts the 60 cells of a sample into one clone
    assert.equal(s.figures.figure.traces[0].n, 1);
    await page.screenshot({ path: `${SHOTS}/immune-abundance.png` });
    await page.close();
  });

  test("IMR-006: keyboard ordering and reset update the same controls", async () => {
    const page = await openStats(browser, app, P);
    await figure(page, (f) => names(f).join() === "s1,s2,s3");
    await page.locator(".cnx-settings-button").click();
    await page.locator(".cnx-drawer details.cnx-order summary").click();
    const groups = page.locator("ul.cnx-order-list > li");
    assert.deepEqual(await groups.allTextContents(), ["s1", "s2", "s3"]);
    await groups.first().press("Alt+ArrowDown");
    await figure(page, (f) => names(f).join() === "s2,s1,s3");
    await page.locator("#immune_repertoire-order_reset").click();
    await figure(page, (f) => names(f).join() === "s1,s2,s3");
    assert.deepEqual(await groups.allTextContents(), ["s1", "s2", "s3"]);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("IMR-005: the clone definition and the chain change the figure", async () => {
    const page = await openStats(browser, app, P);
    await figure(page, (f, x) => x.controls.chain?.choices?.length === 5);
    await pick(page, "definition", "aa");
    const s = await figure(page, (f) => f.traces[0].n === 1 && names(f).length === 3);
    // 6 clones of 10 cells: one point on the histogram
    assert.equal(s.figures.figure.traces[0].n, 1);
    await pick(page, "chain", "TRB");
    await figure(page);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("IMR-005: grouping by a column counts per level; the scale switch makes densities", async () => {
    const page = await openStats(browser, app, P);
    await figure(page, (f, x) => x.controls.group?.choices?.length > 2);
    await pick(page, "group", "cell_type");
    const s = await figure(page, (f) => names(f).length === 4);
    assert.deepEqual(names(s.figures.figure).sort(), ["B cell", "Myeloid", "NK", "T cell"]);
    await page.locator(`[id="${P}-scale"]`).setChecked(true);
    const t = await figure(page, (f) => f.traces[0].n === 512);
    assert.equal(t.controls.scale.value, true);
    await page.close();
  });

  test("IMR-015, IMR-016: Homeostasis stacks five classes; Isotype is the BCR sample's", async () => {
    const page = await openStats(browser, app, P);
    await figure(page, (f, x) => x.controls.chain?.choices?.length === 5);
    await tab(page, "homeostasis");
    const h = await figure(page, (f) => f.traces.length === 5 && f.traces[0].type === "bar");
    assert.equal(h.controls.thresholds.value, "1e-04, 0.001, 0.01, 0.1, 1");
    await page.screenshot({ path: `${SHOTS}/immune-homeostasis.png` });
    await tab(page, "isotype");
    // every isotype the old page lists has a series, drawn or not (the sample's one BCR clone is IGHG1)
    const i = await figure(page, (f) => f.traces.length === 9 && f.traces.some((t) => t.name === "IGHG1"));
    await page.screenshot({ path: `${SHOTS}/immune-isotype.png` });
    assert.equal(i.figures.figure.traces.find((t) => t.name === "IGHG1").n, 1);
    await page.close();
  });

  test("IMR-017: Diversity draws the same points twice", async () => {
    const page = await openStats(browser, app, P);
    await figure(page, (f, x) => x.controls.chain?.choices?.length === 5);
    await pick(page, "definition", "aa");
    await tab(page, "diversity");
    const a = await figure(page, (f) => f.traces.length === 4);
    assert.equal(a.controls.metric.value, "shannon");
    // a box of the three groups and the points of three samples: 20 runs each
    assert.deepEqual(a.figures.figure.traces.map((t) => t.n), [3, 20, 20, 20]);
    await pick(page, "metric", "inv.simpson");
    await figure(page, (f) => f.traces.length === 4);
    await pick(page, "metric", "shannon");
    const b = await figure(page, (f) => f.traces.length === 4);
    assert.deepEqual(b.figures.figure.traces.map((t) => t.n), [3, 20, 20, 20]);
    await page.screenshot({ path: `${SHOTS}/immune-diversity.png` });
    await page.close();
  });

  test("IMR-018: Paired Scatter says two groups must differ, then draws the clones", async () => {
    const page = await openStats(browser, app, P);
    await figure(page, (f, x) => x.controls.chain?.choices?.length === 5);
    await pick(page, "definition", "aa");
    await tab(page, "scatter");
    await ready(page, (s) => s.controls.scatter_y?.choices?.length === 3);
    await pick(page, "scatter_y", "s1");
    const msg = await ready(page, (s) => s.figures.figure?.message !== undefined && s.figures.figure.message !== "");
    assert.equal(msg.figures.figure.message, "Select two different groups.");
    await pick(page, "scatter_y", "s2");
    const s = await figure(page, (f) => f.traces.length === 1 && f.traces[0].name === "dual.expanded");
    await page.screenshot({ path: `${SHOTS}/immune-scatter.png` });
    assert.equal(s.figures.figure.traces[0].n, 1);
    await page.close();
  });

  test("IMR-020, IMR-021, IMR-022: Sharing, Compare and SizeDist", async () => {
    const page = await openStats(browser, app, P);
    await figure(page, (f, x) => x.controls.chain?.choices?.length === 5);
    await pick(page, "definition", "aa");
    await pick(page, "chain", "TRB");
    await tab(page, "sharing");
    const sh = await figure(page, (f) => f.traces[0].type === "bar" && f.traces[0].n === 2);
    await page.screenshot({ path: `${SHOTS}/immune-sharing.png` });
    assert.match(sh.texts.note, /No group selected/);
    await tab(page, "compare");
    const c = await figure(page, (f) => f.traces.length > 3);
    await page.locator(".cnx-field-chips").first().waitFor();
    assert.deepEqual(c.controls.compare_units.value, ["s1", "s2"]);
    assert.equal(await page.locator("label:visible", { hasText: "Groups to compare" }).count(), 1);
    const compare = page.locator("#immune_repertoire-compare_units");
    await page.locator(".cnx-chips-popup").waitFor({ state: "hidden" });
    await page.locator(".cnx-field-chips").first().locator("..").getByRole("combobox").click();
    const third = page.locator(".cnx-chips-list label", { hasText: "s3" }).locator("input");
    await third.check();
    await page.waitForFunction(() => document.getElementById("immune_repertoire-compare_units").selectedOptions.length === 3);
    assert.deepEqual(await compare.evaluate((el) => Array.from(el.selectedOptions, (o) => o.value)), ["s1", "s2", "s3"]);
    await page.screenshot({ path: `${SHOTS}/immune-compare.png` });
    await page.keyboard.press("Escape");
    // the sample's strict clones are one string, with no second part to take the chain from
    await pick(page, "chain", "both");
    await tab(page, "sizes");
    const z = await figure(page, (f) => f.traces.length === 2);
    assert.equal(z.controls.method.value, "ward.D2");
    await page.screenshot({ path: `${SHOTS}/immune-sizes.png` });
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("plotly's script comes with the first figure, not with the page", async () => {
    const other = await openStats(browser, app, "data_info");
    assert.equal(await other.evaluate(() => typeof window.Plotly), "undefined");
    await other.close();
  });
});
