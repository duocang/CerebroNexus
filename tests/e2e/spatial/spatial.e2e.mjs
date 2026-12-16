// Behaviour contracts of the Spatial page on the tiny sample (docs/rebuild/contracts.md): SPT-C-01, 02, 03, 05, 06, 11,
// and the grid's reading only what is in view (SP-03). The sample has two sections of 150 cells; the first has two
// pictures (a tissue picture and a mask with its own placement) and the author's preset of 90 degrees and a flip on x.
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, rmSync, writeFileSync, mkdirSync, readFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { checkDownloadedPng } from "../projection/download-png.mjs";
import { after, before, describe, test } from "node:test";
import { chipBox } from "./chips.mjs";
import { startAppOn, SAMPLE, choose, canvasBox, closeSettings, f32, openSettings, settled, setSlider, startApp, startBrowser, u8, useTool } from "../projection/harness.mjs";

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

const u32 = (file) => {
  const b = readFileSync(file);
  return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const section = (id) => ({ rows: u32(path.join(app.a.dir, "spatial", id, "rows.u32")), xy: f32(path.join(app.a.dir, "spatial", id, "xy.f32")) });

async function open(width = 1200, height = 900, server = app) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${server.url}?page=spatial&dataset=a`, { waitUntil: "networkidle" });
  await settled(page, 600);
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { panels: p.panels(), controls: p.controls(), selection: p.selection(), requests: p.requests(), errors: p.errors(), legend: p.legend(), table: p.table() };
  });
const clean = (page) => assert.deepEqual(page.problems, []);
const sectionBox = (page, name) => chipBox(page, name);
async function chooseSections(page, names) {
  for (const [name, on] of names) {
    const box = await sectionBox(page, name);
    if ((await box.isChecked()) !== on) await box.click();
  }
  await page.keyboard.press("Escape");
  await settled(page, 600);
}

async function capture(page, name) {
  const dir = process.env.CNX_E2E_SHOTS;
  if (dir) await page.screenshot({ path: path.join(dir, name + ".png") });
}
function column(name) {
  const spec = app.a.manifest.meta.find((c) => c.name === name);
  return { codes: u8(path.join(app.a.dir, spec.res.path)), levels: spec.levels };
}

describe("SPT-C-04 section scope", () => {
  test("sample and separate ROI counts follow the declared columns", async (t) => {
    // In tiny, sample and ROI coincide. Use an independent categorical column
    // as synthetic ROI on a disposable copy, leaving both inputs unchanged.
    const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-roi-"));
    const dir = path.join(tmp, "roi.cnx");
    cpSync(SAMPLE, dir, { recursive: true });
    const manifest = structuredClone(app.a.manifest);
    manifest.spatial.roi_column = "phase";
    writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(manifest));
    const server = await startAppOn(dir);
    t.after(async () => {
      await server.stop();
      rmSync(tmp, { recursive: true, force: true, maxRetries: 20 });
    });
    const page = await open(1200, 900, server);
    await capture(page, "grid");
    await chooseSections(page, [["s_b", false]]);
    const { sample_column, roi_column } = manifest.spatial;
    const sample = column(sample_column);
    const roi = column(roi_column);
    const rows = Array.from(section("000").rows);
    const target = sample.levels.findIndex((_, i) => i > 0 && new Set(rows.filter((r) => sample.codes[r] === i).map((r) => roi.codes[r])).size > 1);
    assert.ok(target > 0);
    await choose(page, "Sample", sample.levels[target]);
    await settled(page);
    await choose(page, "ROI", "All ROIs");
    await settled(page);
    const mine = rows.filter((r) => sample.codes[r] === target);
    assert.equal((await state(page)).panels[0].nPoints, mine.length);
    await capture(page, "sample");
    await openSettings(page);
    const all = page.locator(".cnx-drawer").getByLabel(/Show all panels/);
    if (await all.count()) await all.check();
    await closeSettings(page);
    await choose(page, "ROI", "Separate ROIs");
    await settled(page);
    const counts = roi.levels.map((_, i) => mine.filter((r) => roi.codes[r] === i).length).filter(Boolean);
    assert.deepEqual((await state(page)).panels.map((p) => p.nPoints), counts);
    await capture(page, "roi");
    clean(page);
    await page.close();
  });
});

describe("SPT-C-08 group outlines", () => {
  test("one hull per group containing three non-collinear coordinates", async () => {
    const page = await open();
    await chooseSections(page, [["s_b", false]]);
    const { controls } = await state(page);
    const sample = column(app.a.manifest.spatial.sample_column);
    const level = sample.levels.indexOf(controls.sample);
    const group = column(controls.colorBy);
    const { rows, xy } = section("000");
    const count = group.levels.filter((_, j) => {
      const points = Array.from(rows.keys()).filter((i) => sample.codes[rows[i]] === level && group.codes[rows[i]] === j);
      if (points.length < 3) return false;
      const x = xy[points[0]*2], y = xy[points[0]*2+1];
      const b = points.find((i) => xy[2*i] !== x || xy[2*i+1] !== y);
      return b !== undefined && points.some((i) => (xy[2*i]-x)*(xy[2*b+1]-y) !== (xy[2*b]-x)*(xy[2*i+1]-y));
    }).length;
    assert.ok(count > 0);
    await openSettings(page);
    await page.getByLabel(/Outline group regions/).check();
    await capture(page, "groups");
    await closeSettings(page);
    await settled(page);
    assert.equal((await state(page)).panels[0].overlays.hulls, count);
    await capture(page, "hulls");
    await choose(page, "Split by", "phase");
    await settled(page);
    await page.locator(".cnx-legend-groups").waitFor();
    await capture(page, "split");
    clean(page);
    await page.close();
  });
});

describe("Spatial expression controls", () => {
  test("the single section gene scale is exported and RGB can be separated", async () => {
    const page = await open();
    await chooseSections(page, [["s_b", false]]);
    await choose(page, "Display mode", "Gene expression");
    await page.locator("#cnx-gene-input").fill("G001");
    await page.locator("#cnx-gene-input").press("Enter");
    await page.locator(".cnx-spatial-corner .cnx-cbar").waitFor();
    await settled(page);
    const fits = await page.locator(".cnx-spatial-corner").evaluate(box => {
      const end = box.querySelector(".cnx-cbar-note").getBoundingClientRect().right;
      return end <= box.getBoundingClientRect().right && box.querySelector(".cnx-ramp").clientWidth > 0;
    });
    assert.ok(fits, "the gradient and gene label fit inside the spatial legend");
    await capture(page, "gene");
    await page.locator(".cnx-share-button").click();
    const downloaded = page.waitForEvent("download", { timeout: 12000 }).catch((e) => { throw new Error(e.message + JSON.stringify(page.problems)); });
    await page.locator("dialog.cnx-dialog").getByRole("button", { name: "Download PNG" }).click();
    const download = await downloaded;
    await page.keyboard.press("Escape");
    assert.match(download.suggestedFilename(), /[.]png$/);
    await checkDownloadedPng(download, process.env.CNX_E2E_SHOTS && path.join(process.env.CNX_E2E_SHOTS, "export.png"));
    await openSettings(page);
    await page.locator(".cnx-drawer").getByLabel(/Highest expression on top/).check();
    await capture(page, "data");
    await closeSettings(page);
    await choose(page, "Display mode", "RGB co-expression");
    await choose(page, "RGB display", "Separate channels");
    await settled(page);
    await capture(page, "rgb");
    clean(page);
    await page.close();
  });
});

describe("SPT-C-01 one section", () => {
  test("one panel with the cells of the section, at the coordinates of the file, in the section's own picture", async () => {
    const page = await open();
    let s = await state(page);
    // the author's preset is a grid of both sections
    assert.deepEqual(s.controls.sections, ["000", "001"]);
    await chooseSections(page, [["s_b", false]]);
    s = await state(page);
    assert.equal(s.panels.length, 1);
    // SPT-007: the first sample is shown (this section has cells of several), so the panel has those cells of the 150
    const codes = u8(path.join(app.a.dir, app.a.manifest.meta.find((c) => c.name === "sample").res.path));
    const first = codes.reduce((a, c) => Math.min(a, c), 255);
    const sec = section("000");
    const mineAt = Array.from(sec.rows.keys()).filter((i) => codes[sec.rows[i]] === first);
    assert.ok(mineAt.length > 0 && mineAt.length < 150);
    assert.equal(s.panels[0].nPoints, mineAt.length);
    assert.equal(s.panels[0].section, "000");
    assert.equal(s.panels[0].space, "section:000~s" + first);
    const pick = [0, 17, mineAt.length - 1].map((k) => mineAt[k] ?? mineAt[0]);
    const got = await page.evaluate((r) => window.__cnxProbe.coords(0, r), pick.map((i) => sec.rows[i]));
    pick.forEach((i, k) => {
      assert.ok(Math.abs(got[k][0] - sec.xy[i * 2]) < 1e-3 && Math.abs(got[k][1] - sec.xy[i * 2 + 1]) < 1e-3, `point ${i}`);
    });
    assert.equal(s.panels[0].image.id, "000");
    // the other section has no preset: its full view covers its bounds
    await chooseSections(page, [["s_b", true]]);
    await chooseSections(page, [["s_a", false]]);
    s = await state(page);
    assert.equal(s.panels.length, 1);
    assert.match(s.panels[0].space, /^section:001(~s\d+)?$/, "the sample of the section that was chosen is shown");
    const m = app.a.manifest.spatial.sections[1];
    const cam = s.panels[0].camera;
    assert.ok(cam.x0 <= m.bounds[0][0] && cam.x1 >= m.bounds[0][1] && cam.y0 <= m.bounds[1][0] && cam.y1 >= m.bounds[1][1], JSON.stringify(cam));
    assert.equal(s.panels[0].image, undefined, "a section without pictures has none");
    assert.deepEqual(s.errors, []);
    clean(page);
    await page.close();
  });
});

describe("SPT-C-02 a selection in a grid is of cells", () => {
  test("a box in one panel selects cells of that section, and every panel reports how many of them it has", async () => {
    const page = await open();
    await useTool(page, "Box");
    const b = await canvasBox(page);
    // the first panel is the left half; drag over a part of it
    await page.mouse.move(b.x + b.w * 0.05, b.y + b.h * 0.2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w * 0.4, b.y + b.h * 0.8, { steps: 6 });
    await page.mouse.up();
    await settled(page, 500);
    const s = await state(page);
    const mine = new Set(Array.from(section("000").rows));
    assert.ok(s.selection.n > 0, "something was selected");
    assert.ok(s.selection.rows.every((r) => mine.has(r)), "the rows are cells of the section that was boxed");
    assert.equal(s.panels[0].nSelected, s.selection.n);
    assert.equal(s.panels[1].nSelected, 0);
    const card = page.locator(".cnx-compcard");
    await card.getByRole("button", { name: "Hide the composition" }).click();
    assert.equal(await card.locator("li").count(), 0);
    await card.getByRole("button", { name: "Show the composition" }).click();
    assert.ok(await card.locator("li").count() > 0);
    const origin = await card.boundingBox();
    await card.getByRole("button", { name: "Move the composition card" }).press("ArrowRight");
    assert.ok((await card.boundingBox()).x > origin.x);
    // the table lists the same cells
    await page.locator(".cnx-selection-bar button", { hasText: "Table" }).click();
    await settled(page, 500);
    const t = (await state(page)).table;
    assert.equal(t.nRows, s.selection.visibleN);
    clean(page);
    await page.close();
  });
});

describe("SP-03 and SPT-C-03 a grid reads what is in view and re-arranging asks for nothing", () => {
  test("a narrow window reads the first section only, and scrolling reads the second", async () => {
    const page = await open(560, 700);
    let s = await state(page);
    const xy = (r) => r.url.includes("spatial/") && r.url.endsWith("xy.f32");
    // 560 px: one panel per row, the second below the fold
    const first = s.requests.filter(xy).map((r) => r.url);
    assert.equal(s.panels.length, 2);
    if (s.panels[1].state === "loading") {
      assert.equal(first.length, 1, `requests for coordinates: ${first}`);
      await page.locator(".cnx-canvas-frame canvas").hover();
      await page.mouse.wheel(0, 1500);
      await settled(page, 600);
      await new Promise((r) => setTimeout(r, 500));
      s = await state(page);
      assert.equal(s.requests.filter(xy).length, 2);
    }
    clean(page);
    await page.close();
  });

  test("the order, the columns and zooming together change nothing that is read", async () => {
    const page = await open();
    const before = (await state(page)).requests.length;
    await chooseSections(page, [["s_a", false]]);
    await chooseSections(page, [["s_a", true]]);
    let s = await state(page);
    // s_b was chosen first and s_a was added after it
    assert.deepEqual(s.controls.sections, ["001", "000"]);
    assert.deepEqual(s.panels.map((p) => p.section), ["001", "000"]);
    await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Columns" }) }).locator("button").click();
    await page.locator("[role=option]", { hasText: /^\s*1\s*$/ }).first().click();
    await settled(page, 500);
    const tops = await page.$$eval(".cnx-panel-label", (els) => els.map((e) => e.getBoundingClientRect().top));
    assert.equal(tops.length, 1, "one column puts the second panel below the fold");
    await page.locator("label", { hasText: "Sync zoom" }).locator("input").check();
    await page.locator('.cnx-tools button[aria-label="Zoom in"]').first().click();
    s = await state(page);
    const spans = s.panels.map((p) => p.camera.x1 - p.camera.x0);
    assert.ok(spans.every((x) => x > 0));
    // nothing of the data was asked for again, and nothing was derived
    const after = s.requests.slice(before);
    assert.deepEqual(after.filter((r) => r.kind === "derive" || r.url.endsWith("xy.f32")), []);
    clean(page);
    await page.close();
  });
});

describe("SPT-C-05 pictures", () => {
  test("none asks for nothing, a chosen one is asked for once, one picture at most for a section", async () => {
    const page = await open();
    await chooseSections(page, [["s_b", false]]);
    const pick = async (option) => {
      await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Background image" }) }).first().locator("button").click();
      await page.locator("[role=option]", { hasText: option }).first().click();
      await settled(page, 500);
    };
    await pick("None");
    let s = await state(page);
    assert.equal(s.panels[0].image, undefined);
    const images = (st) => st.requests.filter((r) => r.kind === "image");
    const n0 = images(s).length;
    await pick("mask");
    await new Promise((r) => setTimeout(r, 400));
    s = await state(page);
    assert.equal(s.panels[0].image.id, "001");
    assert.ok(images(s).length > n0, "the mask was asked for");
    assert.ok(images(s).slice(n0).every((r) => r.url.includes("spatial/000/img/001/")), "and only the mask");
    // a picture that was read is not read again
    const n1 = images(s).length;
    await pick("None");
    await pick("mask");
    s = await state(page);
    assert.equal(images(s).length, n1);
    assert.ok(s.panels.every((p) => p.image === undefined || typeof p.image.id === "string"));
    clean(page);
    await page.close();
  });
});

describe("SPT-C-06 alignment", () => {
  test("moving a picture asks for nothing, shows in the transform, and reset restores the preset; a new visit starts from it", async () => {
    const page = await open();
    await chooseSections(page, [["s_b", false]]);
    const n0 = (await state(page)).requests.length;
    await setSlider(page, "Scale X", 1.5);
    await setSlider(page, "Move right", 20);
    await setSlider(page, "Rotation", 30);
    let s = await state(page);
    const t = s.panels[0].image.transform;
    assert.equal(t.sx, 1.5);
    assert.ok(Math.abs(t.dx - 20) < 2, `dx ${t.dx}`);
    assert.equal(t.rot, 30);
    assert.equal(s.requests.length, n0, "no request for a change of placement");
    await openSettings(page);
    await page.getByText("Copy alignment as preset", { exact: true }).click();
    const preset = JSON.parse(await page.locator("details[open] pre").innerText());
    assert.equal(preset.align.rotation, -30);
    assert.equal(preset.align.scale_x, 1.5);
    await page.getByLabel("Lock aspect ratio").check();
    const scale = page.getByRole("spinbutton", { name: "Scale X value" });
    await scale.fill("3");
    await scale.press("Tab");
    await settled(page, 300);
    assert.equal((await state(page)).panels[0].image.transform.sy, 2);
    await capture(page, "alignment");
    await page.locator("button", { hasText: "Reset to the preset" }).click();
    s = await state(page);
    assert.deepEqual(s.panels[0].image.transform, { opacity: 1, dx: 0, dy: 0, sx: 1, sy: 1, rot: 0, flipX: false, flipY: false });
    await setSlider(page, "Scale X", 2);
    await page.reload({ waitUntil: "networkidle" });
    await settled(page, 600);
    s = await state(page);
    assert.equal(s.panels[0].image.transform.sx, 1, "the change was not written back");
    clean(page);
    await page.close();
  });
});

// SP-05 (SPT-901, SPT-902): the outlines of the cells and the molecule points of a section. Section s_a of the sample has 21
// polygons of 63 vertices and 400 molecule points of 10 genes (a sample of 5,000); s_b has neither. The numbers to compare
// with are cut out of bounds.bin and mol.bin here.
describe("SP-05 cell boundaries and molecules", () => {
  const file = (rel) => {
    const raw = readFileSync(path.join(app.a.dir, "spatial", "000", rel));
    return raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  };
  const reference = () => {
    const sec = app.a.manifest.spatial.sections[0];
    const nP = sec.boundaries.n_polygons;
    const nV = sec.boundaries.n_vertices;
    const nM = sec.molecules.n;
    const bounds = file("bounds.bin");
    const mol = file("mol.bin");
    const genes = 10;
    return {
      cell: new Uint32Array(bounds, 0, nP),
      start: new Uint32Array(bounds, nP * 4, nP + 1),
      xy: new Float32Array(bounds, (nP + nP + 1) * 4, nV * 2),
      mstart: new Uint32Array(mol, nM * 4, genes + 1),
    };
  };
  // pixels of the canvas that are as dark as the outline colour is over any cell colour of the sample
  /** A checksum of the pixels of the canvas: the same picture gives the same number. */
  const canvasSum = (page) =>
    page.evaluate(() => {
      const c = document.querySelector(".cnx-canvas-frame canvas");
      const copy = document.createElement("canvas");
      copy.width = c.width;
      copy.height = c.height;
      const g = copy.getContext("2d");
      g.drawImage(c, 0, 0);
      const d = g.getImageData(0, 0, copy.width, copy.height).data;
      let h = 2166136261;
      for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0;
      return h;
    });

  // the drawer has the keyboard before it is closed with Escape, whatever the page did in between
  const shut = async (page) => {
    await page.locator(".cnx-drawer[aria-label=Settings]").focus();
    await closeSettings(page);
  };

  test("the Cells button draws the outlines of the cells that are drawn, hiding a level takes theirs away, the molecules follow the genes chosen", async () => {
    const ref = reference();
    const { n_polygons: nP, n_vertices: nV } = app.a.manifest.spatial.sections[0].boundaries;
    const page = await open();
    await chooseSections(page, [["s_b", false]]);
    let s = await state(page);
    assert.equal(s.panels.length, 1);
    // the outlines are on from the start (the Cells button says "outlines"), read once, and the molecules wait for a gene
    // only the polygons in view are drawn (the file has 21 triangles); the numbers below are of this view
    const n0 = s.panels[0].overlays.boundaries.polygons;
    assert.ok(n0 > 0 && n0 <= nP, `polygons in view: ${n0}`);
    assert.deepEqual(s.panels[0].overlays.boundaries, { available: true, on: true, polygons: n0, vertices: n0 * (nV / nP) });
    assert.deepEqual(s.panels[0].overlays.molecules, { available: true, on: false, genes: [], points: 0, truncated: true });
    assert.equal(s.requests.filter((r) => r.url.endsWith("mol.bin")).length, 0);
    assert.equal(s.requests.filter((r) => r.url.endsWith("spatial/000/bounds.bin")).length, 1);
    const withOutlines = await canvasSum(page);
    // the one button goes round outlines, filled, off: off takes the outlines away, and the file is not read again
    await openSettings(page);
    const cells = page.locator(".cnx-drawer[aria-label=Settings] button", { hasText: /^Cells: / });
    await cells.click();
    await cells.click();
    await shut(page);
    await settled(page, 600);
    s = await state(page);
    assert.deepEqual(s.panels[0].overlays.boundaries, { available: true, on: false, polygons: 0, vertices: 0 });
    assert.notEqual(await canvasSum(page), withOutlines, "the canvas has no outlines when it is off");
    await openSettings(page);
    await cells.click();
    await shut(page);
    await settled(page, 600);
    await new Promise((r) => setTimeout(r, 500));
    s = await state(page);
    assert.deepEqual(s.panels[0].overlays.boundaries, { available: true, on: true, polygons: n0, vertices: n0 * (nV / nP) });
    assert.equal(s.requests.filter((r) => r.url.endsWith("spatial/000/bounds.bin")).length, 1, "the file was read once");
    assert.equal(await canvasSum(page), withOutlines, "the same outlines are back on the canvas");
    // a level hidden: the polygons of its cells go
    const codes = u8(path.join(app.a.dir, "meta", "002.u8"));
    const level = 0;
    await page.locator(".cnx-legend button", { hasText: app.a.manifest.meta.find((c) => c.name === "cell_type").levels[level] }).first().click();
    await settled(page, 600);
    s = await state(page);
    const kept = Array.from(ref.cell).map((c, p) => [c, p]).filter(([c]) => codes[c] !== level).map(([, p]) => p);
    assert.ok(kept.length > 0 && kept.length < nP);
    assert.ok(s.panels[0].overlays.boundaries.polygons > 0 && s.panels[0].overlays.boundaries.polygons < n0, "the polygons of the hidden level's cells are gone");
    assert.ok(s.panels[0].overlays.boundaries.polygons <= kept.length);
    await page.locator(".cnx-legend button", { hasText: app.a.manifest.meta.find((c) => c.name === "cell_type").levels[level] }).first().click();
    await settled(page, 600);
    // molecules: none until a gene is chosen, then the points of that gene only
    await openSettings(page);
    assert.equal(await page.locator("#cnx-molecule-input").count(), 0, "no gene box before the switch");
    await page.locator("label", { hasText: /^\s*Molecules\s*$/ }).locator("input").check();
    const box = page.locator("#cnx-molecule-input");
    await box.waitFor();
    await box.fill("g003");
    await box.press("Enter");
    await shut(page);
    await settled(page, 600);
    await new Promise((r) => setTimeout(r, 500));
    s = await state(page);
    assert.deepEqual(s.panels[0].overlays.molecules, { available: true, on: true, genes: ["G003"], points: ref.mstart[3] - ref.mstart[2], truncated: true });
    assert.equal(s.requests.filter((r) => r.url.endsWith("spatial/000/mol.bin")).length, 1);
    await openSettings(page);
    await page.locator("#cnx-molecule-input").focus();
    await page.locator(".cnx-geneselector", { has: page.locator("#cnx-molecule-input") }).locator("li[role=option]", { hasText: "G007" }).click();
    await shut(page);
    await settled(page, 600);
    s = await state(page);
    assert.equal(s.panels[0].overlays.molecules.points, ref.mstart[3] - ref.mstart[2] + ref.mstart[7] - ref.mstart[6]);
    assert.equal(s.requests.filter((r) => r.url.endsWith("spatial/000/mol.bin")).length, 1, "the file was read once for both genes");
    assert.deepEqual(s.panels[0].overlays.boundaries, { available: true, on: true, polygons: n0, vertices: n0 * (nV / nP) });
    assert.deepEqual(s.errors, []);
    if (process.env.CNX_E2E_SHOTS) {
      mkdirSync(process.env.CNX_E2E_SHOTS, { recursive: true });
      await page.locator(".cnx-canvas-frame").screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "boundaries-molecules.png") });
    }
    // the section without them offers nothing: its panel has neither, and the controls go
    await chooseSections(page, [["s_b", true]]);
    await chooseSections(page, [["s_a", false]]);
    s = await state(page);
    assert.deepEqual(s.panels[0].overlays.boundaries, { available: false, on: true, polygons: 0, vertices: 0 });
    await openSettings(page);
    assert.equal(await page.locator("button", { hasText: /^Cells: / }).count(), 0);
    assert.equal(await page.locator("#cnx-molecule-input").count(), 0);
    await shut(page);
    clean(page);
    await page.close();
  });
});
