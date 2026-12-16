// Behaviour contracts of the Linked views page that the clone, Trekker and per-gene panels add (docs/rebuild/contracts.md):
// LNK-C-01, LNK-C-06 with the hover cards off, LNK-C-09 (genes x spaces <= 12) and LNK-C-10 (the neighbourhood of a nucleus),
// on the tiny sample, which has a TCR and a BCR receptor and 60 Trekker nuclei. Screenshots go to $CNX_E2E_SHOTS.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { checkDownloadedPng } from "../projection/download-png.mjs";
import { after, before, describe, test } from "node:test";
import { chipBox } from "../spatial/chips.mjs";
import { canvasBox, choose, reference, settled, startApp, startBrowser } from "../projection/harness.mjs";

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

async function open(width = 1300, height = 900) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.url}?page=linked_views&dataset=a`, { waitUntil: "networkidle" });
  await settled(page, 600);
  return page;
}

const state = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { panels: p.panels(), controls: p.controls(), selection: p.selection(), errors: p.errors(), summary: p.summary() };
  });
const clean = (page) => assert.deepEqual(page.problems, []);
const box = (page, key) => chipBox(page, key);

async function choosePanels(page, names) {
  for (const [name, on] of names) {
    const b = await box(page, name);
    if ((await b.isChecked()) !== on) await b.click();
  }
  await settled(page, 700);
}

/** The graphics here are software (SwiftShader), which draws two panels at most (LNK-006); "show all" lifts that. */
async function showAll(page) {
  await page.locator(".cnx-settings-button").click();
  await page.locator(".cnx-drawer .cnx-switch[data-switch^='Show all panels'] input").check();
  await page.keyboard.press("Escape");
  await settled(page, 700);
}

describe("LNK-C-01 the clone and Trekker panels", () => {
  test("the data set lists them, they are panels of the cells that have a clone or a place, and the layout of the clones changes", async () => {
    const page = await open();
    await choosePanels(page, [["Clonal (TCR)", true], ["Trekker", true]]);
    await showAll(page);
    let s = await state(page);
    assert.deepEqual(s.panels.map((p) => p.space), ["projection:000", "section:000", "clonal:000", "trekker:space"]);
    assert.deepEqual(s.panels.map((p) => p.nPoints), [300, 150, 120, 60]);
    assert.ok(s.panels.every((p) => p.state === "ready"));
    await shot(page, "lnk-c-01-clone-trekker");
    assert.match(await page.locator(".cnx-lk-axis-x").innerText(), /clonotypes, ranked/);
    await page.locator("[aria-label='Clonal layout'] button", { hasText: "Expansion bands" }).click();
    await settled(page, 700);
    s = await state(page);
    assert.equal(s.controls.cloneLayout, "bands");
    assert.match(await page.locator(".cnx-lk-axis-x").innerText(), /cells in tier/);
    assert.ok((await page.locator(".cnx-lk-band").count()) > 0);
    await shot(page, "lnk-c-01-clone-bands");
    clean(page);
    await page.close();
  });

  test("a selection is shown in the clone panel, the table of clonotypes counts it, and a click on a row selects the clone", async () => {
    const page = await open();
    await choosePanels(page, [["Clonal (TCR)", true]]);
    await showAll(page);
    const b = await canvasBox(page);
    let s = await state(page);
    const r = s.controls.rects[0];
    await page.locator(".cnx-panebar [aria-label='Box select']").first().click();
    await page.mouse.move(b.x + r.x + r.width * 0.1, b.y + r.y + r.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(b.x + r.x + r.width * 0.9, b.y + r.y + r.height * 0.9, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => window.__cnxProbe.selection().n > 0);
    await settled(page, 500);
    s = await state(page);
    assert.ok(s.panels[1].nSelected > 0 && s.panels[1].nSelected <= s.selection.n);
    const head = await page.locator(".cnx-lk-readout th").allInnerTexts();
    assert.deepEqual(head, ["#", "Clonotype", "in sel.", "clone size", "% of sel."]);
    const size = Number((await page.locator(".cnx-lk-readout tbody tr").first().locator("td").nth(3).innerText()).replace(/,/g, ""));
    await page.locator(".cnx-lk-readout tbody tr").first().click();
    await settled(page, 600);
    s = await state(page);
    assert.equal(s.selection.n, size);
    await shot(page, "lnk-c-01-clonotypes");
    clean(page);
    await page.close();
  });
});

describe("Linked views split and selection plot", () => {
  test("sample and gene panels share the twelve-panel limit", async () => {
    const page = await open();
    await showAll(page);
    await choose(page, "Split by", "sample");
    await settled(page);
    const panels = (await state(page)).panels;
    assert.equal(panels.length, 6);
    assert.equal(panels[0].nVisible, reference(app.a).columns.sample.counts[0]);
    await page.locator(".cnx-settings-button").click();
    const outline = page.locator(".cnx-drawer .cnx-switch[data-switch='Outline points on dark pictures'] input");
    assert.equal(await outline.isChecked(), true);
    await outline.uncheck();
    assert.equal(await outline.isChecked(), false);
    await outline.check();
    for (const setting of ["Group labels", "Draw border around cells", "Keep plots square"]) {
      await page.locator(`.cnx-drawer .cnx-switch[data-switch='${setting}'] input`).check();
    }
    await shot(page, "appearance");
    await page.keyboard.press("Escape");
    await page.locator(".cnx-lk-pane .cnx-group-label").first().waitFor();
    await shot(page, "sample");
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTitle("Save this panel as a PNG file").first().click()]);
    assert.match(download.suggestedFilename(), /^linked-panel-.*[.]png$/);
    await checkDownloadedPng(download, path.join(SHOTS, "panel.png"));
    await choose(page, "Colour by", "Separate panels");
    for (const gene of ["G001", "G002", "G003"]) {
      await page.locator("#cnx-linked-genes").fill(gene);
      await page.locator("#cnx-linked-genes").press("Enter");
      await settled(page);
    }
    assert.equal((await state(page)).panels.length, 12);
    await page.getByText(/Showing the first 12/).first().waitFor();
    await shot(page, "split-genes");
    clean(page);
    await page.close();
  });
  test("a split selection and the variable plot use cells of that sample", async () => {
    const page = await open();
    await choose(page, "Split by", "sample");
    await settled(page);
    const b = await canvasBox(page);
    let s = await state(page);
    const r = s.controls.rects[0];
    await page.locator(".cnx-panebar [aria-label='Box select']").first().click();
    await page.mouse.move(b.x + r.x + r.width * 0.1, b.y + r.y + r.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(b.x + r.x + r.width * 0.9, b.y + r.y + r.height * 0.9, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => window.__cnxProbe.selection().n > 0);
    await settled(page, 500);
    s = await state(page);
    const codes = reference(app.a).columns.sample.codes;
    assert.ok(s.selection.rows.every((row) => codes[row] === 0));
    const plot = page.locator(".cnx-seltable-plot");
    await plot.scrollIntoViewIfNeeded();
    await choose(page, "Variable to compare", "nUMI");
    await plot.locator(".cnx-loading").waitFor({ state: "hidden" });
    await shot(page, "selection-plot");
    clean(page);
    await page.close();
  });
});

describe("LNK-C-09 a panel for each gene", () => {
  test("genes x spaces panels, twelve at most with a notice, and the colours shared or distinct", async () => {
    const page = await open();
    await showAll(page);
    await choose(page, "Colour by", "Separate panels");
    for (const g of ["G001", "G002"]) {
      await page.locator("#cnx-linked-genes").fill(g);
      await page.locator("#cnx-linked-genes").press("Enter");
      await settled(page, 500);
    }
    let s = await state(page);
    assert.equal(s.panels.length, 4, "two genes in two spaces");
    assert.deepEqual(s.panels.map((p) => p.label), ["G001", "G001", "G002", "G002"]);
    const key = (p) => JSON.stringify(p.color.range);
    assert.equal(new Set(s.panels.map(key)).size, 1, "one range for all the genes");
    assert.match(await page.locator(".cnx-lk-cbar").innerText(), /^Shared expression range: 0/);
    await shot(page, "lnk-c-09-shared");
    await choose(page, "Panel colours", "Distinct colours");
    await settled(page, 500);
    s = await state(page);
    assert.notEqual(s.panels[0].color.ramp, s.panels[2].color.ramp, "each gene has a ramp of its own");
    assert.equal(s.panels[0].color.ramp, s.panels[1].color.ramp, "the panels of one gene share it");
    // four spaces and seven genes: three genes fit
    await choosePanels(page, [["pca (3-D)", true], ["s_b", true]]);
    await showAll(page);
    for (const g of ["G003", "G004", "G005", "G006", "G007"]) {
      await page.locator("#cnx-linked-genes").fill(g);
      await page.locator("#cnx-linked-genes").press("Enter");
      await settled(page, 300);
    }
    s = await state(page);
    assert.ok(s.panels.length <= 12);
    assert.equal(s.panels.length, 12);
    assert.match(await page.locator(".cnx-status").innerText(), /at most 12/);
    await shot(page, "lnk-c-09-twelve");
    clean(page);
    await page.close();
  });
});

describe("LNK-C-06 the hover cards switch", () => {
  async function hoverOnCell(page) {
    const ref = reference(app.a);
    let s = await state(page);
    const cam = s.panels[0].camera;
    const file = readFileSync(path.join(app.a.dir, "spatial", "000", "rows.u32"));
    const section = new Uint32Array(file.buffer, file.byteOffset, file.byteLength / 4);
    const row = section[10];
    const xy = ref.proj.umap.xyz;
    const r = s.controls.rects[0];
    const b = await canvasBox(page);
    const px = b.x + r.x + ((xy[row * 2] - cam.x0) / (cam.x1 - cam.x0)) * r.width;
    const py = b.y + r.y + ((cam.y1 - xy[row * 2 + 1]) / (cam.y1 - cam.y0)) * r.height;
    await page.mouse.move(px - 40, py - 40);
    await page.mouse.move(px, py, { steps: 4 });
    return row;
  }

  test("with the cards off the cell is still marked in the other panel, and no card is shown", async () => {
    const page = await open();
    await page.locator(".cnx-preferences .cnx-switch[data-switch='Cell tooltips'] input").click();
    const row = await hoverOnCell(page);
    await page.waitForFunction(() => window.__cnxProbe.panels()[1].overlays.highlight.length > 0);
    const s = await state(page);
    assert.deepEqual(s.panels[1].overlays.highlight, [row]);
    assert.equal(s.controls.tooltips, false);
    assert.equal(await page.locator(".cnx-cellcard").count(), 0);
    await page.locator(".cnx-preferences .cnx-switch[data-switch='Cell tooltips'] input").click();
    await page.mouse.move(5, 5);
    await hoverOnCell(page);
    await page.waitForFunction(() => document.querySelector(".cnx-cellcard") !== null);
    clean(page);
    await page.close();
  });
});

describe("LNK-C-10 the neighbourhood of a nucleus", () => {
  test("a click on a nucleus counts the nuclei within the radius by cell type, and a new radius counts again", async () => {
    const page = await open();
    await choosePanels(page, [["Trekker", true], ["umap", false], ["s_a", false]]);
    await showAll(page);
    let s = await state(page);
    assert.deepEqual(s.panels.map((p) => p.space), ["trekker:space"]);
    const dir = path.join(app.a.dir, "trekker");
    const xyFile = readFileSync(path.join(dir, "xy.f32"));
    const xy = new Float32Array(xyFile.buffer, xyFile.byteOffset, xyFile.byteLength / 4);
    const rowsFile = readFileSync(path.join(dir, "rows.u32"));
    const rows = new Uint32Array(rowsFile.buffer, rowsFile.byteOffset, rowsFile.byteLength / 4);
    const r = s.controls.rects[0];
    const cam = s.panels[0].camera;
    const b = await canvasBox(page);
    // the nucleus whose neighbourhood is bigger than itself, so that there is something to count
    let k = 0;
    for (let i = 0; i < rows.length && k === 0; i++) {
      let n = 0;
      for (let j = 0; j < rows.length; j++) if (Math.hypot(xy[j * 2] - xy[i * 2], xy[j * 2 + 1] - xy[i * 2 + 1]) <= 250) n++;
      if (n > 2) k = i;
    }
    let picked = null;
    for (const down of [true, false]) {
      const px = b.x + r.x + ((xy[k * 2] - cam.x0) / (cam.x1 - cam.x0)) * r.width;
      const py = b.y + r.y + (down ? (xy[k * 2 + 1] - cam.y0) / (cam.y1 - cam.y0) : (cam.y1 - xy[k * 2 + 1]) / (cam.y1 - cam.y0)) * r.height;
      await page.mouse.click(px, py);
      await settled(page, 500);
      s = await state(page);
      if (s.controls.trekker?.pick !== null && s.controls.trekker?.pick !== undefined) {
        picked = s.controls.trekker.pick;
        break;
      }
    }
    assert.notEqual(picked, null, "a click on a nucleus picks it");
    assert.equal(picked, rows[k]);
    const within = (radius) => {
      let n = 0;
      for (let j = 0; j < rows.length; j++) if (j !== k && Math.hypot(xy[j * 2] - xy[k * 2], xy[j * 2 + 1] - xy[k * 2 + 1]) <= radius) n++;
      return n;
    };
    const niche = (st) => st.controls.readout?.niche ?? st.controls.trekker?.niche;
    assert.equal(niche(s).neighbours, within(250));
    assert.equal(niche(s).levels.reduce((a, l) => a + l.count, 0), within(250));
    await shot(page, "lnk-c-10-niche");
    await page.locator(".cnx-settings-button").click();
    await page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Niche radius" }) }).locator("input").fill("100");
    await page.keyboard.press("Escape");
    await settled(page, 600);
    s = await state(page);
    assert.equal(niche(s).neighbours, within(100));
    assert.equal(niche(s).levels.reduce((a, l) => a + l.count, 0), within(100));
    clean(page);
    await page.close();
  });
});
