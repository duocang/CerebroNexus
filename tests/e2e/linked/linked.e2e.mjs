// Behaviour contracts of the Linked views page on the tiny sample (docs/rebuild/contracts.md): LNK-C-02 to LNK-C-08,
// CT-11, CT-13, CT-22 and the shared link (L-04) and leaving the page (L-05). The sample has three projections (umap,
// pca in 3-D, tsne) and two sections of 150 cells each. Screenshots go to $CNX_E2E_SHOTS (default: catch/rebuild/l).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { chipBox } from "../spatial/chips.mjs";
import { canvasBox, choose, closeSettings, openSettings, reference, settled, startApp, startBrowser, useTool } from "../projection/harness.mjs";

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

const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/l";
mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => page.screenshot({ path: path.join(SHOTS, `${name}.png`) });

const u32 = (file) => {
  const b = readFileSync(file);
  return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const i32 = (file) => {
  const b = readFileSync(file);
  return new Int32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const section = (id) => ({ rows: u32(path.join(app.a.dir, "spatial", id, "rows.u32")) });
const quantile7 = (sorted, p) => {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[Math.min(sorted.length - 1, lo + 1)] ?? sorted[lo]) - sorted[lo]);
};

async function open(extra = "", width = 1300, height = 900) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.url}?page=linked_views&dataset=a${extra}`, { waitUntil: "networkidle" });
  await settled(page, 600);
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { panels: p.panels(), controls: p.controls(), selection: p.selection(), requests: p.requests(), errors: p.errors(), legend: p.legend(), summary: p.summary(), filters: p.filters(), exported: p.lastExport(), page: p.page() };
  });
const clean = (page) => assert.deepEqual(page.problems, []);
const panelBox = (page, key) => chipBox(page, key);

async function choosePanels(page, names) {
  for (const [name, on] of names) {
    const box = await panelBox(page, name);
    if ((await box.isChecked()) !== on) await box.click();
  }
  await settled(page, 700);
}

/** "Enlarge" on the head of the panel with this title; with `null`, "Back to overview". */
async function enlarge(page, title) {
  if (title === null) await page.locator("[data-action=overview]").click();
  else await page.locator(".cnx-lk-pane", { has: page.locator(".cnx-lk-pane-title", { hasText: title }) }).locator(".cnx-lk-pane-enlarge").click();
}

/** The colour range is in the Data part of the Settings drawer. */
async function colourRange(page, label) {
  await openSettings(page);
  await choose(page, "Colour range", label);
  await closeSettings(page);
}

/** Share, then "Download JSON" in the dialog; the dialog is closed again. */
async function downloadJson(page) {
  await page.locator(".cnx-share-button").click();
  const wait = page.waitForEvent("download");
  await page.locator("dialog button", { hasText: "Download JSON" }).click();
  const d = await wait;
  await page.keyboard.press("Escape");
  return d;
}

/** A rectangle of a panel, as fractions of that panel, in page pixels. */
async function inPanel(page, k, [fx0, fy0], [fx1, fy1]) {
  const s = await state(page);
  const r = s.controls.rects[k];
  const b = await canvasBox(page);
  return [
    [b.x + r.x + r.width * fx0, b.y + r.y + r.height * fy0],
    [b.x + r.x + r.width * fx1, b.y + r.y + r.height * fy1],
  ];
}

async function lassoIn(page, k, a, b) {
  const [[x0, y0], [x1, y1]] = await inPanel(page, k, a, b);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  for (const [x, y] of [[x1, y0], [x1, y1], [x0, y1], [x0, y0 + 1]]) await page.mouse.move(x, y, { steps: 6 });
  await page.mouse.up();
}

async function boxIn(page, k, a, b) {
  const [[x0, y0], [x1, y1]] = await inPanel(page, k, a, b);
  await page.mouse.move(x0, y0);
  await page.mouse.down();
  await page.mouse.move(x1, y1, { steps: 8 });
  await page.mouse.up();
}

/** The cells of a flat, identity projection panel inside a rectangle of its pixels; `edge` are those within `slop` pixels of it. */
function cellsIn(ref, name, s, k, [fx0, fy0], [fx1, fy1], slop = 3) {
  const r = s.controls.rects[k];
  const cam = s.panels[k].camera;
  const xyz = ref.proj[name].xyz;
  const inside = new Set();
  const edge = new Set();
  const [px0, py0, px1, py1] = [r.width * fx0, r.height * fy0, r.width * fx1, r.height * fy1];
  for (let i = 0; i < ref.n; i++) {
    const px = ((xyz[i * 2] - cam.x0) / (cam.x1 - cam.x0)) * r.width;
    const py = ((cam.y1 - xyz[i * 2 + 1]) / (cam.y1 - cam.y0)) * r.height;
    if (px >= px0 - slop && px <= px1 + slop && py >= py0 - slop && py <= py1 + slop) (px >= px0 + slop && px <= px1 - slop && py >= py0 + slop && py <= py1 - slop ? inside : edge).add(i);
  }
  return { inside, edge };
}

const A = () => reference(app.a);

/** The graphics here are software (SwiftShader), which draws two panels at most (LNK-006); "show all" lifts that. */
async function showAll(page) {
  await openSettings(page);
  await page.locator(".cnx-drawer .cnx-switch[data-switch^='Show all panels'] input").check();
  await closeSettings(page);
  await settled(page, 700);
}

describe("LNK-C-02 several panels, projections and sections", () => {
  test("two projections (one 3-D) and two sections: four panels, each with its cells, the 3-D one marked", async () => {
    const page = await open();
    let s = await state(page);
    assert.deepEqual(s.panels.map((p) => p.space), ["projection:000", "section:000"]);
    // without graphics hardware only two panels are drawn, and the page says so (LNK-C-09)
    await choosePanels(page, [["pca (3-D)", true], ["s_b", true]]);
    s = await state(page);
    assert.equal(s.panels.length, 2);
    assert.equal(s.controls.panels.length, 4);
    assert.match(s.controls.notice, /showing 2 panels at a time/);
    await showAll(page);
    s = await state(page);
    assert.equal(s.panels.length, 4);
    assert.deepEqual(s.panels.map((p) => p.space).sort(), ["projection:000", "projection:001", "section:000", "section:001"]);
    const n = A().n;
    for (const p of s.panels) assert.equal(p.nPoints, p.space.startsWith("projection") ? n : 150, p.space);
    assert.ok(s.panels.every((p) => p.state === "ready"));
    assert.equal(await (await chipBox(page, "pca (3-D)")).count(), 1);
    // the 3-D panel has its rotation in the camera, the flat ones do not
    assert.ok(s.panels.find((p) => p.space === "projection:001").camera.rot !== undefined);
    assert.equal(s.panels.find((p) => p.space === "projection:000").camera.rot, undefined);
    // the colour is one for all
    assert.equal(new Set(s.panels.map((p) => JSON.stringify(p.colorBy))).size, 1);
    await shot(page, "lnk-c-02-four-panels");
    clean(page);
    await page.close();
  });
});

describe("LNK-C-03 one selection, every panel", () => {
  test("a lasso in a projection marks the same cells in all the panels in the same frame, with no request, and not in the 3-D panel by lasso", async () => {
    const page = await open();
    await choosePanels(page, [["pca (3-D)", true], ["s_b", true]]);
    await showAll(page);
    let s = await state(page);
    const k = s.panels.findIndex((p) => p.space === "projection:000");
    const asked = s.requests.length;
    // watch every animation frame in the page: when a selection first exists, all the panels already agree with it
    await page.evaluate(() => {
      window.__frames = [];
      const tick = () => {
        const p = window.__cnxProbe;
        const sel = p.selection().n;
        window.__frames.push({ sel, counts: p.panels().map((q) => q.nSelected) });
        window.__watch = requestAnimationFrame(tick);
      };
      tick();
    });
    await lassoIn(page, k, [0.2, 0.2], [0.8, 0.7]);
    await page.waitForFunction(() => window.__cnxProbe.selection().n > 0);
    await new Promise((r) => setTimeout(r, 200));
    const frames = await page.evaluate(() => {
      cancelAnimationFrame(window.__watch);
      return window.__frames;
    });
    s = await state(page);
    assert.ok(s.selection.n > 0);
    const rows = new Set(s.selection.rows);
    const ref = A();
    const want = cellsIn(ref, "umap", s, k, [0.2, 0.2], [0.8, 0.7]);
    for (const r of want.inside) assert.ok(rows.has(r), `cell ${r} is inside the lasso`);
    for (const r of rows) assert.ok(want.inside.has(r) || want.edge.has(r), `cell ${r} is in the selection`);
    // every panel counts the selected cells that it has a point for
    const secRows = { "section:000": new Set(section("000").rows), "section:001": new Set(section("001").rows) };
    s.panels.forEach((p, i) => {
      const expected = p.space.startsWith("projection") ? rows.size : [...rows].filter((r) => secRows[p.space].has(r)).length;
      assert.equal(p.nSelected, expected, p.space);
      assert.equal(s.summary.coverage[i], expected, `coverage of ${p.space}`);
    });
    assert.ok(s.panels.some((p) => p.space.startsWith("section") && p.nSelected < rows.size), "a section has fewer of the cells");
    // the first frame with a selection has the counts of every panel: no frame in which the others lag
    const first = frames.find((f) => f.sel > 0);
    assert.deepEqual(first.counts, s.panels.map((p) => p.nSelected));
    // the one thing a selection reads is the barcodes of its cells, a static file, so that "Save view" can list them (CT-11)
    const extra = s.requests.slice(asked);
    assert.ok(extra.every((r) => r.kind === "text" && r.url.endsWith("cells/names.txt.gz")), `a selection asks for nothing else: ${JSON.stringify(extra.map((r) => [r.kind, r.url]))}`);
    assert.ok(extra.length <= 1);
    assert.ok(!s.requests.some((r) => r.kind === "derive"));
    assert.equal(s.selection.source, "umap");
    const card = page.locator(".cnx-compcard");
    await card.getByRole("button", { name: "Hide the composition" }).click();
    assert.equal(await card.locator("li").count(), 0);
    await card.getByRole("button", { name: "Show the composition" }).click();
    assert.ok(await card.locator("li").count() > 0);
    const origin = await card.boundingBox();
    await card.getByRole("button", { name: "Move the composition card" }).press("ArrowRight");
    assert.ok((await card.boundingBox()).x > origin.x);
    await shot(page, "lnk-c-03-selection");
    // the 3-D panel rotates under the same gesture instead of selecting
    const k3 = s.panels.findIndex((p) => p.space === "projection:001");
    const before = s.panels[k3].camera.rot;
    // below the bar of tools, which lies on the top of the panel: the Trekker insights under the canvas make the panels lower
    await lassoIn(page, k3, [0.3, 0.5], [0.7, 0.8]);
    await new Promise((r) => setTimeout(r, 300));
    const after2 = await state(page);
    assert.deepEqual(after2.selection.rows, s.selection.rows, "the selection did not change");
    assert.notDeepEqual(after2.panels[k3].camera.rot, before, "the panel rotated");
    clean(page);
    await page.close();
  });
});

describe("LNK-C-04 enlarge and back", () => {
  test("the others become a strip that still follows the selection; the rows do not change", async () => {
    const page = await open();
    await choosePanels(page, [["s_b", true]]);
    await showAll(page);
    await lassoIn(page, 0, [0.2, 0.2], [0.8, 0.7]);
    await page.waitForFunction(() => window.__cnxProbe.selection().n > 0);
    let s = await state(page);
    const rows0 = s.selection.rows;
    await enlarge(page, "s_a");
    await settled(page, 700);
    s = await state(page);
    assert.equal(s.controls.enlarged, "section:000");
    const thumbs = s.controls.rects.filter((r) => r.thumb);
    assert.equal(thumbs.length, 2);
    assert.ok(thumbs.every((r) => r.width === 96 && r.height === 96));
    assert.deepEqual(s.selection.rows, rows0);
    await shot(page, "lnk-c-04-enlarged");
    // a new selection in the enlarged panel: the small ones follow at once
    await useTool(page, "Box");
    const big = s.controls.rects.findIndex((r) => !r.thumb);
    await boxIn(page, big, [0.2, 0.2], [0.7, 0.7]);
    await page.waitForFunction((r) => JSON.stringify(window.__cnxProbe.selection().rows) !== r, JSON.stringify(rows0));
    s = await state(page);
    const rows1 = s.selection.rows;
    const umap = s.panels.findIndex((p) => p.space === "projection:000");
    assert.equal(s.panels[umap].nSelected, rows1.length, "the thumbnail of the projection follows");
    assert.equal(s.selection.source, "s_a");
    // back to the overview
    await enlarge(page, null);
    await settled(page, 700);
    s = await state(page);
    assert.equal(s.controls.enlarged, null);
    assert.equal(s.controls.rects.filter((r) => r.thumb).length, 0);
    assert.deepEqual(s.selection.rows, rows1);
    clean(page);
    await page.close();
  });

  test("a click on a small panel enlarges it", async () => {
    const page = await open();
    await enlarge(page, "umap");
    await settled(page, 500);
    let s = await state(page);
    const t = s.controls.rects.findIndex((r) => r.thumb);
    const [[x, y]] = await inPanel(page, t, [0.5, 0.5], [0.5, 0.5]);
    await page.mouse.click(x, y);
    await settled(page, 500);
    s = await state(page);
    assert.equal(s.controls.enlarged, "section:000");
    clean(page);
    await page.close();
  });
});

describe("LNK-C-05 the colour range", () => {
  test("1-99%, 2-98%, 5-95% and the full range are the quantiles of the column, the bar marks the ends, and nothing is requested", async () => {
    const page = await open();
    await choose(page, "Colour by", "nUMI");
    await settled(page, 700);
    const values = Array.from(i32(path.join(app.a.dir, app.a.manifest.meta.find((c) => c.name === "nUMI").res.path)));
    const sorted = [...values].sort((a, b) => a - b);
    let s = await state(page);
    const asked = s.requests.length;
    for (const [label, clip] of [["1-99%", 0.01], ["2-98%", 0.02], ["5-95%", 0.05], ["Full range", 0]]) {
      await colourRange(page, label);
      await settled(page, 400);
      s = await state(page);
      const want = clip === 0 ? [sorted[0], sorted[sorted.length - 1]] : [quantile7(sorted, clip), quantile7(sorted, 1 - clip)];
      for (const p of s.panels) {
        assert.ok(Math.abs(p.color.range[0] - want[0]) < 1e-3 * Math.max(1, Math.abs(want[0])), `${label}: low ${p.color.range[0]} against ${want[0]}`);
        assert.ok(Math.abs(p.color.range[1] - want[1]) < 1e-3 * Math.max(1, Math.abs(want[1])), `${label}: high ${p.color.range[1]} against ${want[1]}`);
        assert.equal(p.color.clip, clip);
      }
      const bar = s.legend[0].bar;
      assert.equal(bar.clipped, clip !== 0);
      const text = await page.locator(".cnx-lk-cbar .cnx-colorbar").innerText();
      assert.equal(text.includes("≤"), clip !== 0, text);
      assert.equal(text.includes("≥"), clip !== 0, text);
      if (clip === 0.01) await shot(page, "lnk-c-05-clip-1-99");
    }
    assert.equal(s.requests.length, asked, "changing the range asks for nothing");
    clean(page);
    await page.close();
  });

  test("a gene colours every panel on one range, the zeros counted; clearing the gene goes back", async () => {
    const page = await open();
    await choose(page, "Colour by", "Gene expression");
    await page.locator("#cnx-gene-input").fill("G001");
    await page.locator("#cnx-gene-input").press("Enter");
    await settled(page, 800);
    const s = await state(page);
    assert.equal(s.controls.gene, "G001");
    assert.ok(s.panels.every((p) => p.colorBy.kind === "gene" && p.color !== undefined));
    assert.equal(new Set(s.panels.map((p) => JSON.stringify(p.color.range))).size, 1);
    assert.ok(s.panels[0].color.range[0] >= 0 && s.panels[0].color.range[1] > s.panels[0].color.range[0]);
    assert.deepEqual(s.errors, []);
    await shot(page, "lnk-c-05-gene");
    clean(page);
    await page.close();
  });
});

describe("LNK-C-06 the cell under the pointer in every panel", () => {
  test("the same cell is marked in the other panels, and not when the switch is off", async () => {
    const page = await open();
    const ref = A();
    let s = await state(page);
    const cam = s.panels[0].camera;
    // a cell that the section has, so that there is something to mark there
    const row = section("000").rows[10];
    const xy = ref.proj.umap.xyz;
    const r = s.controls.rects[0];
    const b = await canvasBox(page);
    const px = b.x + r.x + ((xy[row * 2] - cam.x0) / (cam.x1 - cam.x0)) * r.width;
    const py = b.y + r.y + ((cam.y1 - xy[row * 2 + 1]) / (cam.y1 - cam.y0)) * r.height;
    await page.mouse.move(px - 40, py - 40);
    await page.mouse.move(px, py, { steps: 4 });
    await page.waitForFunction(() => window.__cnxProbe.panels()[1].overlays.highlight.length > 0);
    s = await state(page);
    assert.deepEqual(s.panels[1].overlays.highlight, [row]);
    assert.deepEqual(s.panels[0].overlays.highlight, [], "the panel the pointer is in marks nothing of its own");
    await shot(page, "lnk-c-06-highlight");
    await page.mouse.move(px + 200, py + 200);
    await page.locator(".cnx-switch[data-switch='Cross-view highlight'] input").click();
    await page.mouse.move(px, py, { steps: 4 });
    await new Promise((r2) => setTimeout(r2, 400));
    s = await state(page);
    assert.equal(s.controls.crossHighlight, false);
    assert.deepEqual(s.panels[1].overlays.highlight, []);
    clean(page);
    await page.close();
  });
});

describe("LNK-C-07 focus on the selection", () => {
  test("every flat panel is zoomed to its selected cells; again, back; clearing the selection also goes back", async () => {
    const page = await open();
    await useTool(page, "Box");
    await boxIn(page, 0, [0.3, 0.3], [0.6, 0.6]);
    await page.waitForFunction(() => window.__cnxProbe.selection().n > 0);
    let s = await state(page);
    const before = s.panels.map((p) => p.camera);
    const rows = new Set(s.selection.rows);
    await page.locator(".cnx-selection-bar button", { hasText: "Focus" }).click();
    await settled(page, 500);
    s = await state(page);
    assert.equal(s.controls.focused, true);
    const ref = A();
    const xy = ref.proj.umap.xyz;
    const cam = s.panels[0].camera;
    // the selected cells of the projection are all inside the window and fill most of it
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const r of rows) {
      x0 = Math.min(x0, xy[r * 2]);
      x1 = Math.max(x1, xy[r * 2]);
      y0 = Math.min(y0, xy[r * 2 + 1]);
      y1 = Math.max(y1, xy[r * 2 + 1]);
    }
    assert.ok(cam.x0 <= x0 && cam.x1 >= x1 && cam.y0 <= y0 && cam.y1 >= y1, JSON.stringify({ cam, x0, x1, y0, y1 }));
    assert.ok((x1 - x0) / (cam.x1 - cam.x0) > 0.6 || (y1 - y0) / (cam.y1 - cam.y0) > 0.6, "the cells fill the panel");
    await shot(page, "lnk-c-07-focused");
    await page.locator(".cnx-selection-bar button", { hasText: "Focus" }).click();
    await settled(page, 500);
    s = await state(page);
    assert.equal(s.controls.focused, false);
    assert.deepEqual(s.panels.map((p) => p.camera), before);
    await page.locator(".cnx-selection-bar button", { hasText: "Focus" }).click();
    await settled(page, 500);
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await settled(page, 500);
    s = await state(page);
    assert.deepEqual(s.panels.map((p) => p.camera), before);
    assert.equal(s.selection.n, 0);
    clean(page);
    await page.close();
  });
});

describe("LNK-C-08, CT-11, CT-22 save and load the view", () => {
  async function download(page) {
    const d = await downloadJson(page);
    const file = path.join(process.env.CNX_E2E_TMP ?? ".", `view-${Date.now()}.json`);
    await d.saveAs(file);
    return { file, name: d.suggestedFilename() };
  }
  const waitFor = (page, fn, arg) => page.waitForFunction(fn, arg, { timeout: 20_000 });

  test("the button waits for the names of the selected cells, then the file lists real barcodes and loads back as it was", async () => {
    const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    page.problems = [];
    page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
    await page.route("**/cells/names.txt.gz", async (route) => {
      await new Promise((r) => setTimeout(r, 2500));
      await route.continue();
    });
    await page.goto(`${app.url}?page=linked_views&dataset=a`, { waitUntil: "networkidle" });
    await settled(page, 600);
    await choosePanels(page, [["pca (3-D)", true]]);
    await showAll(page);
    await choose(page, "Colour by", "nUMI");
    await colourRange(page, "5-95%");
    await useTool(page, "Box");
    await boxIn(page, 0, [0.2, 0.2], [0.7, 0.7]);
    await waitFor(page, () => window.__cnxProbe.selection().n > 0);
    const save = page.locator(".cnx-share-button");
    assert.equal(await save.isDisabled(), true, "disabled while the names are on their way");
    assert.match(await page.locator("[data-view-wait]").innerText(), /names of the selected cells/);
    await waitFor(page, () => !document.querySelector(".cnx-share-button").disabled);
    const saved = await download(page);
    const s = await state(page);
    assert.equal(s.exported.kind, "json");
    const doc = JSON.parse(s.exported.json);
    assert.equal(doc.format, "cerebronexus-view");
    assert.equal(doc.dataset.fingerprint, app.a.fingerprint);
    const names = gunzipSync(readFileSync(path.join(app.a.dir, "cells", "names.txt.gz"))).toString("utf8").split("\n");
    assert.equal(doc.options.selectionNames.length, s.selection.n);
    assert.deepEqual([...doc.options.selectionNames].sort(), s.selection.rows.map((r) => names[r]).sort());
    assert.ok(doc.options.selectionNames.every((n) => n !== ""));
    // no expression values, picture pixels or paths
    assert.ok(!/[A-Za-z]:\\|\/Users\/|\.cnx[\\/]/.test(s.exported.json), "no path in the file");
    assert.ok(s.exported.json.length < 20_000, `small: ${s.exported.json.length}`);
    await page.close();

    // a new session loads it
    const fresh = await open();
    await fresh.locator("input[aria-label='View file']").setInputFiles(saved.file);
    await waitFor(fresh, () => window.__cnxProbe.controls().viewNote?.text?.startsWith("Loaded"));
    await settled(fresh, 800);
    const t = await state(fresh);
    assert.deepEqual(t.selection.rows, s.selection.rows);
    assert.deepEqual(t.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected]), s.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected]));
    assert.deepEqual(t.panels.map((p) => p.color), s.panels.map((p) => p.color));
    assert.deepEqual(t.panels.map((p) => p.camera), s.panels.map((p) => p.camera));
    assert.equal(t.controls.clip, 0.05);
    assert.deepEqual(t.errors, []);
    await shot(fresh, "lnk-c-08-loaded");
    clean(fresh);
    await fresh.close();
  });

  test("a view of other cells, an unknown field, a barcode or a gene that is not there are refused with the field named, and the page does not change", async () => {
    const page = await open();
    await choosePanels(page, [["s_b", true]]);
    await showAll(page);
    await useTool(page, "Box");
    await boxIn(page, 0, [0.2, 0.2], [0.7, 0.7]);
    await waitFor(page, () => window.__cnxProbe.selection().n > 0);
    await waitFor(page, () => !document.querySelector(".cnx-share-button").disabled);
    const saved = await download(page);
    const text = readFileSync(saved.file, "utf8");
    const before = await state(page);
    const tamper = (f, name) => {
      const d = JSON.parse(text);
      f(d);
      const file = path.join(process.env.CNX_E2E_TMP ?? ".", `bad-${name}-${Date.now()}.json`);
      writeFileSync(file, JSON.stringify(d));
      return file;
    };
    const tries = [
      ["fingerprint", (d) => (d.dataset.fingerprint = "cnx1-0000"), /different set of cells/],
      ["field", (d) => (d.extra = 1), /\$\.extra is not a field/],
      ["barcode", (d) => (d.options.selectionNames[0] = "NOT-A-BARCODE"), /selectionNames\[0\] "NOT-A-BARCODE" is not a cell/],
      ["gene", (d) => d.state.panels.forEach((p) => (p.colorBy = { kind: "gene", gene: "NOT_A_GENE", expr: "000" })), /colorBy\.gene "NOT_A_GENE" is not a gene/],
      ["section", (d) => (d.state.panels[1].space.id = "zzz"), /panels\[1\]\.space\.id "zzz" is not a section/],
    ];
    for (const [name, f, re] of tries) {
      await page.locator("input[aria-label='View file']").setInputFiles(tamper(f, name));
      await waitFor(page, () => window.__cnxProbe.errors().length > 0);
      const s = await state(page);
      assert.match(s.errors.join("\n"), re, name);
      assert.deepEqual(s.selection.rows, before.selection.rows, name);
      assert.deepEqual(s.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected, p.camera]), before.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected, p.camera]), name);
      // the next try starts from a clean note
      await page.locator("input[aria-label='View file']").setInputFiles(saved.file);
      await waitFor(page, () => window.__cnxProbe.controls().viewNote?.kind === "info");
    }
    // too large, too deep
    const big = path.join(process.env.CNX_E2E_TMP ?? ".", `big-${Date.now()}.json`);
    writeFileSync(big, " ".repeat(5 * 1024 * 1024 + 10));
    await page.locator("input[aria-label='View file']").setInputFiles(big);
    await waitFor(page, () => window.__cnxProbe.errors().some((e) => /larger than 5 MB/.test(e)));
    const deep = path.join(process.env.CNX_E2E_TMP ?? ".", `deep-${Date.now()}.json`);
    const d = JSON.parse(text);
    let x = 1;
    for (let i = 0; i < 12; i++) x = [x];
    d.options.images = { deep: x };
    writeFileSync(deep, JSON.stringify(d));
    await page.locator("input[aria-label='View file']").setInputFiles(deep);
    await waitFor(page, () => window.__cnxProbe.errors().some((e) => /nested deeper than 10/.test(e)));
    assert.deepEqual((await state(page)).selection.rows, before.selection.rows);
    await shot(page, "ct-22-refused");
    await page.close();
  });
});

describe("L-04 the shared link", () => {
  test("a link in the fragment opens the same view in a new session, and the server is not told of it", async () => {
    const page = await open();
    await choosePanels(page, [["pca (3-D)", true]]);
    await showAll(page);
    await choose(page, "Colour by", "nGene");
    await colourRange(page, "2-98%");
    await useTool(page, "Box");
    await boxIn(page, 0, [0.2, 0.2], [0.7, 0.7]);
    await page.waitForFunction(() => window.__cnxProbe.selection().n > 0);
    await page.locator("[data-action=share-link]").click();
    await page.waitForFunction(() => window.__cnxProbe.lastExport()?.kind === "link");
    const s = await state(page);
    assert.equal(s.exported.withSelection, true);
    assert.equal(s.exported.note, null);
    const url = new URL(s.exported.url);
    assert.ok(url.hash.startsWith("#view="));
    assert.equal(url.search, "?page=linked_views&dataset=a");
    assert.ok(url.hash.length < 8000);
    assert.equal(await page.locator("input[aria-label='Link to this view']").inputValue(), s.exported.url);
    await shot(page, "l-04-link");
    // a new session
    const other = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    other.problems = [];
    other.on("pageerror", (e) => other.problems.push(`pageerror: ${e.message}`));
    const urls = [];
    other.on("request", (r) => urls.push(r.url()));
    await other.goto(s.exported.url, { waitUntil: "networkidle" });
    await settled(other, 800);
    await other.waitForFunction(() => window.__cnxProbe.controls().viewNote?.text === "Opened the shared view.", null, { timeout: 20_000 });
    await settled(other, 800);
    const t = await state(other);
    assert.deepEqual(t.selection.rows, s.selection.rows);
    assert.deepEqual(t.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected]), s.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected]));
    assert.deepEqual(t.panels.map((p) => p.camera), s.panels.map((p) => p.camera));
    assert.deepEqual(t.panels.map((p) => p.color), s.panels.map((p) => p.color));
    assert.ok(urls.every((u) => !u.includes("view=")), "the fragment is not sent");
    // the address is clean again
    assert.equal(await other.evaluate(() => location.hash), "");
    clean(other);
    // a link made for other cells says so
    const bad = s.exported.url.slice(0, s.exported.url.indexOf("#view=") + 6) + "AAAA";
    const third = await browser.newPage({ viewport: { width: 1300, height: 900 } });
    await third.goto(bad, { waitUntil: "networkidle" });
    await third.waitForFunction(() => window.__cnxProbe?.errors().length > 0, null, { timeout: 20_000 });
    assert.match((await state(third)).errors.join(), /cannot be unpacked/);
    await third.close();
    await other.close();
    clean(page);
    await page.close();
  });
});

describe("L-05 leaving the page and coming back", () => {
  test("the view is as it was and nothing is asked for", async () => {
    const page = await open();
    await choosePanels(page, [["pca (3-D)", true], ["s_b", true]]);
    await showAll(page);
    await choose(page, "Colour by", "percent_mt");
    await useTool(page, "Box");
    await boxIn(page, 0, [0.2, 0.2], [0.7, 0.7]);
    await page.waitForFunction(() => window.__cnxProbe.selection().n > 0);
    await enlarge(page, "s_b");
    await settled(page, 700);
    const before = await state(page);
    await page.locator("nav button", { hasText: "Data info" }).click();
    await page.waitForFunction(() => window.__cnxProbe.page() === "data_info");
    await new Promise((r) => setTimeout(r, 400));
    await page.locator("nav button", { hasText: "Linked views" }).click();
    await page.waitForFunction(() => window.__cnxProbe.page() === "linked_views" && window.__cnxProbe.panels().length === 4 && window.__cnxProbe.panels().every((p) => p.state === "ready"));
    await settled(page, 900);
    const after = await state(page);
    const view = (s) => ({ panels: s.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected, p.color, p.camera, p.colorBy]), rows: s.selection.rows, enlarged: s.controls.enlarged, colorBy: s.controls.colorBy });
    assert.deepEqual(view(after), view(before));
    assert.equal(after.requests.length, before.requests.length, JSON.stringify(after.requests.slice(before.requests.length)));
    assert.deepEqual(after.errors, []);
    clean(page);
    await page.close();
  });
});

describe("CT-13 a data set switch resets the page", () => {
  test("a hidden level is visible again after Beta and back", async () => {
    const page = await open();
    await page.locator(".cnx-legend li, .cnx-legend button").first().click();
    await settled(page, 500);
    let s = await state(page);
    assert.ok(Object.values(s.filters.hidden).flat().length > 0, "a level is hidden");
    await choose(page, "Dataset", "Beta");
    await page.waitForFunction(() => window.__cnxProbe.fingerprint() !== null && window.__cnxProbe.panels().length > 0);
    await settled(page, 700);
    await choose(page, "Dataset", "Alpha");
    await page.waitForFunction((f) => window.__cnxProbe.fingerprint() === f && window.__cnxProbe.panels().length > 0, app.a.fingerprint);
    await settled(page, 700);
    s = await state(page);
    assert.deepEqual(s.filters.hidden, {});
    assert.ok(s.panels.every((p) => p.nVisible === p.nPoints));
    clean(page);
    await page.close();
  });
});

test("LV-09: the toolbar switches the section image without changing a projection", async () => {
  const page = await open();
  const pick = page.getByRole("combobox", { name: "Background image", exact: true });
  await pick.click();
  await page.getByRole("option", { name: "None", exact: true }).click();
  await settled(page, 400);
  const hidden = await state(page);
  assert.equal(hidden.panels.find(p => p.space === "section:000").image, undefined);
  await pick.click();
  await page.getByRole("option", { name: "mask", exact: true }).click();
  await settled(page, 600);
  const shown = await state(page);
  assert.equal(shown.panels.find(p => p.space === "section:000").image.id, "001");
  assert.deepEqual(shown.panels[0].camera, hidden.panels[0].camera);
  await openSettings(page);
  await page.getByLabel("Lock aspect ratio").check();
  await page.screenshot({path: path.join(SHOTS, "linked-alignment.png")});
  clean(page);
  await page.close();
});

test("Linked outlines follow the section and cycle without affecting projections", async () => {
  const page = await open();
  try {
    const read = async () => (await state(page)).panels.map(p => p.overlays.boundaries);
    const [projection, section] = await read();
    assert.equal(projection.available, false);
    assert.ok(section.available && section.on && section.polygons > 0);
    for (const [label, on] of [["outlines", true], ["filled", false], ["off", true]]) {
      await page.getByRole("button", { name: "Cells: " + label, exact: true }).click();
      await settled(page);
      const [p, s] = await read();
      assert.equal(p.available, false);
      assert.equal(s.on, on);
      assert.equal(s.polygons, on ? section.polygons : 0);
    }
    const stateNow = await state(page);
    const files = stateNow.requests.filter(r => r.url.endsWith("spatial/000/bounds.bin"));
    assert.equal(files.length, 1);
    // With this fixture's quarter turn and horizontal flip, screen X follows Y and screen Y follows X.
    assert.deepEqual(app.a.manifest.spatial.sections[0].presets, { rotation_degrees: 90, flip_x: true });
    const cam = stateNow.panels[1].camera;
    const bytes = readFileSync(path.join(app.a.dir, "spatial", "000", "bounds.bin"));
    const n = app.a.manifest.spatial.sections[0].boundaries.n_polygons;
    let picked = false;
    for (let i = 0; i < n; i++) {
      const start = bytes.readUInt32LE((n + i) * 4);
      const offset = (2 * n + 1) * 4 + start * 8;
      const mean = d => [0, 8, 16].reduce((v, j) => v + bytes.readFloatLE(offset + j + d) / 3, 0);
      const fy = (mean(0) - cam.x0) / (cam.x1 - cam.x0);
      const fx = (mean(4) - cam.y0) / (cam.y1 - cam.y0);
      if (Math.min(fx, fy, 1 - fx, 1 - fy) < 0.15) continue;
      const [[x, y]] = await inPanel(page, 1, [fx, fy], [fx, fy]);
      await page.mouse.click(x, y);
      await settled(page);
      assert.deepEqual((await state(page)).selection.rows, [bytes.readUInt32LE(i * 4)]);
      picked = true;
      break;
    }
    assert.ok(picked);
    await shot(page, "linked-outlines");
  } finally {
    await page.close();
  }
});
