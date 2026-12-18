// Behaviour contracts of the Projection page (docs/rebuild/contracts.md): CT-01, 02, 03, 06, 12, 13 and
// PRJ-C-01, 02, 03, 04, 05, 06. The page is looked at through `window.__cnxProbe` and driven by its controls.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { after, before, describe, test } from "node:test";
import { canvasBox, choose, drag, lassoRect, openPage, pick, probe, openSettings, reference, setSlider, settled, startApp, startBrowser, useTool } from "./harness.mjs";

let app;
let browser;
let A;
let B;

before(async () => {
  app = await startApp();
  browser = await startBrowser();
  A = reference(app.a);
  B = reference(app.b);
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

/** A page on a data set, settled. */
async function open(dataset = "a", hasTouch = false) {
  const page = await browser.newPage({ hasTouch, viewport: { width: 1100, height: 720 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.url}?page=projection&dataset=${dataset}`, { waitUntil: "networkidle" });
  await settled(page);
  return page;
}

const legendOf = (state) => state.legend[0]?.items ?? [];
const labelsOf = (items) => items.map((i) => i.label).sort();
const countsOf = (items) => Object.fromEntries(items.map((i) => [i.label, i.count]));
const expectedLegend = (ref, column) => Object.fromEntries(ref.columns[column].levels.map((l, i) => [l, ref.columns[column].counts[i]]));
const quiet = async (page, ms = 2000) => {
  const before = (await probe(page)).panels[0].drawCount;
  await new Promise((r) => setTimeout(r, ms));
  assert.equal((await probe(page)).panels[0].drawCount, before, "the panel was drawn again after it had settled");
};
const count = (ref, column, level, rows) => rows.filter((r) => ref.columns[column].codes[r] === level).length;
const clean = (page) => assert.deepEqual(page.problems, [], "the page raised errors");

async function shot(page, name) {
  if (process.env.CNX_E2E_SHOTS) await page.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, name + ".png"), fullPage: true });
}

test("A public Projection draws and switches datasets before the statistics session starts", async () => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  let release;
  let requested;
  const gate = new Promise((resolve) => { release = resolve; });
  const request = new Promise((resolve) => { requested = resolve; });
  await page.route(/\/shiny(?:[.]min)?[.]js(?:[?]|$)/, async (route) => {
    requested();
    await gate;
    await route.continue();
  });
  const manifests = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.endsWith("/manifest.json")) manifests.push(r.url());
  });
  try {
    await page.goto(`${app.url}?page=projection&dataset=a`, { waitUntil: "commit" });
    await settled(page);
    const before = await probe(page);
    assert.equal(before.fingerprint, app.a.fingerprint);
    assert.ok(before.panels[0].drawCount > 0);
    assert.equal(manifests.length, 1, "the large manifest uses its preloaded URL once");
    await request;
    assert.equal(await page.evaluate(() => typeof window.Shiny), "undefined");
    await choose(page, "Dataset", "Beta");
    await settled(page);
    assert.equal((await probe(page)).fingerprint, app.b.fingerprint);
    await page.locator('button[data-page="extra_material"]').click();
    release();
    await page.waitForFunction(() => {
      const stats = window.__cnxProbe?.stats();
      return stats?.ready === true && stats.tables.table?.rows[0]?.[0] === "cells";
    });
    assert.deepEqual(errors, []);
  } finally {
    release();
    await page.close();
  }
});

test("A public Linked views and Spatial page draw before the statistics session starts", async () => {
  for (const target of ["linked_views", "spatial"]) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    let release;
    let requested;
    const gate = new Promise((resolve) => { release = resolve; });
    const request = new Promise((resolve) => { requested = resolve; });
    await page.route(/\/shiny(?:[.]min)?[.]js(?:[?]|$)/, async (route) => {
      requested();
      await gate;
      await route.continue();
    });
    try {
      await page.goto(`${app.url}?page=${target}&dataset=a`, { waitUntil: "commit" });
      await settled(page);
      const before = await probe(page);
      assert.equal(before.page, target);
      assert.ok(before.panels.length > 0);
      assert.ok(before.panels[0].drawCount > 0);
      await request;
      assert.equal(await page.evaluate(() => typeof window.Shiny), "undefined");
      await choose(page, "Dataset", "Beta");
      await settled(page);
      assert.equal((await probe(page)).fingerprint, app.b.fingerprint);
      await page.locator('button[data-page="extra_material"]').click();
      release();
      await page.waitForFunction(() => {
        const stats = window.__cnxProbe?.stats();
        return stats?.ready === true && stats.tables.table?.rows[0]?.[0] === "cells";
      });
      assert.deepEqual(errors, []);
    } finally {
      release();
      await page.close();
    }
  }
});

test("Projection uses its own canvas to detect GPU capability on first open", async () => {
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
  try {
    await page.addInitScript(() => {
      const canvases = [];
      window.projectionGpuChecks = canvases;
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        if (args[0] === "webgl2") canvases.push(this.matches(".cnx-canvas-frame canvas"));
        return getContext.apply(this, args);
      };
    });
    await page.goto(`${app.url}?page=projection&dataset=a`);
    await settled(page);
    assert.deepEqual(await page.evaluate(() => window.projectionGpuChecks), [true]);
  } finally {
    await page.close();
  }
});

test("PRJ-115 zoom reveals the overview, a click moves the camera and reset hides it", async () => {
  const page = await open("a");
  const map = page.locator(".cnx-point-overview");
  assert.equal(await map.count(), 0);
  await useTool(page, "Zoom in");
  await map.waitFor();
  const before = (await probe(page)).panels[0].camera;
  await shot(page, "overview");
  await map.click({ position: { x: 12, y: 12 } });
  await settled(page);
  assert.notDeepEqual((await probe(page)).panels[0].camera, before);
  await useTool(page, "Reset view");
  await map.waitFor({ state: "detached" });
  clean(page);
  await page.close();
});

describe("PRJ-C-01 what is shown when the author chose nothing", () => {
  test("first projection, main group, counts and colours of the manifest", async () => {
    const page = await open("b");
    const s = await probe(page);
    await shot(page, "initial");
    assert.equal(s.page, "projection");
    assert.equal(s.panels[0].space, `projection:${B.proj.umap.id}`);
    assert.deepEqual(s.panels[0].colorBy, { kind: "category", column: "cluster" });
    assert.equal(s.panels[0].nPoints, B.n);
    const items = legendOf(s);
    assert.equal(items.reduce((a, i) => a + i.count, 0), B.n);
    assert.deepEqual(countsOf(items), expectedLegend(B, "cluster"));
    clean(page);
    await page.close();
  });
  test("the projection guide distinguishes group colours from numeric colouring", async () => {
    const page = await open("a");
    try {
      await page.locator(".cnx-page-info").click();
      const dialog = page.getByRole("dialog", { name: "Dimensional reduction" });
      const guide = await dialog.innerText();
      assert.match(guide, /Colour by.*group/);
      assert.match(guide, /Linked views.*numeric column/);
      assert.match(guide, /Show % of cells/);
      assert.doesNotMatch(guide, /Sample info|confidence ellipse/i);
      await shot(page, "projection-guide");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "detached" });
      clean(page);
    } finally {
      await page.close();
    }
  });
  test("the colours are the manifest's where it has them", async () => {
    const page = await open("a");
    const items = legendOf(await probe(page));
    const levels = A.columns.cell_type.levels;
    assert.deepEqual(items.map((i) => i.color.toLowerCase()), A.columns.cell_type.colors.map((c) => c.toLowerCase()));
    assert.deepEqual(items.map((i) => i.label), levels);
    await page.close();
  });
});

describe("CT-01, CT-02 a data set switch followed by a change of the colour", () => {
  test("CT-01 B, then another column at once", async () => {
    const page = await open("a");
    const t = await pick(page, [{ label: "Dataset", option: "Beta" }, { label: "Colour by", option: "cell_type" }]);
    assert.ok(t[1] >= t[0]);
    await settled(page);
    const s = await probe(page);
    assert.equal(s.fingerprint, app.b.fingerprint);
    assert.deepEqual(countsOf(legendOf(s)), expectedLegend(B, "cell_type"));
    assert.equal(s.panels[0].nPoints, B.n);
    assert.deepEqual(s.errors, []);
    await quiet(page);
    clean(page);
    await page.close();
  });
  test("CT-02 A to B to A with 0, 50 and 200 ms between, ten times", async () => {
    const page = await open("a");
    for (const gap of [0, 50, 200]) {
      for (let i = 0; i < 10; i++) {
        await pick(page, [{ label: "Dataset", option: "Beta" }, { label: "Dataset", option: "Alpha", after: gap }]);
      }
      await settled(page);
      const s = await probe(page);
      assert.equal(s.fingerprint, app.a.fingerprint, `after the switches ${gap} ms apart`);
      assert.equal(s.panels[0].nPoints, A.n);
      assert.deepEqual(labelsOf(legendOf(s)), [...A.columns.cell_type.levels].sort());
      assert.ok(!legendOf(s).some((i) => i.label.endsWith("(B)")));
      assert.deepEqual(s.errors, []);
    }
    clean(page);
    await page.close();
  });
});

describe("CT-03 five changes of the colour column in a row", () => {
  test("the last one wins and nothing is drawn late", async () => {
    const page = await open("a");
    const order = ["cluster", "sample", "phase", "cell_type", "sample"];
    const seen = [];
    for (const c of order) {
      await pick(page, [{ label: "Colour by", option: c }]);
      seen.push((await probe(page)).panels[0].drawCount);
    }
    await settled(page);
    const s = await probe(page);
    assert.equal(s.panels[0].colorBy.column, "sample");
    assert.deepEqual(countsOf(legendOf(s)), expectedLegend(A, "sample"));
    assert.ok(seen.every((v, i) => i === 0 || v >= seen[i - 1]), `draw count went down: ${seen}`);
    await quiet(page);
    clean(page);
    await page.close();
  });
});

describe("CT-06 a selection before the coordinates are there", () => {
  test("no selection and no error, then the box selects the cells inside", async () => {
    const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
    page.problems = [];
    page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
    let release;
    const gate = new Promise((r) => (release = r));
    await page.route(/\/proj\/000\.f32/, async (route) => {
      await gate;
      await route.continue();
    });
    await page.goto(`${app.url}?page=projection&dataset=a`, { waitUntil: "domcontentloaded" });
    await page.waitForSelector(".cnx-canvas-frame canvas");
    let s = await probe(page);
    assert.notEqual(s.panels[0]?.loaded, true, "the coordinates were meant to be held back");
    await lassoRect(page, [0.2, 0.2], [0.8, 0.8]);
    s = await probe(page);
    assert.equal(s.selection.n, 0);
    assert.deepEqual(s.errors, []);
    release();
    await settled(page);
    s = await probe(page);
    assert.equal(s.panels[0].loaded, true);
    await useTool(page, "Box");
    await drag(page, [0.2, 0.2], [0.8, 0.8]);
    await new Promise((r) => setTimeout(r, 300));
    s = await probe(page);
    const cam = s.panels[0].camera;
    const xy = A.proj.umap.xyz;
    const inBox = [];
    for (let r = 0; r < A.n; r++) {
      const fx = (xy[r * 2] - cam.x0) / (cam.x1 - cam.x0);
      const fy = (cam.y1 - xy[r * 2 + 1]) / (cam.y1 - cam.y0);
      if (fx >= 0.2 && fx <= 0.8 && fy >= 0.2 && fy <= 0.8) inBox.push(r);
    }
    assert.ok(inBox.length > 0 && inBox.length < A.n, `the reference box holds ${inBox.length} cells`);
    assert.equal(s.selection.n, inBox.length);
    assert.deepEqual(s.selection.rows, inBox);
    assert.deepEqual(s.errors, []);
    clean(page);
    await page.close();
  });
});

describe("CT-12, CT-13 a hidden level belongs to its column and to its data set", () => {
  test("CT-12 hide in X, look at Y, back to X", async () => {
    const page = await open("a");
    const before = (await probe(page)).requests.length;
    const level = "Myeloid";
    const c = A.columns.cell_type.counts[A.columns.cell_type.levels.indexOf(level)];
    await pick(page, [{ label: "Colour by", option: "sample" }]);
    await settled(page);
    await pick(page, [{ label: "Colour by", option: "cell_type" }]);
    await settled(page);
    const mid = (await probe(page)).requests.length;
    await page.locator(".cnx-legend button", { hasText: level }).first().click();
    await settled(page);
    let s = await probe(page);
    assert.equal(s.panels[0].nVisible, A.n - c);
    const items = legendOf(s);
    assert.equal(items.find((i) => i.label === level).hidden, true);
    assert.deepEqual(items.filter((i) => i.label !== level).map((i) => i.count), items.filter((i) => i.label !== level).map((i) => A.columns.cell_type.counts[A.columns.cell_type.levels.indexOf(i.label)]));
    await pick(page, [{ label: "Colour by", option: "sample" }]);
    await settled(page);
    s = await probe(page);
    assert.equal(s.panels[0].nVisible, A.n);
    await pick(page, [{ label: "Colour by", option: "cell_type" }]);
    await settled(page);
    s = await probe(page);
    assert.equal(s.panels[0].nVisible, A.n - c);
    assert.equal(legendOf(s).find((i) => i.label === level).hidden, true);
    assert.equal(s.requests.length, mid, "the last three steps asked for something");
    assert.ok(mid >= before);
    clean(page);
    await page.close();
  });
  test("CT-13 to B and back, nothing is hidden", async () => {
    const page = await open("a");
    await page.locator(".cnx-legend button", { hasText: "NK" }).first().click();
    await settled(page);
    assert.equal((await probe(page)).panels[0].nVisible, A.n - 75);
    await pick(page, [{ label: "Dataset", option: "Beta" }]);
    await settled(page);
    await pick(page, [{ label: "Dataset", option: "Alpha" }]);
    await settled(page);
    const s = await probe(page);
    assert.equal(s.fingerprint, app.a.fingerprint);
    assert.deepEqual(s.filters.hidden, {});
    assert.equal(s.panels[0].nVisible, A.n);
    assert.ok(legendOf(s).every((i) => !i.hidden));
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-02 another projection keeps the selection and the hidden level", () => {
  test("coordinates change, selection and filters stay, the camera starts over", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    await drag(page, [0.25, 0.25], [0.75, 0.75]);
    await page.locator(".cnx-legend button", { hasText: "B cell" }).first().click();
    await settled(page);
    const first = await probe(page);
    assert.ok(first.selection.n > 0);
    await pick(page, [{ label: "Projection", option: "tsne" }]);
    await settled(page);
    const s = await probe(page);
    assert.equal(s.panels[0].space, `projection:${A.proj.tsne.id}`);
    assert.deepEqual(s.selection.rows, first.selection.rows);
    assert.deepEqual(s.filters.hidden, first.filters.hidden);
    const rows = [0, 7, 99, 250];
    const got = await page.evaluate((r) => window.__cnxProbe.coords(0, r), rows);
    assert.deepEqual(got, rows.map((r) => [A.proj.tsne.xyz[r * 2], A.proj.tsne.xyz[r * 2 + 1]]));
    const b = app.a.manifest.projections.find((p) => p.name === "tsne").bounds;
    const cam = s.panels[0].camera;
    assert.ok(cam.x0 <= b[0][0] + 1e-6 && cam.x1 >= b[0][1] - 1e-6 && cam.y0 <= b[1][0] + 1e-6 && cam.y1 >= b[1][1] - 1e-6, "the whole picture is not in view");
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-03 the share of cells shown", () => {
  test("10, 50, 10, a reload, 10 again", async () => {
    const page = await open("a");
    const requests = (await probe(page)).requests.length;
    const rowsAt = async (pct) => {
      await setSlider(page, "Show % of cells", pct);
      await settled(page);
      const s = await probe(page);
      assert.ok(Math.abs(s.panels[0].nVisible - (A.n * pct) / 100) <= A.n / 100 + 1, `${pct}% shows ${s.panels[0].nVisible}`);
      return page.evaluate(() => window.__cnxProbe.drawnRows(0));
    };
    const r10 = await rowsAt(10);
    const r50 = await rowsAt(50);
    const again = await rowsAt(10);
    assert.ok(r10.every((r) => r50.includes(r)), "10% is not inside 50%");
    assert.deepEqual(again, r10);
    assert.equal((await probe(page)).requests.length, requests);
    await page.reload({ waitUntil: "networkidle" });
    await settled(page);
    assert.deepEqual(await rowsAt(10), r10, "another cells after a reload");
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-04 a hidden level inside a selection", () => {
  test("the count follows the visible cells, and comes back", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    await drag(page, [0.2, 0.2], [0.8, 0.8]);
    await new Promise((r) => setTimeout(r, 300));
    const s0 = await probe(page);
    const N = s0.selection.n;
    assert.ok(N > 0);
    const level = "T cell";
    const code = A.columns.cell_type.levels.indexOf(level);
    const h = count(A, "cell_type", code, s0.selection.rows);
    await page.locator(".cnx-legend button", { hasText: level }).first().click();
    await settled(page);
    const s1 = await probe(page);
    assert.deepEqual(s1.selection.rows, s0.selection.rows);
    assert.equal(s1.selection.visibleN, N - h);
    assert.equal(s1.summary.total, N - h);
    assert.equal(s1.summary.composition.reduce((a, r) => a + r.count, 0), N - h);
    assert.match(await page.locator(".cnx-selection-bar").innerText(), new RegExp(`Selected ${N - h} / `));
    await page.locator(".cnx-legend button", { hasText: level }).first().click();
    await settled(page);
    const s2 = await probe(page);
    assert.equal(s2.selection.visibleN, N);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-06 a three-dimensional projection", () => {
  test("no lasso, rotation turns the camera and not the coordinates, reset turns it back", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    await drag(page, [0.3, 0.3], [0.6, 0.6]);
    await pick(page, [{ label: "Projection", option: "pca" }]);
    await settled(page);
    const first = await probe(page);
    const selected = first.selection.n;
    const rot0 = first.panels[0].camera.rot;
    assert.ok(Array.isArray(rot0));
    const rows = [1, 2, 3];
    const c0 = await page.evaluate((r) => window.__cnxProbe.coords(0, r), rows);
    await lassoRect(page, [0.1, 0.1], [0.9, 0.9]);
    assert.equal((await probe(page)).selection.n, selected, "the lasso changed the selection");
    await useTool(page, "Rotate");
    await drag(page, [0.4, 0.5], [0.7, 0.4]);
    await new Promise((r) => setTimeout(r, 200));
    const s = await probe(page);
    assert.notDeepEqual(s.panels[0].camera.rot, rot0);
    assert.deepEqual(await page.evaluate((r) => window.__cnxProbe.coords(0, r), rows), c0);
    await page.getByRole("button", { name: "Reset view" }).click();
    await settled(page);
    assert.deepEqual((await probe(page)).panels[0].camera.rot, rot0);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-05 filters: the cells that pass every one, and none at all", () => {
  const chip = (page, column) => page.locator(`.cnx-chip-button[data-column="${column}"]`);
  /** The menu of a chip, open. */
  const menuOf = async (page, column) => {
    if ((await page.locator(".cnx-chip-menu").count()) === 0) await chip(page, column).click();
    return page.locator(".cnx-chip-menu");
  };
  const keepOnly = async (page, column, levels) => {
    const menu = await menuOf(page, column);
    await menu.locator("button", { hasText: "None" }).click();
    // Applying a column filter can load it first. check() would silently
    // skip a box that was still checked from the previous selection.
    await menu.locator("input:checked").first().waitFor({ state: "detached" });
    for (const l of levels) await menu.locator(".cnx-check", { hasText: new RegExp(`^\\s*${l}\\s*$`) }).locator("input").check();
    await page.keyboard.press("Escape");
    await settled(page);
  };

  test("one categorical and one numeric filter stack, and the picture, the legend and the status say so", async () => {
    const page = await open("a");
    await openSettings(page);
    const n = A.n;
    // a chip for every grouping column, "label n/N": all levels kept is no filter
    const sample = A.columns.sample;
    assert.equal((await chip(page, "sample").innerText()).trim(), `sample ${sample.levels.length}/${sample.levels.length}`);
    assert.equal((await probe(page)).statusLine.shown, n, "no filter changes nothing");
    assert.deepEqual((await probe(page)).filters.active, []);
    // the menu: All and None first, then a colour dot and a box for every level
    const menu = await menuOf(page, "sample");
    await shot(page, "chips");
    assert.deepEqual(await menu.locator(".cnx-chip-actions button").allInnerTexts(), ["All", "None"]);
    assert.equal(await menu.locator(".cnx-chip-levels .cnx-check").count(), sample.levels.length);
    assert.equal(await menu.locator(".cnx-chip-levels .cnx-dot").count(), sample.levels.length);
    await page.keyboard.press("Escape");
    assert.equal(await page.locator(".cnx-chip-menu").count(), 0);
    assert.equal(await page.locator(".cnx-drawer").count(), 1, "Escape closes the menu and leaves the drawer");
    const keep = sample.levels[0];
    await keepOnly(page, "sample", [keep]);
    const rowsOf = (pred) => Array.from({ length: n }, (_, i) => i).filter(pred);
    const afterSample = rowsOf((i) => sample.codes[i] === 0);
    let s = await probe(page);
    assert.equal(s.statusLine.shown, afterSample.length);
    assert.deepEqual(s.filters.active, [{ kind: "categorical", column: "sample", levels: [keep] }]);
    assert.equal((await chip(page, "sample").innerText()).trim(), `sample 1/${sample.levels.length}`);
    assert.equal(legendOf(s).reduce((a, i) => a + i.count, 0), afterSample.length);
    assert.match(await page.locator(".cnx-status").innerText(), new RegExp(`showing ${afterSample.length} of ${n} cells`));
    // a numeric one on top
    await choose(page, "Add a filter on a number", "nUMI");
    const meta = app.a.manifest.meta.find((c) => c.name === "nUMI");
    const buf = readFileSync(path.join(app.a.dir, meta.res.path));
    const umi = new Int32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
    const cut = [...umi].sort((a, b) => a - b)[Math.floor(n / 2)];
    await page.getByLabel("nUMI from").fill(String(cut));
    await page.getByLabel("nUMI from").press("Tab");
    await settled(page);
    const both = afterSample.filter((i) => umi[i] >= cut);
    s = await probe(page);
    assert.equal(s.statusLine.shown, both.length);
    assert.ok(both.length > 0 && both.length < afterSample.length);
    assert.deepEqual(s.filters.active[1], { kind: "numeric", column: "nUMI", min: cut, max: null });
    // the picture draws exactly these cells
    assert.deepEqual(await page.evaluate(() => window.__cnxProbe.drawnRows(0)), both);
    // removing both brings every cell back
    await page.getByRole("button", { name: "Remove the filter on nUMI" }).click();
    await (await menuOf(page, "sample")).locator("button", { hasText: "All" }).click();
    await page.keyboard.press("Escape");
    await settled(page);
    s = await probe(page);
    assert.equal(s.statusLine.shown, n);
    assert.deepEqual(s.filters.active, []);
    clean(page);
    await page.close();
  });

  test("a filter that keeps no level leaves an empty panel with the reason, and one level brings it back", async () => {
    const page = await open("a");
    await openSettings(page);
    const row = await menuOf(page, "cluster");
    await row.locator("button", { hasText: "None" }).click();
    await settled(page);
    let s = await probe(page);
    assert.equal(s.panels[0].state, "empty");
    assert.match(s.panels[0].reason, /No cells match these filters/);
    assert.equal(s.statusLine.shown, 0);
    assert.equal(s.panels[0].nVisible, 0);
    await row.locator(".cnx-chip-levels .cnx-check input").first().check();
    await settled(page);
    s = await probe(page);
    assert.equal(s.panels[0].state, "ready");
    assert.ok(s.statusLine.shown > 0);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-08 the card of a cell", () => {
  /** The pixel of a row on the canvas, from its coordinates and the camera. */
  async function pixelOf(page, row) {
    const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), row);
    const cam = (await probe(page)).panels[0].camera;
    const b = await canvasBox(page);
    return [b.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * b.w, b.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * b.h];
  }
  const card = (page) => page.evaluate(() => window.__cnxProbe.card());
  const names = () => gunzipSync(readFileSync(path.join(app.a.dir, app.a.manifest.cells.names.path))).toString("utf8").split("\n");

  test("hover shows the barcode and the colour value, a click keeps it and selects the cell, Close keeps the selection, Details has every column", async () => {
    const page = await open("a");
    const [x, y] = await pixelOf(page, 30);
    await page.mouse.move(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "hover" && window.__cnxProbe.card().title !== null);
    await shot(page, "hover");
    let c = await card(page);
    const row = c.row;
    assert.equal(c.title, names()[row]);
    const type = A.columns.cell_type;
    assert.equal(Object.keys(c.values)[0], "cell_type", "the colour column comes first");
    assert.equal(c.values.cell_type, type.levels[type.codes[row]]);
    assert.ok(Object.keys(c.values).length <= 6, "six columns at most");
    assert.equal((await page.locator(".cnx-cellcard-title").innerText()).startsWith("Cell: "), true);
    const requestsBefore = (await probe(page)).requests.length;
    await page.mouse.click(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "pinned");
    await shot(page, "pinned");
    let s = await probe(page);
    assert.deepEqual(s.selection.rows, [row]);
    // the pointer leaves for somewhere else: the pinned card stays
    const [x2, y2] = await pixelOf(page, (row + 100) % A.n);
    await page.mouse.move(x2, y2);
    await new Promise((r) => setTimeout(r, 300));
    assert.equal((await card(page)).row, row);
    await page.locator(".cnx-cellcard button", { hasText: "Close" }).click();
    c = await card(page);
    assert.equal(c.stage, "none");
    assert.deepEqual((await probe(page)).selection.rows, [row]);
    await page.mouse.click(x, y);
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "pinned");
    await page.locator(".cnx-cellcard button", { hasText: "Details" }).click();
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "detail");
    await shot(page, "detail");
    c = await card(page);
    assert.equal(c.details.Barcode, names()[c.row]);
    // the level of the missing values is written "NA" on the card
    for (const [name, col] of Object.entries(A.columns)) assert.equal(c.details[name], col.levels[col.codes[c.row]].replace(/^N\/A$/, "NA"), name);
    const derived = (await probe(page)).requests.slice(requestsBefore).filter((r) => r.kind === "derive");
    assert.deepEqual(derived, [], "the card asks R for nothing");
    const dialog = page.locator(".cnx-details-dialog");
    assert.ok(await dialog.locator(".cnx-details").first().isVisible());
    assert.deepEqual(await dialog.locator("h4").allTextContents(), ["Position", "Meta data"]);
    assert.equal(await page.locator(".cnx-cellcard").count(), 0, "the dialog takes the pinned card away");
    const at = await dialog.boundingBox();
    const frame = await canvasBox(page);
    assert.ok(Math.abs(at.x + at.width / 2 - (frame.x + frame.w / 2)) < 3, "in the middle of the picture");
    assert.equal(Math.round(at.width), 400);
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });
    s = await probe(page);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-10 the picture of the panel", () => {
  test("a PNG the size of the canvas, with the legend of the screen on it", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    await drag(page, [0.3, 0.3], [0.6, 0.6]);
    await settled(page);
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".cnx-tools button[aria-label=\"Download PNG\"]").click()]);
    assert.match(download.suggestedFilename(), /^projection-umap-\d{8}-\d{6}\.png$/);
    const bytes = readFileSync(await download.path());
    assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG");
    const canvas = await page.$eval(".cnx-canvas-frame canvas", (c) => ({ w: c.width, h: c.height }));
    assert.equal(bytes.readUInt32BE(16), canvas.w, "width of the picture");
    assert.equal(bytes.readUInt32BE(20), canvas.h, "height of the picture");
    const s = await probe(page);
    const out = await page.evaluate(() => window.__cnxProbe.lastExport());
    assert.equal(out.kind, "png");
    assert.equal(out.width, canvas.w);
    assert.equal(out.height, canvas.h);
    assert.deepEqual(out.legend.items, legendOf(s).map(({ label, color, count, hidden }) => ({ label, color, count, hidden })));
    assert.equal(out.legend.title, "cell_type");
    assert.match(out.note, /UMAP_1 .* to .*UMAP_2 .* to /);
    // the legend is on the picture: each colour of it, as a solid dot, in the corner where the box is
    const found = await page.evaluate(async ({ b64, colors }) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bmp = await createImageBitmap(blob);
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const x0 = bmp.width - 240;
      const data = g.getImageData(x0, 0, 240, 160).data;
      const want = colors.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
      const n = want.map(() => 0);
      for (let i = 0; i < data.length; i += 4) want.forEach((w, k) => { if (Math.abs(data[i] - w[0]) + Math.abs(data[i + 1] - w[1]) + Math.abs(data[i + 2] - w[2]) < 6 && data[i + 3] === 255) n[k]++; });
      return n;
    }, { b64: bytes.toString("base64"), colors: legendOf(s).map((i) => i.color) });
    for (const n of found) assert.ok(n >= 40, `a legend dot has ${n} solid pixels`);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-11 the table of the selected cells", () => {
  const names = () => gunzipSync(readFileSync(path.join(app.a.dir, app.a.manifest.cells.names.path))).toString("utf8").split("\n");
  /** CSV with the quotes R writes, as rows of fields. */
  const parseCsv = (text) =>
    text
      .trimEnd()
      .split("\n")
      .map((line) => [...line.matchAll(/"((?:[^"]|"")*)"|([^,]+)|(?<=,)(?=,|$)/g)].map((m) => (m[1] !== undefined ? m[1].replaceAll('""', '"') : (m[2] ?? ""))));

  for (const touch of [false, true]) {
    test(`selected plot downloads are reachable by ${touch ? "touch" : "keyboard"} without hovering`, async () => {
      const page = await open("a", touch);
      try {
        await useTool(page, "Box");
        await drag(page, [0.3, 0.3], [0.6, 0.6]);
        await settled(page);
        await page.mouse.move(0, 0);
        const tools = page.locator(".cnx-seltable-plot .cnx-chart-toolbar");
        const svg = tools.locator('[data-action="svg"]:enabled');
        await svg.waitFor();
        await tools.scrollIntoViewIfNeeded();
        assert.equal(await page.evaluate(() => matchMedia("(pointer: coarse)").matches), touch);
        if (!touch) {
          assert.equal(await tools.evaluate((el) => getComputedStyle(el).opacity), "0");
          await svg.focus();
          await page.keyboard.press("Tab");
          assert.ok(await tools.locator('[data-action="png"]').evaluate((el) => el.matches(":focus")));
        }
        await page.waitForFunction(() => getComputedStyle(document.querySelector(".cnx-seltable-plot .cnx-chart-toolbar")).opacity === "1", null, { timeout: 5000 });
        await shot(page, touch ? "plot-touch" : "plot-keyboard");
        clean(page);
      } finally {
        await page.close();
      }
    });
  }

  test("the selected rows include the added column and the panel exports as PNG", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    await drag(page, [0.3, 0.3], [0.6, 0.6]);
    await settled(page);
    const selected = (await probe(page)).selection;
    assert.ok(selected.n > 5);
    await shot(page, "selection");
    await page.locator(".cnx-seltable-collapsed button", { hasText: "Show table" }).click();
    await page.waitForFunction(() => window.__cnxProbe.table().open && !window.__cnxProbe.table().loading);
    let t = await page.evaluate(() => window.__cnxProbe.table());
    assert.equal(t.nRows, selected.visibleN);
    assert.deepEqual(t.columns[0], "@cell");
    const rows = selected.rows;
    assert.equal(rows.length, selected.n);
    const first = await page.evaluate(() => window.__cnxProbe.tableCells([0, 1, 2]));
    for (let r = 0; r < 3; r++) {
      assert.equal(first[r][0], names()[rows[r]]);
      t.columns.slice(1).forEach((c, k) => assert.equal(first[r][k + 1], A.columns[c].levels[A.columns[c].codes[rows[r]]], c));
    }
    // another column is read when it is chosen
    await page.locator(".cnx-seltable-buttons button", { hasText: "Column visibility" }).click();
    await shot(page, "table-columns");
    await page.locator(".cnx-popmenu-list button", { hasText: /^\s*phase\s*$/ }).click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.__cnxProbe.table().columns.includes("phase") && !window.__cnxProbe.table().loading);
    t = await page.evaluate(() => window.__cnxProbe.table());
    const at = t.columns.indexOf("phase");
    const cells = await page.evaluate(() => window.__cnxProbe.tableCells([0]));
    assert.equal(cells[0][at], A.columns.phase.levels[A.columns.phase.codes[rows[0]]]);
    // The PNG with the selection and table open.
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".cnx-tools button[aria-label=\"Download PNG\"]").click()]);
    assert.match(download.suggestedFilename(), /^projection-umap-\d{8}-\d{6}\.png$/);
    const bytes = readFileSync(await download.path());
    assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG");
    const canvas = await page.$eval(".cnx-canvas-frame canvas", (c) => ({ w: c.width, h: c.height }));
    assert.equal(bytes.readUInt32BE(16), canvas.w, "width of the picture");
    assert.equal(bytes.readUInt32BE(20), canvas.h, "height of the picture");
    const s = await probe(page);
    const out = await page.evaluate(() => window.__cnxProbe.lastExport());
    assert.equal(out.kind, "png");
    assert.equal(out.width, canvas.w);
    assert.equal(out.height, canvas.h);
    assert.deepEqual(out.legend.items, legendOf(s).map(({ label, color, count, hidden }) => ({ label, color, count, hidden })));
    assert.equal(out.legend.title, "cell_type");
    assert.match(out.note, /UMAP_1 .* to .*UMAP_2 .* to /);
    // the legend is on the picture: each colour of it, as a solid dot, in the corner where the box is
    const found = await page.evaluate(async ({ b64, colors }) => {
      const blob = await (await fetch(`data:image/png;base64,${b64}`)).blob();
      const bmp = await createImageBitmap(blob);
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const x0 = bmp.width - 240;
      const data = g.getImageData(x0, 0, 240, 160).data;
      const want = colors.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
      const n = want.map(() => 0);
      for (let i = 0; i < data.length; i += 4) want.forEach((w, k) => { if (Math.abs(data[i] - w[0]) + Math.abs(data[i + 1] - w[1]) + Math.abs(data[i + 2] - w[2]) < 6 && data[i + 3] === 255) n[k]++; });
      return n;
    }, { b64: bytes.toString("base64"), colors: legendOf(s).map((i) => i.color) });
    for (const n of found) assert.ok(n >= 40, `a legend dot has ${n} solid pixels`);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-11 the table of the selected cells", () => {
  const names = () => gunzipSync(readFileSync(path.join(app.a.dir, app.a.manifest.cells.names.path))).toString("utf8").split("\n");
  /** CSV with the quotes R writes, as rows of fields. */
  const parseCsv = (text) =>
    text
      .trimEnd()
      .split("\n")
      .map((line) => [...line.matchAll(/"((?:[^"]|"")*)"|([^,]+)|(?<=,)(?=,|$)/g)].map((m) => (m[1] !== undefined ? m[1].replaceAll('""', '"') : (m[2] ?? ""))));

  test("the rows are the selected cells, the cells are the files' values, and the CSV from R has the same rows and columns", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    await drag(page, [0.3, 0.3], [0.6, 0.6]);
    await settled(page);
    const selected = (await probe(page)).selection;
    assert.ok(selected.n > 5);
    await shot(page, "selected");
    const mover = page.getByRole("button", { name: "Move the composition card" });
    await mover.hover();
    const origin = await mover.boundingBox();
    await page.mouse.down();
    await page.mouse.move(origin.x + origin.width / 2 + 60, origin.y + origin.height / 2 - 30, { steps: 4 });
    await page.mouse.up();
    assert.ok((await mover.boundingBox()).x > origin.x + 50);
    assert.equal((await probe(page)).selection.n, selected.n);
    await shot(page, "composition-moved");
    const fold = page.locator(".cnx-compcard-fold");
    await fold.click();
    assert.equal(await fold.getAttribute("aria-expanded"), "false");
    await shot(page, "folded");
    await fold.click();
    await page.locator(".cnx-seltable-collapsed button", { hasText: "Show table" }).click();
    await page.waitForFunction(() => window.__cnxProbe.table().open && !window.__cnxProbe.table().loading);
    await page.locator(".cnx-seltable-grid").first().scrollIntoViewIfNeeded();
    await shot(page, "table");
    let t = await page.evaluate(() => window.__cnxProbe.table());
    assert.equal(t.nRows, selected.visibleN);
    assert.deepEqual(t.columns[0], "@cell");
    const rows = selected.rows;
    assert.equal(rows.length, selected.n);
    const first = await page.evaluate(() => window.__cnxProbe.tableCells([0, 1, 2]));
    for (let r = 0; r < 3; r++) {
      assert.equal(first[r][0], names()[rows[r]]);
      t.columns.slice(1).forEach((c, k) => assert.equal(first[r][k + 1], A.columns[c].levels[A.columns[c].codes[rows[r]]], c));
    }
    // another column is read when it is chosen
    await page.locator(".cnx-seltable-buttons button", { hasText: "Column visibility" }).click();
    await page.locator(".cnx-popmenu-list button", { hasText: /^\s*phase\s*$/ }).click();
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.__cnxProbe.table().columns.includes("phase") && !window.__cnxProbe.table().loading);
    t = await page.evaluate(() => window.__cnxProbe.table());
    const at = t.columns.indexOf("phase");
    const cells = await page.evaluate(() => window.__cnxProbe.tableCells([0]));
    assert.equal(cells[0][at], A.columns.phase.levels[A.columns.phase.codes[rows[0]]]);
    // the file R makes
    const save = async (format) => {
      await page.locator(".cnx-seltable-buttons button", { hasText: "Download" }).click();
      await shot(page, "table-download");
      await page.locator(".cnx-popmenu-list button", { hasText: format }).click();
    };
    const [download] = await Promise.all([page.waitForEvent("download"), save("CSV")]);
    assert.match(download.suggestedFilename(), /^selection_\d+_cells\.csv$/);
    const lines = parseCsv(readFileSync(await download.path(), "utf8"));
    assert.deepEqual(lines[0], t.columns.map((c) => (c === "@cell" ? "barcode" : c)));
    assert.equal(lines.length - 1, selected.n, "one row per selected cell");
    lines.slice(1).forEach((line, i) => {
      assert.equal(line[0], names()[rows[i]]);
      t.columns.slice(1).forEach((c, k) => assert.equal(line[k + 1], A.columns[c].levels[A.columns[c].codes[rows[i]]], `${c} of row ${rows[i]}`));
    });
    const out = await page.evaluate(() => window.__cnxProbe.lastExport());
    assert.equal(out.kind, "csv");
    assert.equal(out.nRows, selected.n);
    assert.deepEqual(out.columns, t.columns);
    // Excel: a zip with the same number of rows
    const [book] = await Promise.all([page.waitForEvent("download", { timeout: 90000 }), save("Excel")]);
    assert.match(book.suggestedFilename(), /\.xlsx$/);
    const bytes = readFileSync(await book.path());
    assert.equal(bytes.subarray(0, 2).toString("latin1"), "PK");
    assert.equal((await page.evaluate(() => window.__cnxProbe.lastExport())).kind, "xlsx");
    assert.deepEqual((await probe(page)).requests.filter((r) => r.kind === "derive" && !r.ok), []);
    clean(page);
    await page.close();
  });

  test("clearing the selection takes the table away (PRJ-007)", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    await drag(page, [0.2, 0.2], [0.8, 0.8]);
    await settled(page);
    await page.locator(".cnx-seltable-collapsed button", { hasText: "Show table" }).click();
    await page.waitForFunction(() => window.__cnxProbe.table().open);
    const all = (await page.evaluate(() => window.__cnxProbe.table())).nRows;
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await page.waitForFunction(() => window.__cnxProbe.table().nRows === 0);
    assert.equal(await page.locator(".cnx-seltable").count(), 0, "no selection, no table");
    assert.ok(all > 0);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-12 the settings drawer", () => {
  test("holds appearance, data and filters; leaves the page behind free; Escape closes it; it moves by its handle", async () => {
    const page = await open("a");
    await page.setViewportSize({ width: 1500, height: 720 });
    await page.locator(".cnx-settings-button").click();
    const drawer = page.locator(".cnx-drawer[aria-label=Settings]");
    await drawer.waitFor();
    const filterSelect = drawer.locator(".cnx-select-button").first();
    assert.equal((await filterSelect.boundingBox()).height, 42);
    await shot(page, "drawer");
    await settled(page);
    // on a wide window the picture keeps its place to the left of the drawer
    const edge = await drawer.boundingBox();
    const under = await canvasBox(page);
    assert.ok(under.x + under.w <= edge.x + 1, `the picture reaches ${under.x + under.w}, the drawer starts at ${edge.x}`);
    for (const title of ["Appearance", "Data", "Group filters"]) assert.equal(await drawer.locator(".cnx-section h4", { hasText: title }).count(), 1, title);
    // the explanation of a section is behind its info button
    assert.equal(await page.locator("dialog[open]").count(), 0);
    await page.locator("button[aria-label='About Data']").click();
    await page.locator("dialog[open]").waitFor();
    assert.equal(await page.locator("dialog[open]").isVisible(), true);
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({ state: "detached" });
    // a control of the drawer works
    const before = (await probe(page)).statusLine.shown;
    await page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Show % of cells" }) }).locator("input").fill("50");
    await settled(page);
    assert.ok((await probe(page)).statusLine.shown < before);
    // the drawer is not modal on a wide window: the picture behind takes the drag and the drawer stays
    assert.equal(await page.locator(".cnx-drawer-scrim").count(), 0, "no scrim on a wide window");
    await useTool(page, "Box");
    const box = await canvasBox(page);
    await page.mouse.move(box.x + box.w * 0.15, box.y + box.h * 0.3);
    await page.mouse.down();
    await page.mouse.move(box.x + box.w * 0.35, box.y + box.h * 0.5, { steps: 4 });
    await page.mouse.up();
    await settled(page);
    assert.ok((await probe(page)).selection.n > 0, "a drag on the picture selects with the drawer open");
    assert.equal(await drawer.isVisible(), true);
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    // it moves sideways by its handle, and keeps its place for the next time
    const right = () => drawer.evaluate((el) => el.getBoundingClientRect().right);
    const handle = drawer.locator(".cnx-drawer-handle");
    const start = await right();
    await handle.focus();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    assert.equal(Math.round(start - (await right())), 48, "two arrow presses move it 2 x 24 px");
    const moved = await right();
    await shot(page, "drawer-moved");
    await page.keyboard.press("Escape");
    await drawer.waitFor({ state: "detached" });
    await page.locator(".cnx-settings-button").click();
    await drawer.waitFor();
    assert.equal(Math.round(await right()), Math.round(moved), "the place is kept");
    const hb = await handle.boundingBox();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2 + 30, hb.y + hb.height / 2, { steps: 5 });
    await page.mouse.up();
    assert.ok((await right()) > moved + 20, "dragging the handle to the right moves it back");
    await handle.focus();
    await page.keyboard.press("Home");
    assert.equal(Math.round(await drawer.evaluate((el) => el.getBoundingClientRect().left)), 0, "Home puts it at the left edge");
    await page.keyboard.press("End");
    assert.equal(Math.round(await right()), await page.evaluate(() => document.documentElement.clientWidth), "End puts it back at the right edge");
    // on a narrow screen it fills the page
    await page.setViewportSize({ width: 600, height: 720 });
    const w = await drawer.evaluate((el) => el.getBoundingClientRect().width);
    assert.equal(Math.round(w), 600);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal((await filterSelect.boundingBox()).height, 42);
    assert.equal(await drawer.evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    await shot(page, "drawer-narrow");
    await drawer.locator("button[aria-label=Close]").click();
    await drawer.waitFor({ state: "detached" });
    // the share of cells survives the closing
    assert.ok((await probe(page)).statusLine.shown < before);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-13 the colours of the levels", () => {
  const goTo = async (page, label) => {
    await page.locator(".cnx-sidebar nav button", { hasText: new RegExp(`^\\s*${label}\\s*$`) }).click();
  };
  const legendColors = async (page) => {
    await page.waitForFunction(() => window.__cnxProbe.page() === "projection" && window.__cnxProbe.legend().length > 0);
    return legendOf(await probe(page)).map((i) => i.color.toLowerCase());
  };

  test("a colour chosen on the Colour management page is the colour of the level on the Projection page, and nothing is read for it", async () => {
    const page = await open("a");
    const first = await legendColors(page);
    await goTo(page, "Colour management");
    const box = page.locator('.cnx-colour-column[data-column="cell_type"]');
    await box.waitFor();
    const requestsBefore = (await probe(page)).requests.length;
    const target = "#123456";
    await box.locator(".cnx-color-button").first().click();
    await box.locator(".cnx-color-pop input[type=text]").fill(target);
    await box.locator(".cnx-color-pop input[type=text]").press("Tab");
    assert.deepEqual((await probe(page)).requests.slice(requestsBefore), [], "a colour change asks for nothing");
    await goTo(page, "Projection");
    const changed = await legendColors(page);
    assert.equal(changed[0], target);
    assert.deepEqual(changed.slice(1), first.slice(1));
    // another page opened later still has it, and Reset brings the data set's colours back
    await goTo(page, "Colour management");
    await box.waitFor();
    await box.locator("button", { hasText: "Reset cell_type" }).click();
    await goTo(page, "Projection");
    assert.deepEqual(await legendColors(page), first);
    clean(page);
    await page.close();
  });
});

describe("PRJ-C-14 Split by, the labels of the groups, the border and square pictures", () => {
  const sw = (page, label) => page.locator(`.cnx-switch[data-switch="${label}"] input`);
  /** The camera of every panel, as text. */
  const cameras = async (page) => (await probe(page)).panels.map((p) => JSON.stringify(p.camera));
  const zoomIn = (page) => useTool(page, "Zoom in");

  test("one panel for each level of the column, the same cells, a legend of all of them, Sync zoom, and back to one picture", async () => {
    const page = await open("a");
    const sample = A.columns.sample;
    await page.locator(".cnx-preferences [data-switch='GPU acceleration'] input").uncheck();
    await settled(page);
    await useTool(page, "Box");
    await drag(page, [0.3, 0.3], [0.7, 0.7]);
    await settled(page);
    const picked = (await probe(page)).selection;
    assert.ok(picked.n > 0);
    // a three-dimensional projection has no Split by; the first one is two-dimensional
    await choose(page, "Split by", "sample");
    const local = page.locator(".cnx-controls [data-switch='Show all panels'] input");
    const global = page.locator(".cnx-preferences [data-switch='Show all panels'] input");
    await local.check();
    assert.equal(await global.isChecked(), true);
    await global.uncheck();
    await page.waitForFunction((input) => !input.checked, await local.elementHandle());
    assert.equal(await local.isChecked(), false);
    await global.check();
    await page.waitForFunction((input) => input.checked, await local.elementHandle());
    assert.equal(await local.isChecked(), true);
    await page.waitForFunction((k) => window.__cnxProbe.panels().length === k, sample.levels.length);
    await settled(page, 600);
    let s = await probe(page);
    assert.deepEqual(await page.locator(".cnx-legend-groups:visible .cnx-legend-group").allTextContents().then((items) => items.map((item) => item.trim())), sample.levels);
    await shot(page, "split");
    // each panel holds every cell and draws the cells of its own level
    assert.deepEqual(s.panels.map((p) => p.nPoints), sample.levels.map(() => A.n));
    assert.deepEqual(s.panels.map((p) => p.nVisible), sample.counts);
    assert.deepEqual(s.panels.map((p) => p.label), sample.levels);
    // the legend counts the cells of every panel together, and the selection came along
    assert.deepEqual(countsOf(legendOf(s)), expectedLegend(A, s.panels[0].colorBy.column));
    assert.deepEqual(s.selection.rows, picked.rows);
    // Sync zoom is on: one zoom moves every panel; off, only the one that is zoomed
    const before = await cameras(page);
    await zoomIn(page);
    await settled(page);
    const synced = await cameras(page);
    assert.ok(synced.every((c, i) => c !== before[i]), "every panel zoomed");
    assert.equal(new Set(synced).size, 1, "to the same view");
    await sw(page, "Sync zoom").uncheck();
    await zoomIn(page);
    await settled(page);
    const apart = await cameras(page);
    assert.notEqual(apart[0], synced[0]);
    assert.deepEqual(apart.slice(1), synced.slice(1));
    // Columns
    await choose(page, "Columns", "1");
    await settled(page);
    assert.equal(await page.evaluate(() => window.__cnxProbe.controls().columns), 1);
    // back to one picture with what the split had
    await choose(page, "Split by", "None");
    await page.waitForFunction(() => window.__cnxProbe.panels().length === 1);
    await settled(page, 600);
    s = await probe(page);
    assert.deepEqual(s.selection.rows, picked.rows);
    assert.equal(s.panels[0].nVisible, A.n);
    clean(page);
    await page.close();
  });

  test("Group labels: the name of every level on the picture, none when the switch is off", async () => {
    const page = await open("a");
    const levels = A.columns.cell_type.levels;
    await openSettings(page);
    // the sample says the author wants them, so they are there before anything is switched
    assert.equal(await sw(page, "Group labels").isChecked(), true);
    await sw(page, "Group labels").uncheck();
    assert.equal(await page.locator(".cnx-group-labels").count(), 0);
    await sw(page, "Group labels").check();
    await page.waitForSelector(".cnx-group-labels text");
    assert.deepEqual((await page.locator(".cnx-group-labels text").allTextContents()).sort(), [...levels].sort());
    // every label is inside the picture, and takes no pointer
    const box = await canvasBox(page);
    for (const t of await page.locator(".cnx-group-labels text").all()) {
      const r = await t.boundingBox();
      assert.ok(r.x >= box.x - 1 && r.x + r.width <= box.x + box.w + 1 && r.y >= box.y - 1 && r.y + r.height <= box.y + box.h + 1, "inside");
    }
    assert.equal(await page.$eval(".cnx-group-labels", (e) => getComputedStyle(e).pointerEvents), "none");
    await sw(page, "Group labels").uncheck();
    assert.equal(await page.locator(".cnx-group-labels").count(), 0);
    clean(page);
    await page.close();
  });

  test("Keep plots square makes the picture as wide as it is high; Draw border draws the cells again", async () => {
    const page = await open("a");
    await openSettings(page);
    const before = (await probe(page)).panels[0].drawCount;
    await sw(page, "Draw border around cells").check();
    await settled(page);
    assert.ok((await probe(page)).panels[0].drawCount > before, "the panel was drawn again with the ring");
    await page.keyboard.press("Escape");
    const shape = page.getByRole("group", { name: "Panel shape" });
    await shape.getByRole("button", { name: "Square" }).click();
    await settled(page);
    const b = await canvasBox(page);
    assert.ok(Math.abs(b.w - b.h) <= 1, `${b.w} by ${b.h}`);
    await shape.getByRole("button", { name: "Wide" }).click();
    await settled(page);
    const free = await canvasBox(page);
    assert.ok(Math.abs(free.w - free.h) > 1);
    clean(page);
    await page.close();
  });
});
