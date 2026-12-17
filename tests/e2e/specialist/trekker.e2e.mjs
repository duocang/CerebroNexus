// Behaviour contracts of the Trekker page (docs/rebuild/contracts.md, TRK-C-01 to TRK-C-08) on the Trekker demo's 1,000
// real nuclei (fixture-trekker.cnx, written by make-trekker.R, with a made-up histology picture because the demo has none)
// and on the tiny sample, which has no Trekker content. The reference is what make-trekker.R counted from the source
// object, not from the file. Not covered: the info button (TRK-016) and the niche readout of the old page.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { frameShot, canvasBox, choose, closeSettings, FIXTURES, openOn, openSettings, paths, settled, snapshot, startBrowser, startMany, TINY, useTool, variant } from "./harness.mjs";

const SHOTS = process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t";
mkdirSync(SHOTS, { recursive: true });
const REFERENCE = path.join(FIXTURES, "trekker-reference.json");
const ref = JSON.parse(readFileSync(REFERENCE, "utf8"));
const FIXTURE = path.join(FIXTURES, "fixture-trekker.cnx");

let app;
let browser;
before(async () => {
  app = await startMany((tmp) => [
    { id: "k", name: "Trekker", dir: variant(tmp, FIXTURE, "k", () => undefined) },
    // the tiny sample has 60 nuclei, and one without any Trekker content
    { id: "a", name: "Alpha", dir: variant(tmp, TINY, "a", () => undefined) },
    { id: "n", name: "None", dir: variant(tmp, TINY, "n", (m) => ((m.trekker = null), (m.pages = m.pages.filter((p) => p !== "trekker")))) },
    // the same nuclei without a picture
    { id: "p", name: "No picture", dir: variant(tmp, FIXTURE, "p", (m) => ((m.trekker.image = null), (m.trekker.preset = null))) },
  ], "trekker");
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const open = async (id = "k") => {
  const page = await openOn(browser, app, `page=trekker&dataset=${id}`);
  await settled(page, 500);
  return page;
};
const slider = (page, label) => page.locator(".cnx-slider", { has: page.locator("label", { hasText: label }) }).locator("input[type=range]");
const view = async (page, name) => {
  await choose(page, "View", { Spatial: "Spatial only", UMAP: "UMAP only" }[name] ?? name);
  await page.waitForFunction((v) => window.__cnxProbe.controls().view === v, { Spatial: "space", UMAP: "umap", Transition: "morph", "Side by side": "pair" }[name]);
  await settled(page, 300);
};
const near = (a, b, rel = 1e-5) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
/** Where nucleus `row` is on the canvas, when one panel fills it. */
const pixelOf = async (page, s, row, panel = 0) => {
  const [[x, y]] = await page.evaluate(([p, r]) => window.__cnxProbe.coords(p, [r]), [panel, row]);
  const cam = s.panels[panel].camera;
  const b = await canvasBox(page);
  return [b.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * b.w, b.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * b.h];
};

describe("TRK-C-01 the page", () => {
  test("is listed only for a data set with Trekker content", async () => {
    for (const [id, has] of [["k", true], ["a", true], ["n", false]]) {
      const page = await openOn(browser, app, `dataset=${id}`);
      const names = await page.locator("nav[aria-label=Pages] button").evaluateAll((els) => els.map((e) => e.dataset.page));
      assert.equal(names.includes("trekker"), has, id);
      await page.close();
    }
  });
});

describe("TRK-C-02 both places side by side", () => {
  test("shows the same nuclei in a tissue panel and a UMAP panel, and a selection in either is the selection in both", async () => {
    const page = await open();
    let s = await snapshot(page);
    assert.equal(s.controls.view, "pair");
    assert.equal(s.panels.length, 2);
    assert.deepEqual(s.panels.map((p) => p.space), ["trekker:space", "trekker:umap"]);
    assert.equal(s.panels[0].nPoints, ref.n);
    assert.equal(s.panels[1].nPoints, ref.n);
    assert.deepEqual(await page.evaluate(() => window.__cnxProbe.drawnRows(0)), await page.evaluate(() => window.__cnxProbe.drawnRows(1)));
    await page.screenshot({ path: path.join(SHOTS, "trk-c02-pair.png") });
    // a box in the left panel (tissue), then one in the right (UMAP)
    await useTool(page, "Box");
    const b = await canvasBox(page);
    const box = async (x0, y0, x1, y1) => {
      await page.mouse.move(b.x + b.w * x0, b.y + b.h * y0);
      await page.mouse.down();
      await page.mouse.move(b.x + b.w * x1, b.y + b.h * y1, { steps: 6 });
      await page.mouse.up();
      await settled(page, 300);
    };
    await box(0.08, 0.2, 0.4, 0.7);
    s = await snapshot(page);
    const n = s.panels[0].nSelected;
    assert.ok(n > 0 && n < ref.n);
    assert.equal(s.panels[1].nSelected, n);
    assert.equal(s.selection.n, n);
    assert.equal(s.selection.rows.length, n);
    assert.match(await page.locator(".cnx-selection-bar .cnx-selection-count").first().innerText(), new RegExp(`^${n.toLocaleString("en-US")} cells selected$`));
    await page.screenshot({ path: path.join(SHOTS, "trk-c02-selected.png") });
    await frameShot(page, path.join(SHOTS, "frame-trekker.png"));
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await box(0.6, 0.2, 0.92, 0.7);
    s = await snapshot(page);
    assert.ok(s.panels[1].nSelected > 0);
    assert.equal(s.panels[0].nSelected, s.panels[1].nSelected);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("the views show one panel each, and the panels the data set's own positions", async () => {
    const page = await open();
    await view(page, "Spatial");
    await page.screenshot({ path: path.join(SHOTS, "spatial-only.png") });
    let s = await snapshot(page);
    assert.deepEqual(s.panels.map((p) => p.space), ["trekker:space"]);
    for (let k = 0; k < ref.rows.length; k++) {
      const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), ref.rows[k]);
      near(x, ref.xy[k][0]);
      near(y, ref.xy[k][1]);
    }
    await view(page, "UMAP");
    s = await snapshot(page);
    assert.deepEqual(s.panels.map((p) => p.space), ["trekker:umap"]);
    for (let k = 0; k < ref.rows.length; k++) {
      const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), ref.rows[k]);
      near(x, ref.umap[k][0]);
      near(y, ref.umap[k][1]);
    }
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRK-C-02 the tiny sample", () => {
  test("has the same nuclei in both panels", async () => {
    const page = await open("a");
    const s = await snapshot(page);
    assert.deepEqual(s.panels.map((p) => [p.space, p.nPoints]), [["trekker:space", 60], ["trekker:umap", 60]]);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRK-C-03 the transition", () => {
  test("moves the nuclei from the UMAP to the tissue by one number, and nothing is read or sent for it", async () => {
    const page = await open();
    await view(page, "Transition");
    assert.equal(await page.locator(".cnx-panel-label", { hasText: "UMAP → Spatial" }).count(), 1);
    let s = await snapshot(page);
    assert.deepEqual(s.panels.map((p) => p.space), ["trekker:transition"]);
    assert.equal(s.panels[0].label, "UMAP → Spatial");
    // the frame: one scale for both axes, the middles together, worked out from the source's bounds
    const [[ux0, ux1], [uy0, uy1]] = ref.umap_bounds;
    const [[tx0, tx1], [ty0, ty1]] = ref.xy_bounds;
    const scale = Math.min((tx1 - tx0) / (ux1 - ux0), (ty1 - ty0) / (uy1 - uy0));
    const dx = (tx0 + tx1) / 2 - (scale * (ux0 + ux1)) / 2;
    const dy = (ty0 + ty1) / 2 - (scale * (uy0 + uy1)) / 2;
    const before = { requests: s.requests.length, uploads: s.controls.gpu, spaces: s.stats.trekker.uploads, draws: s.panels[0].drawCount };
    for (const mix of [0, 0.5, 1, 0.25, 0]) {
      await slider(page, "UMAP").fill(String(mix));
      await page.waitForFunction((m) => window.__cnxProbe.controls().mix === m, mix);
      s = await snapshot(page);
      for (let k = 0; k < ref.rows.length; k++) {
        const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), ref.rows[k]);
        near(x, (ref.umap[k][0] * scale + dx) * (1 - mix) + ref.xy[k][0] * mix, 1e-4);
        near(y, (ref.umap[k][1] * scale + dy) * (1 - mix) + ref.xy[k][1] * mix, 1e-4);
      }
      if (mix === 0.5) await page.screenshot({ path: path.join(SHOTS, "trk-c03-half.png") });
    }
    s = await snapshot(page);
    // nothing was asked of the data set, no coordinates went to the GPU again, and the panel was drawn
    assert.equal(s.requests.length, before.requests);
    // what went to the GPU was the one flag byte of each nucleus per move (which are drawn and which are selected), and no
    // coordinates: one array of coordinates is eight bytes a nucleus
    const moves = 5;
    assert.equal(s.controls.gpu.bufferUploads - before.uploads.bufferUploads, moves);
    assert.equal(s.controls.gpu.bufferBytes - before.uploads.bufferBytes, moves * ref.n);
    assert.deepEqual(s.stats.trekker.uploads, before.spaces);
    assert.ok(s.panels[0].drawCount > before.draws);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRK-C-03 the transition, picked", () => {
  test("a click between the two places finds the nucleus that is drawn there", async () => {
    const page = await open();
    await view(page, "Transition");
    await slider(page, "UMAP").fill("0.5");
    await page.waitForFunction(() => window.__cnxProbe.controls().mix === 0.5);
    await settled(page, 300);
    const s = await snapshot(page);
    const row = ref.rows[3];
    const [px, py] = await pixelOf(page, s, row);
    await page.mouse.click(px, py);
    await page.locator("[data-inspector]").waitFor();
    // the nucleus found is drawn where the click was (another may lie on the same pixels, so the row itself is not asked)
    const s2 = await snapshot(page);
    const found = s2.stats.trekker.inspector.row;
    const [fx, fy] = await pixelOf(page, s2, found);
    const away = Math.hypot(fx - px, fy - py);
    assert.ok(away <= 6, `nucleus ${found} was found for a click at ${px},${py} but is drawn ${away.toFixed(1)} px away; the target was ${row}`);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRK-C-04 the colourings", () => {
  test("cell type by default, then a gene and a field, with the ranges the data gives", async () => {
    const page = await open();
    let s = await snapshot(page);
    assert.equal(s.controls.colourBy, "@type");
    assert.deepEqual(s.legend[0].items.map((i) => i.label).sort(), [...ref.cell_types].sort());
    for (const i of s.legend[0].items) assert.equal(i.count, ref.type_counts[i.label]);
    assert.equal(s.stats.trekker.clusters.length, ref.clusters.length);
    // a Trekker field: the range the data set declares for it
    const conf = ref.fields.find((f) => f.name === "position_confidence");
    await choose(page, "Colour by", "Position confidence");
    await page.waitForFunction(() => window.__cnxProbe.controls().colourBy.startsWith("field:"));
    s = await snapshot(page);
    assert.equal(s.panels[0].colorBy.kind, "number");
    near(s.panels[0].color.range[0], conf.min);
    near(s.panels[0].color.range[1], conf.max);
    assert.equal(s.legend.length, 0);
    assert.ok(await page.locator("[data-colourbar]").count() > 0);
    await page.screenshot({ path: path.join(SHOTS, "trk-c04-field.png") });
    // a gene: the data's own range
    await choose(page, "Colour by", "Gene expression");
    await page.locator("#cnx-trekker-gene").waitFor();
    await page.locator("#cnx-trekker-gene").fill(ref.gene);
    await page.locator("#cnx-trekker-gene").press("Enter");
    await page.waitForFunction((g) => window.__cnxProbe.panels()[0]?.colorBy.genes?.[0] === g, ref.gene);
    await settled(page, 400);
    s = await snapshot(page);
    near(s.panels[0].color.range[0], ref.gene_range[0]);
    near(s.panels[0].color.range[1], ref.gene_range[1]);
    assert.equal(s.panels[1].colorBy.genes[0], ref.gene);
    await page.screenshot({ path: path.join(SHOTS, "trk-c04-gene.png") });
    // the metadata column, Myelination first
    await choose(page, "Colour by", "Meta / analysis field");
    await page.waitForFunction(() => window.__cnxProbe.panels()[0]?.colorBy.column === "Myelination");
    s = await snapshot(page);
    near(s.panels[0].color.range[0], ref.myelination_range[0]);
    near(s.panels[0].color.range[1], ref.myelination_range[1]);
    assert.deepEqual(s.stats.trekker.metaChoices.sort(), [...ref.meta_numeric].sort());
    assert.deepEqual(s.errors, []);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a gene that the data set does not have colours nothing and is not an error", async () => {
    const page = await open();
    await choose(page, "Colour by", "Gene expression");
    await page.locator("#cnx-trekker-gene").fill("NoSuchGeneAnywhere");
    await page.locator("#cnx-trekker-gene").press("Enter");
    await settled(page, 300);
    const s = await snapshot(page);
    assert.deepEqual(s.errors, []);
    assert.equal(s.panels.length, 2);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRK-C-05 the cell inspector", () => {
  test("a click on a nucleus opens its inspector with the barcode, the place and the metadata, from files and not from R", async () => {
    const page = await open();
    await view(page, "Spatial");
    let s = await snapshot(page);
    assert.equal(await page.locator("[data-inspector]").count(), 0);
    assert.equal(await page.locator(".cnx-insights-head").getAttribute("aria-expanded"), "false");
    const k = 2;
    const [px, py] = await pixelOf(page, s, ref.rows[k]);
    await page.mouse.click(px, py);
    await page.locator("[data-inspector]").waitFor();
    await settled(page, 300);
    s = await snapshot(page);
    const r = s.stats.trekker.inspector;
    assert.equal(r.row, ref.rows[k]);
    assert.equal(r.barcode, ref.barcodes_first[k]);
    near(r.tissue[0], ref.xy[k][0]);
    near(r.umap[1], ref.umap[k][1]);
    assert.equal(r.title, ref.type_of_first[k]);
    assert.ok(Object.keys(r.meta).includes("Myelination"));
    assert.equal(r.positioning["bead noise"], `${Math.round(ref.conf_first.prop_noise[k] * 100)}%`);
    assert.equal(r.positioning["UMIs in the top bead cluster"], String(ref.conf_first.sb_umi_top[k]));
    assert.equal(r.positioning["spatial barcodes"], ref.conf_first.sb_total[k].toLocaleString("en-US"));
    assert.equal(await page.locator(".cnx-insights-head").getAttribute("aria-expanded"), "true");
    assert.match(await page.locator("[data-inspector]").innerText(), new RegExp(ref.barcodes_first[k]));
    assert.ok(!paths(s).some((p) => /derive/.test(p)), "no request to R");
    await page.locator(".cnx-insights").screenshot({ path: path.join(SHOTS, "trk-c05-inspector.png") });
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a nucleus that has evidence shows its picture, which can be enlarged; the others have none", async () => {
    const page = await open();
    await view(page, "Spatial");
    let s = await snapshot(page);
    const withIt = ref.evidence_rows[0];
    const [px, py] = await pixelOf(page, s, withIt);
    await page.mouse.click(px, py);
    await page.locator("[data-inspector]").waitFor();
    await settled(page, 300);
    s = await snapshot(page);
    assert.equal(s.stats.trekker.inspector.row, withIt);
    assert.equal(s.stats.trekker.inspector.evidence, true);
    assert.equal(s.stats.trekker.inspector.positioning["positioning evidence"], "recorded");
    const img = page.locator(".cnx-evidence img");
    await img.waitFor();
    assert.equal(await img.evaluate((e) => e.complete && e.naturalWidth > 0), true);
    // a click opens the picture large, in a dialog with the barcode (the old "Click to enlarge")
    await page.locator(".cnx-evidence").click();
    const big = page.locator("dialog[open] img.cnx-evidence-big");
    await big.waitFor();
    assert.equal(await big.evaluate((e) => e.complete && e.naturalWidth > 0), true);
    assert.ok((await big.boundingBox()).width > (await img.boundingBox()).width);
    assert.match(await page.locator("dialog[open]").innerText(), new RegExp(s.stats.trekker.inspector.barcode));
    await page.keyboard.press("Escape");
    await page.close();
  });
});

describe("TRK-C-06 the QC and Moran tabs", () => {
  test("the six cards have the source's numbers, the positions table its counts, and the Moran table its rows in order", async () => {
    const page = await open();
    await page.locator(".cnx-insights-head").click();
    await page.locator("[data-tab=qc]").click();
    const card = (label) => page.locator(`[data-card="${label}"]`);
    assert.equal(await card("Total nuclei").locator("strong").innerText(), ref.qc.total_nuclei.toLocaleString("en-US"));
    for (const [label, key] of [["In Trekker library", "pct_in_lib"], ["Valid spatial barcodes", "pct_valid_sb"], ["At least 1 location", "pct_positioned"], ["Confidently positioned", "pct_conf"], ["2+ locations", "pct_2plus"]]) {
      assert.equal(await card(label).locator("strong").innerText(), `${ref.qc[key].toFixed(2)}%`, label);
    }
    // against the vendor's reference lines: 62.4% > 40 passes, 22.6% is not under 20
    assert.equal(await card("Confidently positioned").getAttribute("data-state"), "ok");
    assert.equal(await card("2+ locations").getAttribute("data-state"), "warn");
    const rows = await page.locator("[data-table=positions] tbody tr").evaluateAll((trs) => trs.map((tr) => tr.children[1].textContent.replace(/,/g, "")));
    assert.deepEqual(rows.map(Number), [ref.qc.n_0, ref.qc.n_1, ref.qc.n_2, ref.qc.n_3, ref.qc.n_4p]);
    const prov = await page.locator("[data-table=provenance] dt").allInnerTexts();
    assert.deepEqual(prov, ref.provenance.map((p) => p.label));
    assert.equal(await page.locator("[data-table=examples] img").count(), ref.examples.length);
    await page.locator(".cnx-insights").screenshot({ path: path.join(SHOTS, "trk-c06-qc.png") });
    // Moran's I
    await page.locator("[data-tab=moran]").click();
    await page.locator("[data-table=moran]").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "moran.png") });
    const genes = await page.locator("[data-table=moran] tbody tr td:nth-child(2)").allInnerTexts();
    assert.deepEqual(genes, ref.moran.map((m) => m.gene));
    const ranks = await page.locator("[data-table=moran] tbody tr td:first-child").allInnerTexts();
    assert.deepEqual(ranks.map(Number), ref.moran.map((_, i) => i + 1));
    assert.equal(await page.locator("[data-table=moran] tbody tr:first-child td:nth-child(3)").innerText(), ref.moran[0].I.toFixed(4));
    await page.locator("[data-table=moran] tbody tr:first-child button").click();
    await page.waitForFunction((g) => window.__cnxProbe.panels()[0]?.colorBy.genes?.[0] === g, ref.moran[0].gene);
    const s = await snapshot(page);
    assert.equal(s.panels[0].colorBy.genes[0], ref.moran[0].gene);
    assert.equal(s.stats.trekker.moran, ref.moran.length);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRK-C-07 dissolving and marking", () => {
  test("a fifth of the nuclei, the least confidently placed, fade; the markers and the legend come with the switch; no request", async () => {
    const page = await open();
    await view(page, "Spatial");
    let s = await snapshot(page);
    const requests = s.requests.length;
    const rows = Array.from({ length: ref.n }, (_, i) => i);
    const before = await page.evaluate((r) => window.__cnxProbe.colorOf(0, r), rows);
    await openSettings(page);
    await slider(page, "Dissolve").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "mapping.png") });
    await slider(page, "Dissolve").fill("20");
    await page.waitForFunction(() => window.__cnxProbe.controls().dissolve === 20);
    const after = await page.evaluate((r) => window.__cnxProbe.colorOf(0, r), rows);
    const order = rows.slice().sort((a, b) => ref.conf_top_all[a] - ref.conf_top_all[b] || a - b);
    const expected = new Set(order.slice(0, 200));
    rows.forEach((r, i) => {
      assert.equal(after[i].length === 9, expected.has(r), `nucleus ${r}`);
      assert.equal(after[i].slice(0, 7), before[i].slice(0, 7));
    });
    await page.locator("label", { hasText: "Mark positioning evidence" }).locator("input").check();
    await page.waitForFunction(() => window.__cnxProbe.controls().evidence === true);
    s = await snapshot(page);
    assert.equal(s.stats.trekker.evidence.nuclei, ref.evidence_n);
    assert.equal(s.stats.trekker.dissolved, 200);
    assert.equal(s.requests.length, requests);
    await closeSettings(page);
    assert.ok(await page.locator("[data-note=evidence]").count() > 0);
    await page.screenshot({ path: path.join(SHOTS, "evidence.png") });
    await settled(page, 300);
    await page.screenshot({ path: path.join(SHOTS, "trk-c07-dissolve.png") });
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRK-C-08 the picture", () => {
  test("is behind the tissue only, at half opacity at first; showing, hiding and the opacity change nothing that is asked of the data set", async () => {
    const page = await open();
    await view(page, "Spatial");
    await page.waitForFunction(() => window.__cnxProbe.panels()[0]?.image?.level >= 0);
    let s = await snapshot(page);
    const img = s.panels[0].image;
    assert.equal(img.transform.opacity, 0.5);
    const requests = s.requests.length;
    await openSettings(page);
    await slider(page, "Picture opacity").fill("0.8");
    await page.waitForFunction(() => window.__cnxProbe.panels()[0]?.image.transform.opacity === 0.8);
    await page.locator("label", { hasText: "Show the picture" }).locator("input").uncheck();
    await page.waitForFunction(() => window.__cnxProbe.controls().picture.shown === false);
    await page.locator("label", { hasText: "Show the picture" }).locator("input").check();
    await page.waitForFunction(() => window.__cnxProbe.controls().picture.shown === true);
    await slider(page, "Rotation").fill("90");
    await page.waitForFunction(() => window.__cnxProbe.panels()[0]?.image.transform.rot === 90);
    await closeSettings(page);
    s = await snapshot(page);
    assert.equal(s.requests.length, requests);
    assert.equal(s.panels[0].image.id, img.id);
    await page.screenshot({ path: path.join(SHOTS, "trk-c08-picture.png") });
    // the UMAP has no picture
    await view(page, "UMAP");
    assert.equal((await snapshot(page)).panels[0].image, undefined);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a data set without a picture draws the points only and offers no picture controls", async () => {
    const page = await open("p");
    await view(page, "Spatial");
    const s = await snapshot(page);
    assert.equal(s.panels[0].image, undefined);
    assert.equal(s.controls.picture, null);
    await openSettings(page);
    assert.equal(await page.locator(".cnx-drawer[aria-label=Settings] label", { hasText: "Show the picture" }).count(), 0);
    await closeSettings(page);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

test("Trekker keeps both panel titles clear of the cell type legend", async () => {
  const page = await open();
  try {
    for (const width of [1440, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await settled(page, 500);
      const positions = await page.evaluate(() => {
        const row = document.querySelector(".cnx-legend-row");
        const labels = [...document.querySelectorAll(".cnx-panel-label")].filter(el => el.clientWidth);
        return {
          legend: row && Math.max(row.getBoundingClientRect().bottom, ...[...row.querySelectorAll("*")].map(el => el.getBoundingClientRect().bottom)),
          titles: labels.map(el => ({ text: el.textContent, top: el.getBoundingClientRect().top })),
        };
      });
      console.log(width, JSON.stringify(positions));
      await page.screenshot({path: path.join(SHOTS, `trekker-titles-${width}.png`)});
      assert.ok(positions.legend > 0);
      assert.deepEqual(positions.titles.map(t => t.text).sort(), ["Spatial", "UMAP"]);
      for (const title of positions.titles) assert.ok(title.top >= positions.legend, title.text);
    }
  } finally { await page.close(); }
});
