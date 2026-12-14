// The Gene expression page as the old Viewer lays it out (VP-05, GE-01 to GE-15) and the chart of the selected
// cells by a variable (EXP-025). Not run yet: the machine was reserved when this was written.
//
//   CNX_E2E_TMP=<temp> node --test ../tests/e2e/expression/page.e2e.mjs
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { drag, openSettings, settled, startApp, startBrowser, useTool } from "../projection/harness.mjs";
import { addGenes, charts, displayMode, openExpression, state } from "./helpers.mjs";

let app;
let browser;
before(async () => {
  app = await startApp();
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const optionsOf = async (page, label) => {
  await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: label }) }).locator("button").click();
  const texts = await page.locator("[role=listbox]:not(.cnx-gene-list) [role=option]").allInnerTexts();
  await page.keyboard.press("Escape");
  return texts.map((t) => t.trim());
};

describe("GE-01 to GE-05, GE-07, GE-08: the top of the page", () => {
  test("the heading, the line under it, the Info dialog and the words of the controls", async () => {
    const page = await openExpression(browser, app);
    assert.equal(await page.locator(".cnx-expression .cnx-page-heading h1").innerText(), "Gene expression");
    assert.match(await page.locator(".cnx-expression .cnx-page-heading .cnx-page-meta").innerText(), /^Explore gene expression across cells in projection or trajectory space\./);
    await page.locator(".cnx-page-info").click();
    assert.match(await page.locator("dialog.cnx-dialog").innerText(), /Dimensional reduction/);
    assert.match(await page.locator("dialog.cnx-dialog").innerText(), /RGB layout/);
    await page.keyboard.press("Escape");
    // no (nD) after the projections
    assert.ok((await optionsOf(page, "Projection")).every((t) => !/\(\d+D\)/.test(t)));
    assert.deepEqual(await optionsOf(page, "Display mode"), ["Mean expression", "Separate panels", "RGB co-expression"]);
    await displayMode(page, "RGB co-expression");
    assert.deepEqual(await optionsOf(page, "RGB layout"), ["Composite RGB", "Separate channels"]);
    assert.match(await page.locator(".cnx-rgb").innerText(), /Co-expression \(R \/ G \/ B\)/);
    assert.match(await page.locator(".cnx-rgb").innerText(), /Each channel uses its own maximum, so brightness is not comparable across genes\./);
    assert.equal(await page.locator("input[aria-label='Red channel gene']").getAttribute("placeholder"), "gene");
    await displayMode(page, "Separate panels");
    await addGenes(page, "G001,G002");
    assert.deepEqual(await optionsOf(page, "Panel colours"), ["Shared scale", "Distinct colours"]);
    // a name the data set does not have, and the fall back to the mean (more than nine genes)
    await addGenes(page, "nosuchgene");
    assert.match(await page.locator(".cnx-gene-validation").first().innerText(), /Not found in this data set:\s*nosuchgene/);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("GE-10: the Settings drawer", () => {
  test("Appearance, Data and Group filters, and the sliders change what is drawn", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001");
    await openSettings(page);
    const drawer = page.locator(".cnx-drawer[aria-label=Settings]");
    const titles = await drawer.locator("h4").allTextContents();
    assert.deepEqual(titles.map((t) => t.trim()), ["Appearance", "Data", "Group filters"]);
    for (const label of ["Point size", "Point opacity", "Show % of cells"]) assert.equal(await drawer.locator(".cnx-slider", { hasText: label }).count(), 1, label);
    for (const label of ["Draw border around cells", "Keep plots square", "Highest expression on top"]) assert.equal(await drawer.locator(".cnx-switch", { hasText: label }).count(), 1, label);
    await drawer.locator(".cnx-slider", { hasText: "Show % of cells" }).locator("input").fill("50");
    await settled(page, 600);
    const s = await state(page);
    assert.ok(s.panels[0].nVisible < s.panels[0].nPoints, "half of the cells are drawn");
    assert.equal(s.controls.pct, 50);
    await drawer.locator(".cnx-switch", { hasText: "Keep plots square" }).locator("input").click();
    await settled(page, 600);
    assert.equal((await state(page)).controls.square, true);
    await page.close();
  });
});

describe("GE-13, GE-14, EXP-025: the boxes under the picture", () => {
  test("in the order of the old page, with the plot of the selected cells by a variable", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002");
    await useTool(page, "Box");
    await drag(page, [0.15, 0.15], [0.85, 0.85]);
    await settled(page, 800);
    await page.locator(".cnx-selection-bar button", { hasText: "Table" }).click();
    await page.locator(".cnx-summary").scrollIntoViewIfNeeded();
    await page.waitForFunction(() => window.__cnxProbe.charts().some((c) => c.id === "by_variable"), undefined, { timeout: 30_000 });
    const titles = (await page.locator(".cnx-expression .cnx-box h3").allTextContents()).map((t) => t.trim());
    assert.deepEqual(titles, ["Details of selected cells", "Plot of selected cells", "Expression levels in selected cells", "Expression levels by group", "Expression levels by gene"]);
    // the variable: a category gives the number of selected cells in each level
    const sel = (await state(page)).controls;
    const chart = (await charts(page)).find((c) => c.id === "by_variable");
    assert.equal(chart.kind, "bar");
    const total = chart.panels[0].stats.count.reduce((a, b) => a + b, 0);
    const selected = await page.evaluate(() => window.__cnxProbe.selection().visibleN);
    assert.equal(total, selected);
    assert.ok(sel.variableColumn);
    assert.ok(await page.locator(".cnx-select .cnx-label", { hasText: "Variable to compare:" }).count());
    assert.ok(await page.locator(".cnx-select .cnx-label", { hasText: "Select a group to show expression by:" }).count());
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});
