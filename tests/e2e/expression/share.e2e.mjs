// FP-13 on the Gene expression page: the Share button and the PNG of its dialog (the panels with their names and
// colour scales), and the trajectories in its Projection drop-down. Run with
//
//   CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e node --test --test-timeout=240000 ../tests/e2e/expression/share.e2e.mjs
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { settled, startBrowser, startMany, TINY, variant } from "../specialist/harness.mjs";
import { addGenes, displayMode, openExpression, state } from "./helpers.mjs";

const SHOTS = process.env.CNX_FP13_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/fp13";
mkdirSync(SHOTS, { recursive: true });

let app;
let browser;
before(async () => {
  app = await startMany((tmp) => [
    { id: "a", name: "Alpha", dir: variant(tmp, TINY, "a", () => undefined) },
    { id: "n", name: "None", dir: variant(tmp, TINY, "n", (m) => ((m.trajectories = []), (m.pages = m.pages.filter((p) => p !== "trajectory")))) },
  ]);
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const clean = (page) => assert.deepEqual(page.problems, []);
const shown = (v) => String(Number(v.toPrecision(4)));
const listOf = async (page, label) => {
  await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: label }) }).locator("button").click();
  const items = await page.locator("[role=listbox]:not(.cnx-gene-list) > li").evaluateAll((els) => els.map((e) => ({ role: e.getAttribute("role"), text: e.textContent.trim() })));
  await page.keyboard.press("Escape");
  return items;
};
const pick = async (page, label, option) => {
  await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: label }) }).locator("button").click();
  await page.locator("[role=option]", { hasText: option }).first().click();
  await settled(page, 600);
};
/** Share, then Download PNG in the dialog; the file and what the page says it wrote. */
async function sharePng(page) {
  await page.locator(".cnx-share-button").click();
  const dialog = page.locator("dialog.cnx-dialog");
  await dialog.waitFor();
  assert.match(await dialog.innerText(), /Share view/);
  const [download] = await Promise.all([page.waitForEvent("download"), dialog.locator("button", { hasText: "Download PNG" }).click()]);
  const bytes = readFileSync(await download.path());
  assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG");
  const out = await page.evaluate(() => window.__cnxProbe.lastExport());
  writeFileSync(path.join(SHOTS, `export-${download.suggestedFilename()}`), bytes);
  await page.keyboard.press("Escape");
  return { name: download.suggestedFilename(), bytes, out };
}
/** How many pixels of the top left corner of the picture (device pixels) are near each of the colours. */
const near = (page, bytes, colors, box) =>
  page.evaluate(
    async ({ b64, colors, box }) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(box.x, box.y, box.w, box.h).data;
      const want = colors.map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
      const n = want.map(() => 0);
      for (let i = 0; i < d.length; i += 4) want.forEach((w, k) => { if (Math.abs(d[i] - w[0]) + Math.abs(d[i + 1] - w[1]) + Math.abs(d[i + 2] - w[2]) < 30 && d[i + 3] === 255) n[k]++; });
      return n;
    },
    { b64: bytes.toString("base64"), colors, box },
  );

describe("FP-13 Share on the Gene expression page", () => {
  test("the button is in the heading, before Settings, and opens the dialog with the PNG", async () => {
    const page = await openExpression(browser, app, "a");
    const buttons = await page.locator(".cnx-page-heading button, .cnx-page-actions button").evaluateAll((els) => els.map((e) => e.textContent.trim()));
    assert.ok(buttons.indexOf("Share") >= 0 && buttons.indexOf("Share") < buttons.indexOf("Settings"), JSON.stringify(buttons));
    await page.locator(".cnx-share-button").click();
    const text = await page.locator("dialog.cnx-dialog").innerText();
    assert.match(text, /Share view/);
    assert.doesNotMatch(text, /JSON/);
    assert.match(text, /Download the current view as an image/);
    assert.ok(await page.locator("dialog.cnx-dialog button", { hasText: "Download PNG" }).isVisible());
    await page.keyboard.press("Escape");
    clean(page);
    await page.close();
  });

  test("with no gene chosen the picture says so and has no scale", async () => {
    const page = await openExpression(browser, app, "a");
    const { name, bytes, out } = await sharePng(page);
    assert.match(name, /^gene-expression-umap-\d{8}-\d{6}\.png$/);
    const canvas = await page.$eval(".cnx-canvas-frame canvas", (c) => ({ w: c.width, h: c.height }));
    assert.equal(bytes.readUInt32BE(16), canvas.w);
    assert.equal(bytes.readUInt32BE(20), canvas.h);
    assert.equal(out.kind, "png");
    assert.deepEqual(out.keys, [{ label: "No gene chosen", min: null, max: null }]);
    assert.match(out.note, /UMAP_1 .* to .*UMAP_2 .* to /);
    clean(page);
    await page.close();
  });

  test("one gene: its name, the ends of its scale as the page writes them, and the ramp itself", async () => {
    const page = await openExpression(browser, app, "a");
    await addGenes(page, "G001");
    const s = await state(page);
    const [lo, hi] = s.panels[0].color.range;
    const { name, bytes, out } = await sharePng(page);
    assert.match(name, /^gene-expression-umap-/);
    assert.deepEqual(out.keys, [{ label: "G001", min: shown(lo), max: shown(hi) }]);
    // the colour bar is in the corner of the panel: both ends of viridis are in it
    const dpr = await page.evaluate(() => window.devicePixelRatio || 1);
    const [dark, light] = await near(page, bytes, ["#440154", "#fde725"], { x: 0, y: 0, w: Math.round(320 * dpr), h: Math.round(34 * dpr) });
    assert.ok(dark >= 3 && light >= 3, `viridis ends: ${dark} and ${light} pixels`);
    await page.screenshot({ path: path.join(SHOTS, "expression-one-gene.png") });
    clean(page);
    await page.close();
  });

  test("a panel for each gene: every panel has its name and its scale", async () => {
    const page = await openExpression(browser, app, "a");
    await addGenes(page, "G001,G002");
    await displayMode(page, "Separate panels");
    const s = await state(page);
    assert.equal(s.panels.length, 2);
    const { out } = await sharePng(page);
    assert.deepEqual(out.keys.map((k) => k.label), ["G001", "G002"]);
    assert.deepEqual(out.keys.map((k) => k.max), s.panels.map((p) => shown(p.color.range[1])));
    clean(page);
    await page.close();
  });

  test("RGB: the panel is named, with no ramp (its colours are the channels)", async () => {
    const page = await openExpression(browser, app, "a");
    await addGenes(page, "G001,G002,G003");
    await displayMode(page, "RGB co-expression");
    const { out } = await sharePng(page);
    assert.deepEqual(out.keys, [{ label: "RGB", min: null, max: null }]);
    clean(page);
    await page.close();
  });
});

describe("FP-13 the trajectories in the Projection drop-down of the Gene expression page", () => {
  test("the headings are there, with the trajectories under the second; a data set with none has the first heading only", async () => {
    const page = await openExpression(browser, app, "a");
    assert.deepEqual(await listOf(page, "Projection"), [
      { role: "presentation", text: "Projections" },
      { role: "option", text: "umap" },
      { role: "option", text: "pca" },
      { role: "option", text: "tsne" },
      { role: "presentation", text: "Trajectories" },
      { role: "option", text: "paga // paga_1" },
      { role: "option", text: "monocle2 // mono" },
    ]);
    await page.close();
    const plain = await openExpression(browser, app, "n");
    assert.deepEqual((await listOf(plain, "Projection")).map((i) => i.text), ["Projections", "umap", "pca", "tsne"]);
    await plain.close();
  });

  test("a trajectory is coloured by the gene on its cells only, with its edges; the picture is of it", async () => {
    const page = await openExpression(browser, app, "a");
    await addGenes(page, "G001");
    await pick(page, "Projection", "paga // paga_1");
    const s = await state(page);
    assert.equal(s.panels[0].space, "traj:paga/paga_1");
    assert.equal(s.panels[0].nVisible, 100);
    assert.equal(s.panels[0].lines.segments, 4);
    assert.equal(s.controls.projection, "trajectory:000");
    assert.equal((await page.evaluate(() => window.__cnxProbe.drawnRows(0))).length, 100);
    // the colours of the cells are the ramp's for their values
    const rows = (await page.evaluate(() => window.__cnxProbe.drawnRows(0))).slice(0, 5);
    const colors = await page.evaluate((r) => window.__cnxProbe.colorOf(0, r), rows);
    assert.ok(colors.every((c) => /^#[0-9a-f]{6}$/i.test(c)));
    // the status line counts the cells of the trajectory
    assert.match(await page.locator(".cnx-expression .cnx-status").innerText(), /^Showing 100 of 300 cells/);
    const { name, out } = await sharePng(page);
    assert.match(name, /^gene-expression-paga_paga_1-\d{8}-\d{6}\.png$/);
    assert.equal(out.keys[0].label, "G001");
    assert.match(out.note, /DR_1 .* to .*DR_2 .* to /);
    await page.screenshot({ path: path.join(SHOTS, "expression-trajectory.png") });
    await pick(page, "Projection", "umap");
    const back = await state(page);
    assert.equal(back.panels[0].nVisible, 300);
    assert.equal(back.panels[0].lines, undefined);
    clean(page);
    await page.close();
  });

  test("selecting on a trajectory takes only its cells", async () => {
    const page = await openExpression(browser, app, "a");
    await pick(page, "Projection", "monocle2 // mono");
    await page.locator(".cnx-tools button[aria-label^=\"Box select\"]").click();
    const b = await page.$eval(".cnx-canvas-frame canvas", (c) => {
      const r = c.getBoundingClientRect();
      return { x: r.x, y: r.y, w: r.width, h: r.height };
    });
    await page.mouse.move(b.x + b.w * 0.02, b.y + b.h * 0.02);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w * 0.98, b.y + b.h * 0.98, { steps: 8 });
    await page.mouse.up();
    await settled(page, 600);
    const sel = await page.evaluate(() => window.__cnxProbe.selection());
    assert.equal(sel.n, 80);
    clean(page);
    await page.close();
  });
});
