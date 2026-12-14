// Behaviour contracts of the Clonal UMAP (docs/rebuild/contracts.md): CLN-C-01 to CLN-C-05 and CLN-C-07 on the tiny
// sample (a TCR of 120 cells and a BCR of 60). CLN-C-06 (labels, outline, square) and CLN-C-08 (a clone of the
// readout in Linked views) are not covered: see docs/rebuild/issues-specialist.md.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { frameShot, canvasBox, choose, closeSettings, openSettings, openOn, settled, snapshot, startBrowser, startMany, TINY, variant } from "./harness.mjs";

const SHOTS = process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t";
mkdirSync(SHOTS, { recursive: true });

const COLORS = ["#c7dcf0", "#8bb8de", "#5e9bc7", "#2f6fd6", "#1d4ea0"];
const LEVELS = ["Single (0 < X <= 1)", "Small (1 < X <= 5)", "Medium (5 < X <= 20)", "Large (20 < X <= 100)", "Hyperexpanded (100 < X)"];
const OTHER = "#D9D9D9";

let app;
let browser;
before(async () => {
  app = await startMany((tmp) => [
    { id: "a", name: "Alpha", dir: variant(tmp, TINY, "a", () => undefined) },
    // no receptor at all, and the page is not in the list
    { id: "n", name: "None", dir: variant(tmp, TINY, "n", (m) => ((m.immune = null), (m.pages = m.pages.filter((p) => p !== "immune")))) },
    // a grouping column with missing values: `stage` has 100 cells in its N/A level, and is offered as one to split by
    { id: "s", name: "Stage", dir: variant(tmp, TINY, "s", (m) => m.groups.columns.push("stage")) },
    // the page is listed but there is nothing it can show
    { id: "e", name: "Empty", dir: variant(tmp, TINY, "e", (m) => (m.immune = null)) },
  ], "immune_repertoire");
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const dir = (id) => app.datasets.find((d) => d.id === id).dir;
const manifest = (id) => app.datasets.find((d) => d.id === id).manifest;
const u32 = (file) => {
  const b = readFileSync(file);
  return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const i32 = (file) => {
  const b = readFileSync(file);
  return new Int32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
/** The cells of each level counted from the clone file, without any of the page's code. */
function reference(id, receptor, definition) {
  const r = manifest(id).immune.receptors[receptor];
  const ids = i32(path.join(dir(id), r.clones[definition].path));
  const sizes = new Map();
  for (const x of ids) sizes.set(x, (sizes.get(x) ?? 0) + 1);
  const byLevel = [0, 0, 0, 0, 0];
  for (const n of sizes.values()) byLevel[n <= 1 ? 0 : n <= 5 ? 1 : n <= 20 ? 2 : n <= 100 ? 3 : 4] += n;
  return { byLevel, withClone: ids.length, sizes, ids, rows: u32(path.join(dir(id), r.rows.path)), total: manifest(id).n_cells ?? 300 };
}
const open = async (id, query = "") => {
  const page = await openOn(browser, app, `page=immune_repertoire&dataset=${id}${query}`);
  await settled(page, 500);
  return page;
};
const legendOf = (s) => s.legend[0].items;
const expectLegend = (s, ref) => {
  const counts = [...ref.byLevel, 300 - ref.withClone];
  const colors = [...COLORS, OTHER];
  const levels = [...LEVELS, "Other cells"];
  const used = counts.map((c, k) => (c > 0 ? k : -1)).filter((k) => k >= 0);
  assert.deepEqual(legendOf(s).map((i) => i.label), used.map((k) => levels[k]));
  assert.deepEqual(legendOf(s).map((i) => i.count), used.map((k) => counts[k]));
  assert.deepEqual(legendOf(s).map((i) => i.color.toLowerCase()), used.map((k) => colors[k].toLowerCase()));
};
const showAll = async (page) => {
  await openSettings(page);
  const box = page.locator(".cnx-drawer[aria-label=Settings] label", { hasText: "Show all panels" }).locator("input");
  if (!(await box.isChecked())) await box.check();
  await closeSettings(page);
  await settled(page, 500);
};

describe("CLN-C-01 the page", () => {
  test("is listed only for a data set with a receptor, and a listed page without one says so", async () => {
    for (const [id, has] of [["a", true], ["n", false]]) {
      const page = await openOn(browser, app, `dataset=${id}`);
      const names = await page.locator("nav[aria-label=Pages] button").evaluateAll((els) => els.map((e) => e.dataset.page));
      assert.equal(names.includes("immune_repertoire"), has, id);
      await page.close();
    }
    const page = await openOn(browser, app, "page=immune_repertoire&dataset=e");
    await page.locator("[data-empty=clonal], .cnx-hint").first().waitFor();
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("opens on the Clonal UMAP and draws at once: every cell of the projection, those with a receptor coloured by their expansion", async () => {
    const page = await open("a");
    const s = await snapshot(page);
    assert.equal(s.page, "immune_repertoire");
    assert.equal(s.panels.length, 1);
    assert.equal(s.panels[0].nPoints, 300);
    assert.equal(s.panels[0].space, "clonal:TCR");
    assert.deepEqual(s.panels[0].colorBy, { kind: "category", column: "expansion" });
    assert.equal(s.controls.receptor, "TCR");
    assert.deepEqual(s.controls.receptors, ["TCR", "BCR"]);
    assert.equal(s.controls.definition, "gene");
    assert.deepEqual(s.errors, []);
    assert.deepEqual(page.problems, []);
    await page.screenshot({ path: path.join(SHOTS, "cln-c01-open.png") });
    await page.locator(".cnx-settings-button").click();
    await page.locator(".cnx-drawer").waitFor();
    await page.screenshot({ path: path.join(SHOTS, "cln-settings.png") });
    await page.keyboard.press("Escape");
    await page.close();
  });
});

describe("CLN-C-02 the legend", () => {
  test("lists the levels that occur, in the fixed order and colours, with the counts of the clone file", async () => {
    const page = await open("a");
    const s = await snapshot(page);
    expectLegend(s, reference("a", 0, "gene"));
    // every colour of the table appears in some definition of the sample
    const seen = new Set();
    for (const d of ["gene", "nt", "aa", "strict"]) for (const [k, n] of reference("a", 0, d).byLevel.entries()) if (n > 0) seen.add(LEVELS[k]);
    assert.ok(seen.size >= 2);
    await page.close();
  });
});

describe("CLN-C-03 the clone definition", () => {
  test("recounts every level from the file of that definition and asks for one small file, not for R", async () => {
    const page = await open("a");
    for (const [label, d] of [["Amino acid sequence", "aa"], ["Nucleotide sequence", "nt"], ["Strict (genes and nucleotides)", "strict"], ["Gene (V and J genes)", "gene"]]) {
      const before = (await snapshot(page)).requests.length;
      await choose(page, "Clone call:", label);
      await settled(page, 500);
      const s = await snapshot(page);
      assert.equal(s.controls.definition, d);
      expectLegend(s, reference("a", 0, d));
      const wanted = s.requests.slice(before).map((r) => r.url.replace(/^.*\/cnx-data\/[^/]+\//, ""));
      assert.ok(wanted.every((p) => p.startsWith("immune/")), wanted.join(","));
      assert.ok(wanted.length <= 1, wanted.join(","));
      assert.equal(s.requests.filter((r) => /derive/.test(r.url)).length, 0);
    }
    await choose(page, "Receptor", "BCR");
    await settled(page, 500);
    const s = await snapshot(page);
    assert.equal(s.panels[0].space, "clonal:BCR");
    expectLegend({ legend: s.legend }, { ...reference("a", 1, "gene"), withClone: 60 });
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("CLN-C-04 split by a grouping column", () => {
  test("two panels of all cells and one for every group, titled with the cells that have a receptor; hiding a level takes its cells from the expansion panels only", async () => {
    const page = await open("a");
    await choose(page, "Clone call:", "Nucleotide sequence");
    await choose(page, "Split by", "sample");
    await settled(page, 500);
    let s = await snapshot(page);
    if (s.panels.length < 5) {
      // no graphics hardware: two panels and a note, until the reader asks for all of them
      assert.match(s.controls.notice, /No graphics hardware: showing 2 of 5 panels/);
      await showAll(page);
      s = await snapshot(page);
    }
    assert.equal(s.panels.length, 5);
    assert.deepEqual(s.panels.map((p) => p.label).slice(0, 2), ["All cells · 120 cells with receptor", "All cells · 120 cells with receptor"]);
    assert.deepEqual(s.panels[0].colorBy, { kind: "category", column: "sample" });
    assert.deepEqual(s.panels[1].colorBy, { kind: "category", column: "expansion" });
    const ref = reference("a", 0, "nt");
    const perGroup = s.panels.slice(2).map((p) => Number(/ · (\d+) cells with receptor$/.exec(p.label)[1]));
    assert.equal(perGroup.reduce((a, b) => a + b, 0), ref.withClone);
    // the data set's group sizes are 100 cells each: a group panel draws its cells and the grey ones of the group
    for (const p of s.panels.slice(2)) assert.equal(p.nVisible, 100);
    assert.deepEqual(legendOf(s).map((i) => i.label).filter((l) => l !== "Other cells"), LEVELS.filter((_, k) => ref.byLevel[k] > 0));
    // hiding Medium: the three expansion panels lose the cells of the level, the grouped all-cells panel keeps all
    const before = s.panels.map((p) => p.nVisible);
    await page.locator(".cnx-legend button", { hasText: "Medium" }).first().click();
    await page.waitForFunction((n) => window.__cnxProbe.panels()[1].nVisible < n, before[1]);
    s = await snapshot(page);
    const gone = ref.byLevel[2];
    assert.equal(s.panels[0].nVisible, before[0]);
    assert.equal(s.panels[1].nVisible, before[1] - gone);
    assert.equal(s.panels.slice(2).reduce((a, p) => a + p.nVisible, 0), before.slice(2).reduce((a, b) => a + b, 0) - gone);
    await page.screenshot({ path: path.join(SHOTS, "cln-c04-split.png") });
    // back to one panel
    await choose(page, "Split by", "None");
    await settled(page, 500);
    assert.equal((await snapshot(page)).panels.length, 1);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("says how many cells have no value in the column and are not drawn", async () => {
    const page = await open("s");
    await choose(page, "Split by", "stage");
    await settled(page, 500);
    await showAll(page);
    const s = await snapshot(page);
    assert.equal(s.panels.length, 4);
    assert.equal(s.controls.notice, "100 cells have no value in stage and are not drawn.");
    assert.match(await page.locator(".cnx-status").first().innerText(), /100 cells have no value in stage and are not drawn\./);
    await page.close();
  });

  test("the grey background can be left out, and then only cells with a clone are drawn", async () => {
    const page = await open("a");
    await page.getByLabel("Show all cells (grey background)").uncheck();
    await settled(page, 500);
    assert.equal((await snapshot(page)).panels[0].nVisible, 120);
    await page.getByLabel("Show all cells (grey background)").check();
    await settled(page, 500);
    assert.equal((await snapshot(page)).panels[0].nVisible, 300);
    await page.close();
  });
});

describe("CLN-C-05 the card of a cell", () => {
  test("shows the expansion of the cell and nothing but the name; the record has the clone size", async () => {
    const page = await open("a");
    const ref = reference("a", 0, "gene");
    const row = ref.rows[10];
    const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), [row]);
    const cam = (await snapshot(page)).panels[0].camera;
    const b = await canvasBox(page);
    const at = [b.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * b.w, b.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * b.h];
    await page.mouse.move(...at);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "hover" && window.__cnxProbe.card().title !== null);
    const card = await page.evaluate(() => window.__cnxProbe.card());
    assert.deepEqual(Object.keys(card.values), ["Expansion"]);
    assert.equal(card.values.Expansion, "Hyperexpanded (100 < X)");
    await page.mouse.click(...at);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "pinned");
    await page.locator(".cnx-cellcard button", { hasText: "Details" }).click();
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "detail");
    const d = await page.evaluate(() => window.__cnxProbe.card().details);
    assert.equal(d["Clone size"], "120");
    await page.close();
  });
});

describe("CLN-C-07 a selection", () => {
  test("holds only cells with a receptor, and the readout names at most eight clones, the one with most selected cells first", async () => {
    const page = await open("a");
    await choose(page, "Clone call:", "Nucleotide sequence");
    await settled(page, 500);
    await page.getByRole("button", { name: "Box select" }).first().click();
    // the legend lies over the top of the canvas: the cells are zoomed out from under it first
    for (let k = 0; k < 2; k++) await page.getByRole("button", { name: "Zoom out" }).click();
    await settled(page, 300);
    const b = await canvasBox(page);
    await page.mouse.move(b.x + b.w - 20, b.y + b.h - 20); // from the far corner: the legend lies over the top of the canvas
    await page.mouse.down();
    await page.mouse.move(b.x + 20, b.y + 60, { steps: 6 }); // just below the legend, which lies over the top of the canvas
    await page.mouse.up();
    await settled(page, 400);
    const s = await snapshot(page);
    const ref = reference("a", 0, "nt");
    const withReceptor = new Set(ref.rows);
    assert.ok(s.selection.n > 0);
    assert.ok(s.selection.rows.every((r) => withReceptor.has(r)), "only cells with a receptor");
    assert.equal(s.selection.n, ref.withClone, "the whole canvas holds every cell with a receptor");
    const rows = s.summary.clonotypes;
    assert.ok(rows.length >= 1 && rows.length <= 8);
    assert.deepEqual(rows.map((r) => r.rank), rows.map((_, i) => i + 1));
    for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].selected >= rows[i].selected);
    for (const r of rows) assert.ok(r.selected <= r.size && r.size === ref.sizes.get(Number(r.clone.slice("Clone ".length)) - 1), JSON.stringify(r));
    assert.equal(await page.locator(".cnx-clonotypes tbody tr").count(), rows.length);
    await page.screenshot({ path: path.join(SHOTS, "cln-c07-readout.png") });
    await frameShot(page, path.join(SHOTS, "frame-clonal.png"));
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await page.waitForFunction(() => window.__cnxProbe.summary().clonotypes?.length === 0 || window.__cnxProbe.summary().clonotypes === undefined);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});
