// Behaviour contracts of the Gene expression page as a page of cells (docs/rebuild/contracts.md): the card, the
// selection, the filters, the table, the three charts under the picture and the card of a gene of the list.
// EXP-C-11 to EXP-C-17, CT-06, CT-08, CT-10 and CT-16 on the Gene expression page, on the tiny sample. The numbers of
// the charts against the references of the 11 data sets are in reference.e2e.mjs.
//
// The values of the charts are checked against what the page shows in its table (the cells' own values, read by the
// test through the probe) and against the sample's own files (groups, coordinates), not against the code that makes them.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { after, before, describe, test } from "node:test";
import { canvasBox, choose, drag, openSettings, reference, settled, startApp, startBrowser, useTool } from "../projection/harness.mjs";
import { addGenes, chartOf, chunkRequests, clearGenes, check, deriveRequests, openExpression, pixelOf, quantile7, rowsInBox, showCharts, showGeneList, state, tableRows, viridis } from "./helpers.mjs";

const SHOTS = process.env.CNX_E2E_SHOTS;
let app;
let browser;
let A;
before(async () => {
  app = await startApp();
  browser = await startBrowser();
  A = reference(app.a);
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const clean = (page) => assert.deepEqual(page.problems, []);
const shot = async (page, name) => {
  if (SHOTS === undefined) return;
  // the whole page: the window is made tall for the picture and put back
  const size = page.viewportSize();
  await page.setViewportSize({ width: size.width, height: 2200 });
  await settled(page, 400);
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
  await page.setViewportSize(size);
  await settled(page, 300);
};
const names = () => gunzipSync(readFileSync(path.join(app.a.dir, app.a.manifest.cells.names.path))).toString("utf8").split("\n");
const probeOf = (page, what) => page.evaluate((w) => window.__cnxProbe[w](), what);
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
/** A box of the canvas, selected with the Box tool. */
async function select(page, from = [0.15, 0.15], to = [0.85, 0.85]) {
  await useTool(page, "Box");
  await drag(page, from, to);
  await settled(page, 500);
}

describe("Expression group panels", () => {
  test("a box only picks the group drawn in that panel", async () => {
    const page = await openExpression(browser, app);
    const capture = async (name) => {
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + ".png") });
    };
    await capture("empty");
    await addGenes(page, "G001");
    await capture("one");
    await page.locator(".cnx-share-button").click();
    await page.locator("dialog.cnx-dialog").waitFor();
    await capture("share");
    await page.keyboard.press("Escape");
    await choose(page, "Split by", "sample");
    const labels = page.locator(".cnx-panel-label");
    await labels.nth(1).waitFor();
    await settled(page);
    assert.ok((await labels.first().innerText()).includes(A.columns.sample.levels[0]));
    await capture("split");
    const rect = await page.locator(".cnx-canvas-frame canvas").first().boundingBox();
    const next = await labels.nth(1).boundingBox();
    const width = (next.x - rect.x) / rect.width;
    await select(page, [0.02, 0.02], [width - 0.02, 0.45]);
    const sel = await probeOf(page, "selection");
    assert.ok(sel.rows.length > 0);
    assert.ok(sel.rows.every((r) => A.columns.sample.codes[r] === 0));
    await choose(page, "Split by", "None");
    await settled(page);
    assert.equal(await labels.count(), 1);
    await openSettings(page);
    await page.locator(".cnx-switch", { hasText: "Draw border around cells" }).locator("input").click();
    await capture("settings");
    await page.keyboard.press("Escape");
    await addGenes(page, "G002,G003");
    await choose(page, "Display mode", "Separate panels");
    await page.locator(".cnx-cbar[data-shared]").waitFor();
    await capture("separate");
    await choose(page, "Panel colours", "Distinct colours");
    await page.locator(".cnx-mini-ramp").first().waitFor();
    await capture("distinct");
    await choose(page, "Display mode", "RGB co-expression");
    await settled(page);
    await capture("rgb");
    await choose(page, "RGB layout", "Separate channels");
    await settled(page);
    await capture("channels");
    await choose(page, "Display mode", "Separate panels");
    await addGenes(page, "G004,G005,G006,G007,G008,G009,G010,nosuchgene");
    await page.getByText(/Showing mean expression/).first().waitFor();
    await capture("fallback");
    clean(page);
    await page.close();
  });
});

describe("EXP-C-11 the card of a cell has its expression", () => {
  test("the value on the card is the value the cell is coloured by, one line for the mean and one for each gene", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002");
    let s = await state(page);
    assert.deepEqual(s.controls.expressionColumns, ["Mean of 2 genes"]);
    const row = 30;
    const [x, y] = await pixelOf(page, row);
    await page.mouse.move(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "hover" && window.__cnxProbe.card().title !== null);
    let card = await probeOf(page, "card");
    assert.equal(card.row, row);
    assert.equal(card.title, names()[row]);
    const range = s.panels[0].color.range;
    const [colour] = await page.evaluate((r) => window.__cnxProbe.colorOf(0, [r]), row);
    const value = Number(card.values["Mean of 2 genes"]);
    assert.ok(Number.isFinite(value), JSON.stringify(card.values));
    // the number on the card, put on the ramp, is the colour the cell has
    const want = viridis(value, range[0], range[1]);
    for (let c = 0; c < 3; c++) assert.ok(Math.abs(parseInt(colour.slice(1 + 2 * c, 3 + 2 * c), 16) - want[c]) <= 4, `${colour} against [${want}]`);
    // a click keeps the card and Details lists the expression after the position
    await page.mouse.click(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "pinned");
    await page.locator(".cnx-cellcard button", { hasText: "Details" }).click();
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "detail");
    card = await probeOf(page, "card");
    assert.equal(card.details["Mean of 2 genes"], card.values["Mean of 2 genes"]);
    assert.ok(Number.isFinite(Number(card.details["Mean of 2 genes"])));
    await shot(page, "card-mean");
    // one line for each gene in separate panels
    await page.keyboard.press("Escape");
    await settled(page, 400);
    const closeCard = page.locator(".cnx-cellcard button", { hasText: "Close" });
    if ((await closeCard.count()) > 0) await closeCard.click();
    await check(page, "A panel for each gene", true);
    s = await state(page);
    assert.deepEqual(s.controls.expressionColumns, ["G001", "G002"]);
    // sweep the first panel until the pointer is over a cell
    const label = await page.locator(".cnx-panel-label").first().boundingBox();
    const b = await canvasBox(page);
    let card2 = null;
    for (let i = 0; i < 80 && card2 === null; i++) {
      await page.mouse.move(label.x + 20 + (i % 10) * ((b.w / 2 - 40) / 10), label.y + 40 + Math.floor(i / 10) * ((b.h - 80) / 8));
      await page.waitForTimeout(40);
      const c = await probeOf(page, "card");
      if (c.stage === "hover" && c.row !== null) card2 = c;
    }
    assert.ok(card2 !== null, "the pointer found a cell");
    assert.deepEqual(Object.keys(card2.values).filter((k) => k.startsWith("G0")), ["G001", "G002"]);
    // the card asks R for nothing
    assert.deepEqual(deriveRequests((await state(page)).requests), []);
    clean(page);
    await page.close();
  });
});

describe("EXP-C-12 selection, filters and genes are independent", () => {
  test("CT-16 the box takes the cells in it that pass the filter; CT-10 a gene or a filter changes no selected row", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002,G003");
    await openSettings(page);
    await choose(page, "Add a filter", "sample");
    const keep = A.columns.sample.levels[0];
    const row = page.locator('.cnx-filter[data-column="sample"]');
    await row.locator("button", { hasText: "None" }).click();
    await row.locator(".cnx-check", { hasText: new RegExp(`^\\s*${keep}\\s*$`) }).locator("input").check();
    await settled(page);
    await page.keyboard.press("Escape");
    await settled(page);
    let s = await state(page);
    const xy = A.proj[Object.keys(A.proj)[0]].xyz;
    const passes = (r) => A.columns.sample.codes[r] === 0;
    const inBox = await rowsInBox(page, xy, [0.15, 0.15], [0.85, 0.85]);
    await select(page);
    let sel = await probeOf(page, "selection");
    assert.deepEqual(sel.rows, inBox.filter(passes), "CT-16: the cells in the box that pass the filter, and no other");
    assert.ok(sel.rows.length > 0 && sel.rows.length < inBox.length);
    assert.equal(sel.visibleN, sel.rows.length);
    const nSelected = (await state(page)).panels[0].nSelected;
    assert.equal(nSelected, sel.rows.length);
    await shot(page, "selection-filtered");
    // CT-10: other genes, a gene removed, the filter taken away: the same rows
    const rows = sel.rows;
    await clearGenes(page);
    await addGenes(page, "G004,G005");
    assert.deepEqual((await probeOf(page, "selection")).rows, rows);
    await check(page, "A panel for each gene", true);
    assert.deepEqual((await probeOf(page, "selection")).rows, rows);
    await openSettings(page);
    await page.getByRole("button", { name: "Remove the filter on sample" }).click();
    await settled(page);
    sel = await probeOf(page, "selection");
    assert.deepEqual(sel.rows, rows, "CT-10: the filter is gone, the selection is as it was");
    assert.equal(sel.visibleN, rows.length);
    s = await state(page);
    assert.equal(s.panels[0].nSelected, rows.length);
    assert.deepEqual(s.errors, []);
    clean(page);
    await page.close();
  });

  test("a lasso takes the same cells as the box round the same rectangle, and Clear takes the selection away", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001");
    await select(page, [0.3, 0.3], [0.7, 0.7]);
    const boxed = (await probeOf(page, "selection")).rows;
    assert.ok(boxed.length > 5);
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await settled(page);
    assert.equal((await probeOf(page, "selection")).n, 0);
    await useTool(page, "Lasso");
    const b = await canvasBox(page);
    const at = ([fx, fy]) => [b.x + b.w * fx, b.y + b.h * fy];
    const corners = [[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7], [0.3, 0.3001]];
    await page.mouse.move(...at(corners[0]));
    await page.mouse.down();
    for (const c of corners.slice(1)) await page.mouse.move(...at(c), { steps: 6 });
    await page.mouse.up();
    await settled(page, 500);
    assert.deepEqual((await probeOf(page, "selection")).rows, boxed);
    clean(page);
    await page.close();
  });
});

describe("CT-06 a selection before the coordinates are there", () => {
  test("no selection and no error, then the box selects the cells inside", async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.problems = [];
    page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route(/\/proj\/000\.f32/, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${app.url}?page=gene_expression&dataset=a`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cnx-canvas-frame canvas");
    let s = await state(page);
    assert.notEqual(s.panels[0]?.loaded, true, "the coordinates were meant to be held back");
    await useTool(page, "Box");
    await drag(page, [0.15, 0.15], [0.85, 0.85]);
    await new Promise((r) => setTimeout(r, 300));
    s = await state(page);
    assert.equal((await probeOf(page, "selection")).n, 0);
    assert.deepEqual(s.errors, []);
    release();
    await settled(page, 800);
    s = await state(page);
    assert.equal(s.panels[0].loaded, true);
    const inBox = await rowsInBox(page, A.proj[Object.keys(A.proj)[0]].xyz, [0.15, 0.15], [0.85, 0.85]);
    await select(page);
    assert.deepEqual((await probeOf(page, "selection")).rows, inBox);
    clean(page);
    await page.close();
  });
});

describe("CT-08 the barcodes are asked for once", () => {
  test("hover, click and details on the expression page ask for cells/names once, and the title is the barcode", async () => {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
    page.problems = [];
    page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
    let release;
    const gate = new Promise((r) => (release = r));
    let asked = 0;
    const file = app.a.manifest.cells.names.path.replace(/[.]/g, "[.]");
    await page.route(new RegExp(file), async (route) => {
      asked++;
      await gate;
      await route.continue();
    });
    await page.goto(`${app.url}?page=gene_expression&dataset=a`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cnx-canvas-frame canvas");
    await page.waitForFunction(() => window.__cnxProbe.panels()[0]?.loaded === true, undefined, { timeout: 30_000 });
    await addGenes(page, "G001");
    const row = 40;
    const [x, y] = await pixelOf(page, row);
    await page.mouse.move(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "hover");
    assert.equal((await probeOf(page, "card")).title, null, "the name is not there yet");
    release();
    await page.waitForFunction(() => window.__cnxProbe.card().title !== null);
    assert.equal((await probeOf(page, "card")).title, names()[row]);
    await page.mouse.click(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "pinned");
    await page.locator(".cnx-cellcard button", { hasText: "Details" }).click();
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "detail");
    assert.equal((await probeOf(page, "card")).details.Barcode, names()[row]);
    assert.equal(asked, 1, "one request for the names");
    clean(page);
    await page.close();
  });
});

describe("EXP-C-13 the table has the expression of the selected cells", () => {
  test("a column for the mean or one for each gene, with the values the picture has, and the CSV from R the same", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002,G003");
    await select(page);
    const sel = await probeOf(page, "selection");
    assert.ok(sel.n > 20);
    await page.locator(".cnx-selection-bar button", { hasText: "Table" }).click();
    let t = await tableRows(page);
    assert.equal(t.rows.length, sel.visibleN);
    assert.deepEqual(t.columns.slice(0, 1), ["@cell"]);
    assert.equal(t.columns.at(-1), "Mean of 3 genes");
    // the table's number is the cell's colour on the ramp
    const range = (await state(page)).panels[0].color.range;
    const some = [0, 5, 10, 15];
    const colours = await page.evaluate((r) => window.__cnxProbe.colorOf(0, r), some.map((i) => sel.rows[i]));
    some.forEach((i, k) => {
      assert.equal(t.rows[i]["@cell"], names()[sel.rows[i]]);
      const want = viridis(Number(t.rows[i]["Mean of 3 genes"]), range[0], range[1]);
      const got = [1, 3, 5].map((c) => parseInt(colours[k].slice(c, c + 2), 16));
      for (let c = 0; c < 3; c++) assert.ok(Math.abs(got[c] - want[c]) <= 4, `row ${sel.rows[i]}: ${colours[k]} against [${want}]`);
    });
    // each gene on its own: a column for each, and the mean of them is the column of the mean
    const meanOf = t.rows.map((r) => Number(r["Mean of 3 genes"]));
    await check(page, "A panel for each gene", true);
    t = await tableRows(page);
    assert.deepEqual(t.columns.slice(-3), ["G001", "G002", "G003"]);
    assert.ok(!t.columns.includes("Mean of 3 genes"));
    t.rows.forEach((r, i) => close(mean(["G001", "G002", "G003"].map((g) => Number(r[g]))), meanOf[i], 0.01, `the mean of the genes of row ${sel.rows[i]}`));
    await shot(page, "table-expression");
    // the file R makes holds the same columns and values
    await page.locator(".cnx-seltable-buttons button", { hasText: "Download" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".cnx-popmenu-list button", { hasText: "CSV" }).click()]);
    const text = readFileSync(await download.path(), "utf8").trimEnd().split("\n");
    const head = text[0].split(",").map((c) => c.replaceAll('"', ""));
    assert.deepEqual(head, t.columns.map((c) => (c === "@cell" ? "barcode" : c)));
    assert.equal(text.length - 1, sel.n);
    text.slice(1).forEach((line, i) => {
      const f = line.split(",").map((c) => c.replaceAll('"', ""));
      assert.equal(f[0], names()[sel.rows[i]]);
      for (const g of ["G001", "G002", "G003"]) close(Number(f[head.indexOf(g)]), Number(t.rows[i][g]), 0.01, `${g} of row ${sel.rows[i]} in the CSV`);
    });
    const out = await probeOf(page, "lastExport");
    assert.equal(out.kind, "csv");
    assert.deepEqual(out.columns, t.columns);
    assert.deepEqual((await state(page)).requests.filter((r) => r.kind === "derive" && !r.ok), []);
    clean(page);
    await page.close();
  });
});

describe("EXP-C-14 the charts under the picture", () => {
  test("the bar chart has the means of the genes from the index, the violins have the cells' values by group and by selection", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002,G003");
    // all the cells selected: the table then holds every cell's value of every gene
    await check(page, "A panel for each gene", true);
    await select(page, [0.01, 0.01], [0.99, 0.99]);
    const sel = await probeOf(page, "selection");
    assert.equal(sel.n, A.n, "the box over the whole picture takes every cell");
    await page.locator(".cnx-selection-bar button", { hasText: "Table" }).click();
    const t = await tableRows(page);
    const genes = ["G001", "G002", "G003"];
    const values = Object.fromEntries(genes.map((g) => [g, t.rows.map((r) => Number(r[g]))]));
    await showCharts(page, "by_gene", "by_group", "in_selection");
    await shot(page, "charts-three");
    // bars: the genes by their mean, the highest first
    const bars = await chartOf(page, "by_gene");
    assert.equal(bars.kind, "bar");
    const ranked = genes.map((g) => ({ g, m: mean(values[g]) })).sort((a, b) => b.m - a.m);
    assert.deepEqual(bars.panels[0].categories, ranked.map((r) => r.g));
    ranked.forEach((r, i) => close(bars.panels[0].stats.mean[i], r.m, 0.005, `bar of ${r.g}`));
    // violins by group: one panel for each gene, one violin for each level of the group
    const column = (await state(page)).controls.groupColumn;
    const grp = A.columns[column];
    assert.ok(grp !== undefined, `the group column ${column}`);
    const groups = await chartOf(page, "by_group");
    assert.equal(groups.kind, "violin");
    assert.deepEqual(groups.panels.map((p) => p.title), genes);
    groups.panels.forEach((p, k) => {
      const v = values[genes[k]];
      p.categories.forEach((level, i) => {
        const code = grp.levels.indexOf(level);
        const sub = v.filter((_, r) => grp.codes[sel.rows[r]] === code).sort((a, b) => a - b);
        assert.equal(p.stats.n[i], sub.length, `${genes[k]} ${level}: cells`);
        assert.equal(sub.length, grp.counts[code], `${level}: the count of the data set`);
        close(p.stats.mean[i], mean(sub), 0.005, `${genes[k]} ${level}: mean`);
        close(p.stats.median[i], quantile7(sub, 0.5), 0.005, `${genes[k]} ${level}: median`);
        close(p.stats.pct[i], (100 * sub.filter((x) => x > 0).length) / sub.length, 0.01, `${genes[k]} ${level}: percent with a value`);
      });
    });
    // the selected cells against the others: everything is selected, so nothing is left to compare with
    const inSel = await chartOf(page, "in_selection");
    assert.equal(inSel.panels[0].categories[0], "selected");
    assert.equal(inSel.panels[0].stats.n[0], A.n);
    clean(page);
    await page.close();
  });

  test("another group, a part of the cells selected and a filter: every chart follows", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002");
    await select(page, [0.1, 0.1], [0.5, 0.9]);
    const sel = await probeOf(page, "selection");
    await showCharts(page, "by_group", "in_selection");
    let inSel = await chartOf(page, "in_selection");
    assert.deepEqual(inSel.panels[0].stats.n, [sel.visibleN, A.n - sel.visibleN]);
    // a different group
    await page.locator(".cnx-summary").scrollIntoViewIfNeeded();
    await choose(page, "show expression by", "sample");
    await page.waitForFunction(() => window.__cnxProbe.controls().groupColumn === "sample");
    await settled(page, 500);
    const byGroup = await chartOf(page, "by_group");
    assert.deepEqual(byGroup.panels[0].categories, A.columns.sample.levels);
    assert.deepEqual(byGroup.panels[0].stats.n, A.columns.sample.counts);
    // a filter takes cells out of every chart
    await openSettings(page);
    await choose(page, "Add a filter", "cell_type");
    const row = page.locator('.cnx-filter[data-column="cell_type"]');
    await row.locator("button", { hasText: "None" }).click();
    const keep = A.columns.cell_type.levels[0];
    await row.locator(".cnx-check", { hasText: new RegExp(`^\\s*${keep}\\s*$`) }).locator("input").check();
    await settled(page);
    await page.keyboard.press("Escape");
    await showCharts(page, "by_group", "in_selection");
    await page.waitForFunction((total) => window.__cnxProbe.charts().find((c) => c.id === "by_group").panels[0].stats.n.reduce((a, b) => a + b, 0) === total, A.columns.cell_type.counts[0], { timeout: 10_000 });
    inSel = await chartOf(page, "in_selection");
    assert.equal(inSel.panels[0].stats.n[0] + inSel.panels[0].stats.n[1], A.columns.cell_type.counts[0]);
    assert.equal((await probeOf(page, "statusLine")).shown, A.columns.cell_type.counts[0]);
    clean(page);
    await page.close();
  });

  test("no cell is drawn: the charts say so instead of drawing", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002");
    await openSettings(page);
    await choose(page, "Add a filter", "cell_type");
    const row = page.locator('.cnx-filter[data-column="cell_type"]');
    await row.locator("button", { hasText: "None" }).click();
    await settled(page);
    await page.keyboard.press("Escape");
    assert.equal((await probeOf(page, "statusLine")).shown, 0);
    await showCharts(page, "by_group");
    assert.ok((await chartOf(page, "by_group")).empty !== null);
    assert.deepEqual((await state(page)).errors, []);
    clean(page);
    await page.close();
  });
});

describe("EXP-C-15 the card of a gene of the list", () => {
  test("shows the spread of the gene over the cells drawn, changes nothing of the view, and reads a block once", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001");
    const before = await state(page);
    const draws = before.panels.map((p) => p.drawCount);
    const hover = async (gene) => {
      await showGeneList(page);
      await page.locator(".cnx-gene-list .cnx-gene", { hasText: gene }).first().hover();
      await page.waitForFunction(() => window.__cnxProbe.controls().preview !== null, undefined, { timeout: 5000 });
    };
    await hover("G007");
    let s = await state(page);
    const card = s.controls.preview;
    assert.equal(card.gene, "G007");
    assert.equal(card.n, A.n);
    assert.ok(card.nonzero > 0 && card.nonzero <= A.n);
    assert.equal(card.bins.reduce((a, b) => a + b, 0), card.nonzero);
    const preview = page.locator(".cnx-gene-preview");
    await preview.waitFor({ state: "visible" });
    assert.ok(await preview.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
    }), "The entire preview fits in the viewport");
    await shot(page, "gene-preview");
    // nothing of the view moved: the same genes, colouring, draws and no derived values asked for
    assert.deepEqual(s.controls.genes, ["G001"]);
    assert.equal(s.panels[0].colorBy.kind, "gene");
    assert.deepEqual(s.panels.map((p) => p.drawCount), draws);
    assert.equal(deriveRequests(s.requests).length, deriveRequests(before.requests).length);
    const read = chunkRequests(s.requests).length;
    assert.equal(read, chunkRequests(before.requests).length + 1, "one block was read for the card");
    // away and back: the card is made again from what was read
    await page.mouse.move(5, 5);
    await page.waitForFunction(() => window.__cnxProbe.controls().preview === null);
    await hover("G007");
    assert.equal(chunkRequests((await state(page)).requests).length, read, "the same gene again reads nothing");
    // choosing it reads nothing either, and its range is the maximum the card said
    await page.mouse.move(5, 5);
    await clearGenes(page);
    await addGenes(page, "G007");
    s = await state(page);
    assert.equal(chunkRequests(s.requests).length, read, "the block of the card is the block of the picture");
    close(s.panels[0].color.range[1], card.max, 1e-4 * Math.max(1, card.max), "the maximum on the card is the top of the colour range");
    clean(page);
    await page.close();
  });

  test("a gene that is chosen has no card, and the card follows the filters", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001");
    await showGeneList(page);
    await page.locator(".cnx-gene-list .cnx-gene", { hasText: "G001" }).first().hover();
    await page.waitForTimeout(600);
    assert.equal((await state(page)).controls.preview, null);
    await page.mouse.move(5, 5);
    await openSettings(page);
    await choose(page, "Add a filter", "cell_type");
    const row = page.locator('.cnx-filter[data-column="cell_type"]');
    await row.locator("button", { hasText: "None" }).click();
    await row.locator(".cnx-check", { hasText: new RegExp(`^\\s*${A.columns.cell_type.levels[0]}\\s*$`) }).locator("input").check();
    await settled(page);
    await page.keyboard.press("Escape");
    // the drawer gives the focus back to what had it before: wait for that, then put it in the gene field
    await page.waitForTimeout(300);
    await showGeneList(page);
    await page.locator(".cnx-gene-list .cnx-gene", { hasText: "G009" }).first().hover();
    await page.waitForFunction(() => window.__cnxProbe.controls().preview !== null, undefined, { timeout: 5000 });
    assert.equal((await state(page)).controls.preview.n, A.columns.cell_type.counts[0], "only the cells that are drawn");
    clean(page);
    await page.close();
  });
});
