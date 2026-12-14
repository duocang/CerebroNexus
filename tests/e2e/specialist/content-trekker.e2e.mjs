// FP-09, numbers of the Trekker page (FP-06 acceptance): the page of the new Viewer on the exported Trekker demo
// (trekker-demo.cnx, 1,000 real nuclei) shows the numbers the OLD Viewer showed for the same object. The reference is
// tests/reference/content/pages/trekker-page.json, which the old implementation made (the old object read with the old
// classes, and what the old Viewer's Trekker and Linked views pages showed); no number in it comes from the new code.
// The data set is not in the repository (CNX_CONTENT_DATA, else Projects/data/large-examples/cnx-content): without it the
// file passes with the tests skipped.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { canvasBox, choose, openSettings, ROOT, settled, snapshot, startBrowser, startMany, openOn, useTool } from "./harness.mjs";

const DATA = [process.env.CNX_CONTENT_DATA, "C:/Users/wangx/Projects/data/large-examples/cnx-content", "/mnt/c/Users/wangx/Projects/data/large-examples/cnx-content"].find((d) => d !== undefined && d !== "" && existsSync(path.join(d, "trekker-demo.cnx", "manifest.json")));
const ref = JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", "content", "pages", "trekker-page.json"), "utf8"));
const skip = DATA === undefined ? "the data set trekker-demo.cnx is not on this machine" : false;

let app;
let browser;
let rows; // the cell (row of the data set) of each nucleus
before(async () => {
  if (skip) return;
  const dir = path.join(DATA, "trekker-demo.cnx");
  const buf = readFileSync(path.join(dir, "trekker", "rows.u32"));
  rows = new Uint32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
  app = await startMany(() => [{ id: "t", name: "Trekker demo", dir }], "trekker");
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const open = async (view) => {
  const page = await openOn(browser, app, "page=trekker&dataset=t", { width: 1440, height: 900 });
  await page.waitForFunction(() => window.__cnxProbe?.panels().length > 0);
  await settled(page, 500);
  if (view !== undefined) {
    await choose(page, "View", view);
    await settled(page, 400);
  }
  return page;
};
const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what ?? ""}: ${a} is not ${b} within ${tol}`);
const counts = (items) => Object.fromEntries(items.map((i) => [i.label, i.count]));
const text = (page, sel) => page.locator(sel).first().innerText();
/** The Moran's I the badge shows against the old page's (the old badge's value to six places; the same six-neighbour rule), and the three-place words the old badge wrote. */
async function moranIs(page, key, what, read = async (pg) => (await snapshot(pg)).stats.trekker.moranBadge) {
  const [words, raw] = ref.old_colour_bar[key].badge.split(" | ");
  await page.locator(".cnx-moran-badge").waitFor();
  const shown = (await text(page, ".cnx-moran-badge")).replace(/\s+/g, " ").trim();
  const value = (await read(page)).value;
  near(value, Number(raw), 5e-4, `Moran's I of ${what}`);
  assert.ok(shown.includes(words), `${what}: the badge says ${shown}, the old one said ${words}`);
}
/** The numbers of a text in order (thousands separators taken out), for texts the old and the new page word differently. */
const numbers = (s) => [...s.matchAll(/-?\d[\d,]*(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, "")));

describe("FP-06 the nuclei and the colourings against the old Viewer", { skip }, () => {
  test("two panels of 1,000 nuclei, the same nuclei, and the legend counts of the old page (cell types, clusters)", async () => {
    const page = await open();
    const s = await snapshot(page);
    assert.deepEqual(s.panels.map((p) => [p.space, p.nPoints]), [["trekker:space", ref.n], ["trekker:umap", ref.n]]);
    assert.deepEqual(await page.evaluate(() => window.__cnxProbe.drawnRows(0)), await page.evaluate(() => window.__cnxProbe.drawnRows(1)));
    assert.deepEqual(counts(s.legend[0].items), Object.fromEntries(ref.type_legend));
    assert.equal(s.stats.trekker.types.length, ref.type_legend.length);
    await choose(page, "Colour by", "Cluster");
    await settled(page, 400);
    const c = await snapshot(page);
    assert.deepEqual(counts(c.legend[0].items), Object.fromEntries(ref.cluster_legend));
    await page.close();
  });

  test("both places of nuclei 1, 2, 3, 71, 76, 250, 500 and 1000 are the old object's", async () => {
    const page = await open("Spatial only");
    for (const n of ref.nuclei) {
      const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), rows[n.n - 1]);
      near(x, n.x, 1e-3 * Math.abs(n.x), `x of ${n.n}`);
      near(y, n.y, 1e-3 * Math.abs(n.y), `y of ${n.n}`);
    }
    await choose(page, "View", "UMAP only");
    await settled(page, 400);
    for (const n of ref.nuclei) {
      const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), rows[n.n - 1]);
      near(x, n.ux, 1e-4 * Math.max(1, Math.abs(n.ux)), `ux of ${n.n}`);
      near(y, n.uy, 1e-4 * Math.max(1, Math.abs(n.uy)), `uy of ${n.n}`);
    }
    await page.close();
  });

  test("the colourings: the options of the old page, the ranges, and the Moran's I of the old badge", async () => {
    const page = await open();
    const s0 = await snapshot(page);
    // the old page's "Colour by": the fixed four, then one entry per Trekker field
    await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Colour by" }) }).locator("button").click();
    const options = await page.locator("[role=option]").allInnerTexts();
    await page.keyboard.press("Escape");
    assert.deepEqual([...options].sort(), ref.mode_labels.map((m) => m[1]).sort());
    assert.deepEqual(s0.stats.trekker.suggested, ref.gene_options);
    assert.equal(s0.stats.trekker.gene, ref.gene_default);
    assert.deepEqual([...s0.stats.trekker.metaChoices].sort(), [...ref.meta_options].sort());
    for (const [k, key] of [["spatial_purity", "mode:spatial_purity"], ["xspace_concordance", "mode:xspace_concordance"], ["position_confidence", "mode:position_confidence"]]) {
      const f = ref.fields[k];
      await choose(page, "Colour by", f.label);
      await settled(page, 500);
      const s = await snapshot(page);
      // the old page's bar ran over the bytes 0 to 255 (the range of the data); the new bar is the same range in the field's own numbers
      const lo = f.min + (f.bytes_min / 255) * (f.max - f.min);
      const hi = f.min + (f.bytes_max / 255) * (f.max - f.min);
      near(s.panels[0].color.range[0], lo, 1e-4, `${f.label} low`);
      near(s.panels[0].color.range[1], hi, 1e-4, `${f.label} high`);
      assert.match(ref.old_colour_bar[key].bar, new RegExp(`^${f.bytes_min.toFixed(1)} ${f.bytes_max.toFixed(1)} `));
      await moranIs(page, key, f.label);
    }
    // a numeric meta column
    await choose(page, "Colour by", "Meta / analysis field");
    await settled(page, 500);
    for (const [col, key, lo, hi] of [["Myelination", "meta:Myelination", -0.3, 1.7], ["nUMI", "meta:nUMI", 1391, 3529]]) {
      await choose(page, "Meta / analysis field", col);
      await settled(page, 500);
      const s = await snapshot(page);
      near(s.panels[0].color.range[0], lo, 0.05, `${col} low`);
      near(s.panels[0].color.range[1], hi, 0.05, `${col} high`);
      await moranIs(page, key, col);
    }
    // genes
    await choose(page, "Colour by", "Gene expression");
    await page.locator("#cnx-trekker-gene").waitFor();
    for (const g of ["Dgkb", "Plp1", "Snap25", "Gad1"]) {
      await page.locator("#cnx-trekker-gene").fill(g);
      await page.locator("#cnx-trekker-gene").press("Enter");
      await page.waitForFunction((x) => window.__cnxProbe.panels()[0]?.colorBy.genes?.[0] === x, g);
      await settled(page, 500);
      const s = await snapshot(page);
      const key = `gene:${g}`;
      const [oldLo, oldHi] = /^(\S+) (\S+) /.exec(ref.old_colour_bar[key].bar).slice(1).map(Number);
      near(s.panels[0].color.range[0], oldLo, 0.05, `${g} low`);
      near(s.panels[0].color.range[1], oldHi, 0.05, `${g} high`);
      await moranIs(page, key, g);
    }
    await page.screenshot({ path: path.join(process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t", "content-trekker-gene.png") });
    await page.close();
  });
});

describe("FP-06 the insights against the old page", { skip }, () => {
  test("the head has the three lines of the old page, and the tabs and the empty text are the old words", async () => {
    const page = await open();
    const head = page.locator(".cnx-insights-head");
    assert.equal((await head.innerText()).replace(/\s+/g, " ").trim().toUpperCase(), ref.insights.head.replace(/\s+/g, " ").trim().toUpperCase());
    assert.equal(await head.getAttribute("aria-expanded"), "false");
    await head.click();
    assert.deepEqual(await page.locator("[role=tab]").allInnerTexts(), ref.insights.tabs);
    assert.equal((await text(page, ".cnx-insights-empty")).trim(), ref.insights.empty);
    await page.close();
  });

  test("Data and QC has the six cards, the five-row table, the notes, the provenance lines and the headings of the old page", async () => {
    const page = await open();
    await page.locator(".cnx-insights-head").click();
    await page.locator("[data-tab=qc]").click();
    await page.locator("[data-card]").first().waitFor();
    const cards = await page.locator("[data-card]").evaluateAll((els) => els.map((e) => ({ text: e.innerText.replace(/\s+/g, " ").trim(), state: e.dataset.state })));
    assert.equal(cards.length, 6);
    // the old text of a card is "<label><value><note>" run together; the new has the same three parts, in the same order
    const oldCards = ref.qc.cards_text;
    cards.forEach((c, k) => {
      assert.deepEqual(numbers(c.text), numbers(oldCards.split(/(?=Total nuclei|In Trekker library|Valid spatial barcodes|At least 1 location|Confidently positioned|2\+ locations)/)[k]), `card ${k}: ${c.text}`);
      assert.equal(c.state, ref.qc.cards_html_states[k], `state of card ${k}`);
    });
    assert.equal(cards[0].text, "Total nuclei 11,886 single-nuclei library");
    assert.equal(cards[5].text, "2+ locations 22.56% ref <20% ← over");
    const rows = await page.locator("[data-table=positions] tbody tr").allInnerTexts();
    assert.equal(rows.length, 5);
    assert.deepEqual(rows.map((r) => r.replace(/\s+/g, " ").trim()).join("|"), "0 (unpositioned) 1,785 15.02% Excluded · coordinate is the 0,0 sentinel|1 7,420 62.43% Imported (incl. salvaged)|2 1,755 14.77% Excluded|3 527 4.43% Excluded|≥4 399 3.36% Excluded");
    const headings = await page.locator(".cnx-qc-sub, [data-table=positions] th").allInnerTexts();
    assert.deepEqual([...headings].sort(), [...ref.qc.headings].sort());
    // salvage: the numbers of the old sentence
    assert.deepEqual(numbers(await text(page, "[data-note=salvage]")), numbers(ref.qc.salvage_text.replace("The label must be vendor_confidently_positioned.", "")));
    // the range line: the old one named the demo's vendor, the new one says where the number is; the numbers are the same
    assert.deepEqual(numbers(await text(page, "[data-note=range]")), numbers(ref.qc.range_text));
    // provenance: what the data holds is shown, and a line it does not hold is said to be missing; the old page's text was fixed
    const prov = Object.fromEntries((await page.locator("[data-table=provenance] > *").allInnerTexts()).reduce((a, t, i, all) => (i % 2 === 0 ? a.concat([[t, all[i + 1]]]) : a), []));
    assert.equal(prov["Platform / assay"], ref.qc.raw.assay);
    assert.equal(prov["Sample ID"], ref.qc.raw.sample_id);
    assert.equal(prov["Tile ID"], ref.qc.raw.tile_id);
    assert.equal(prov["DBSCAN eps"], ref.qc.raw.eps);
    assert.equal(prov["minPts"], ref.qc.raw.min_sb);
    assert.equal(prov["Pipeline version"], "not provided");
    assert.equal(prov["Histology image"], "not provided");
    assert.equal(prov["Moran's I source"], "Upstream");
    assert.deepEqual(Object.keys(prov), ["Platform / assay", "Sample ID", "Tile ID", "Pipeline version", "Coordinate source", "Coordinate unit", "DBSCAN eps", "minPts", "Histology image", "Moran's I source"]);
    await page.screenshot({ path: path.join(process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t", "content-trekker-qc.png") });
    await page.close();
  });

  test("Moran's I table: the 12 rows of the old page, with rank, gene and four places, and the link that colours by the gene", async () => {
    const page = await open();
    await page.locator(".cnx-insights-head").click();
    await page.locator("[data-tab=moran]").click();
    const rowsText = await page.locator("[data-table=moran] tbody tr").evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll("td")].slice(0, 3).map((td) => td.innerText.trim())));
    assert.equal(rowsText.length, ref.moran.length);
    ref.moran.forEach((m, i) => assert.deepEqual(rowsText[i], [String(m.rank), m.gene, m.I.toFixed(4)]));
    assert.deepEqual(ref.moran_table_text.split("\n").map((l) => l.split(" ").slice(0, 3)), rowsText);
    await page.locator("[data-table=moran] tbody tr").nth(1).locator("button").click();
    await page.waitForFunction((g) => window.__cnxProbe.panels()[0]?.colorBy.genes?.[0] === g, ref.moran[1].gene);
    await page.close();
  });
});

describe("FP-06 the cell inspector and the neighbourhood against the old page", { skip }, () => {
  /** Clicks nucleus `n` (1-based) in the Spatial only view until the inspector is on it; the nuclei lie close, so the click is moved a little when another is found. */
  async function clickNucleus(page, n) {
    const row = rows[n - 1];
    const s = await snapshot(page);
    const cam = s.panels[0].camera;
    const b = await canvasBox(page);
    const [[x, y]] = await page.evaluate((r) => window.__cnxProbe.coords(0, [r]), row);
    const px = b.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * b.w;
    const py = b.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * b.h;
    const offsets = [[0, 0]];
    for (let r = 1; r <= 8; r++) for (let a = 0; a < 360; a += 45) offsets.push([Math.round(r * Math.cos((a * Math.PI) / 180)), Math.round(r * Math.sin((a * Math.PI) / 180))]);
    for (const [ox, oy] of offsets) {
      await page.mouse.click(px + ox, py + oy);
      await page.waitForTimeout(150);
      const r = await page.evaluate(() => window.__cnxProbe.stats().trekker.inspector?.row);
      if (r === row) {
        await page.locator("[data-inspector]").waitFor();
        return;
      }
    }
    assert.fail(`could not click nucleus ${n}`);
  }

  test("each of the eight nuclei: barcode, title, position, the positioning lines and the neighbours within 250 µm", async () => {
    const page = await open("Spatial only");
    await settled(page, 300);
    for (const n of ref.nuclei) {
      await clickNucleus(page, n.n);
      const rec = (await snapshot(page)).stats.trekker.inspector;
      assert.equal(rec.barcode, n.barcode);
      assert.equal(rec.title, n.type);
      const flat = (t) => t.replace(/\s+/g, " ").trim();
      const place = (label) => page.locator("[data-inspector] dt", { hasText: new RegExp(`^${label}$`) }).locator("xpath=following-sibling::dd[1]").innerText();
      // Position: the old card wrote "x,  y" with its number format (whole above a thousand, else one to three places)
      assert.equal(flat(await place("Spatial")), flat(n.old_card.position.physical), `physical position of ${n.n}`);
      // the old page read the UMAP place from a rounded store, so a value that lies on the edge of a rounding step (12.05 at one place) can show the other side of it
      const [a, b] = numbers(await place("UMAP")), [c, d] = numbers(n.old_card.position.umap);
      near(a, c, 0.11, `UMAP x of ${n.n}`);
      near(b, d, 0.11, `UMAP y of ${n.n}`);
      // Positioning: the old lines, in the old words and format
      const positioning = Object.fromEntries(Object.entries(rec.positioning));
      for (const [k, v] of Object.entries(n.old_card.positioning)) assert.equal(positioning[k], v, `${k} of ${n.n}`);
      assert.equal(rec.evidence, n.old_card.evidence_flag, `evidence of ${n.n}`);
      // the neighbours: by cell type while coloured by it, the nucleus itself not counted, the edge included
      assert.equal(rec.neighbourhood.total, n.niche_250.neighbours, `neighbours of ${n.n}`);
      assert.deepEqual(Object.fromEntries(rec.neighbourhood.rows.map((r) => [r.label, r.n])), n.niche_250.by_type, `neighbours of ${n.n} by type`);
      assert.match(await text(page, "[data-neighbourhood-total]"), new RegExp(`^${n.niche_250.neighbours} neighbours within 250 µm`));
    }
    // by cluster, as the old page counted when coloured by cluster
    await choose(page, "Colour by", "Cluster");
    await settled(page, 400);
    const last = ref.nuclei[0];
    await clickNucleus(page, last.n);
    const rec = (await snapshot(page)).stats.trekker.inspector;
    assert.equal(rec.title, last.old_card.title_by_cluster);
    assert.deepEqual(Object.fromEntries(rec.neighbourhood.rows.map((r) => [r.label, r.n])), last.niche_250.by_cluster);
    assert.match(await text(page, "[data-neighbourhood-total]"), /by cluster$/);
    await page.close();
  });

  test("a nucleus with positioning evidence shows its picture, and a click opens it large", async () => {
    const page = await open("Spatial only");
    const withEvidence = ref.nuclei.find((n) => n.old_card.evidence_flag);
    await clickNucleus(page, withEvidence.n);
    await page.locator(".cnx-evidence").click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor();
    assert.match(await dialog.innerText(), new RegExp(withEvidence.barcode));
    assert.ok(await dialog.locator("img").evaluate((i) => i.naturalWidth > 0));
    await page.keyboard.press("Escape");
    await page.close();
  });

  test("the radius changes the count as the old slider does, over the old range", async () => {
    const page = await open("Spatial only");
    await clickNucleus(page, 500);
    await openSettings(page);
    const slider = page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Niche radius" }) }).locator("input");
    assert.deepEqual([await slider.getAttribute("min"), await slider.getAttribute("max"), await slider.getAttribute("step"), await slider.inputValue()], ["50", "500", "25", "250"]);
    const raw = ref.nuclei.find((n) => n.n === 500);
    for (const radius of [100, 500, 50]) {
      await slider.fill(String(radius));
      await page.waitForFunction((r) => window.__cnxProbe.stats().trekker.inspector?.neighbourhood?.radius === r, radius);
      assert.equal((await snapshot(page)).stats.trekker.inspector.neighbourhood.total, raw.niche_radius[radius], `neighbours of nucleus 500 within ${radius}`);
    }
    await page.close();
  });
});

describe("FP-06 the tools and the selection of the old page", { skip }, () => {
  test("a box in the tissue selects the same nuclei in the UMAP, and the readout counts them", async () => {
    const page = await open();
    await useTool(page, "Box");
    const b = await canvasBox(page);
    await page.mouse.move(b.x + b.w * 0.1, b.y + b.h * 0.25);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w * 0.4, b.y + b.h * 0.7, { steps: 5 });
    await page.mouse.up();
    await settled(page, 300);
    const s = await snapshot(page);
    assert.ok(s.panels[0].nSelected > 0 && s.panels[0].nSelected < ref.n);
    assert.equal(s.panels[1].nSelected, s.panels[0].nSelected);
    await page.close();
  });
});

describe("FP-06 the Trekker panel of the Linked views page against the old page", { skip }, () => {
  const openLinked = async () => {
    const page = await openOn(browser, app, "page=linked_views&dataset=t", { width: 1440, height: 1100 });
    await page.waitForFunction(() => window.__cnxProbe?.panels().length > 1);
    await settled(page, 600);
    return page;
  };
  const linkedMoran = async (page) => (await snapshot(page)).controls.trekker.moran;
  const colour = async (page, name) => {
    await choose(page, "Colour by", name);
    await settled(page, 700);
  };
  /** Clicks nucleus `n` (1-based) in the Trekker panel, moving the click a little until the nucleus that was picked is the one asked for. */
  async function pickNucleus(page, n) {
    const row = rows[n - 1];
    // the card of the nucleus before may lie over this one
    const close = page.locator(".cnx-cellcard.cnx-pinned button", { hasText: /^Close$/ });
    if ((await close.count()) > 0) await close.first().click();
    const s = await snapshot(page);
    const at = s.panels.findIndex((p) => p.space === "trekker:space");
    const rect = s.controls.rects[at];
    const cam = s.panels[at].camera;
    const frame = await page.locator(".cnx-canvas-frame canvas").boundingBox();
    const [[x, y]] = await page.evaluate(([i, r]) => window.__cnxProbe.coords(i, [r]), [at, row]);
    const px = frame.x + rect.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * rect.width;
    const py = frame.y + rect.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * rect.height;
    const offsets = [[0, 0]];
    for (let r = 1; r <= 8; r++) for (let a = 0; a < 360; a += 45) offsets.push([Math.round(r * Math.cos((a * Math.PI) / 180)), Math.round(r * Math.sin((a * Math.PI) / 180))]);
    for (const [ox, oy] of offsets) {
      await page.mouse.click(px + ox, py + oy);
      await page.waitForTimeout(200);
      const got = await page.evaluate(() => window.__cnxProbe.controls().trekker.pick);
      if (got === row) return;
      if (got !== null) await page.mouse.click(px + ox, py + oy); // a second click on the same nucleus lifts the pick: put it back for the next try
    }
    assert.fail(`could not pick nucleus ${n}`);
  }

  test("opens on the projection and the nuclei on the tissue, as the old page did, with the head, the evidence marks and the insights of the old page", async () => {
    const page = await openLinked();
    const s = await snapshot(page);
    assert.deepEqual(s.panels.map((p) => p.space), ["projection:000", "trekker:space"]);
    assert.deepEqual(s.panels.map((p) => p.nPoints), [ref.n, ref.n]);
    assert.ok((await page.locator(".cnx-lk-pane-title").allInnerTexts()).includes("Physical (Trekker)"));
    // the old page opened with the marks on the nuclei that have a picture of their evidence
    assert.equal(s.controls.trekker.evidence, true);
    const button = page.locator(".cnx-panel-info-inline");
    assert.equal(await button.getAttribute("title"), "Trekker coordinate source, QC & Moran's I");
    assert.equal((await page.locator(".cnx-insights-head").innerText()).replace(/\s+/g, " ").trim().toUpperCase(), ref.insights.head.replace(/\s+/g, " ").trim().toUpperCase());
    await button.click();
    await page.locator("[data-card]").first().waitFor();
    assert.equal(await page.locator("[data-card]").count(), 6);
    assert.equal((await snapshot(page)).controls.trekker.insights.tab, "qc");
    await page.close();
  });

  test("the badge on the Trekker panel has the old page's Moran's I for a number and a gene, and none for a category", async () => {
    const page = await openLinked();
    assert.equal(await page.locator(".cnx-moran-badge").count(), 0);
    for (const [name, key] of [["Myelination", "meta:Myelination"], ["nUMI", "meta:nUMI"]]) {
      await colour(page, name);
      await moranIs(page, key, name, linkedMoran);
    }
    await colour(page, "Gene expression");
    await page.locator("#cnx-gene-input").fill("Dgkb");
    await page.locator("#cnx-gene-input").press("Enter");
    await page.waitForFunction(() => window.__cnxProbe.controls().trekker.moran?.label === "Dgkb");
    await moranIs(page, "gene:Dgkb", "Dgkb", linkedMoran);
    await page.locator(".cnx-moran-badge").click();
    assert.match(await text(page, "dialog[open]"), /Spatial pattern/);
    await page.keyboard.press("Escape");
    await colour(page, "cluster group");
    assert.equal(await page.locator(".cnx-moran-badge").count(), 0);
    await page.close();
  });

  test("a click on a nucleus: the status, the niche by the colouring and the inspector are the old page's, for each of the eight nuclei", async () => {
    const page = await openLinked();
    await colour(page, "cluster group");
    for (const n of ref.nuclei) {
      await pickNucleus(page, n.n);
      await page.waitForFunction((r) => window.__cnxProbe.controls().trekker.inspector?.row === r && window.__cnxProbe.controls().trekker.niche !== null, rows[n.n - 1]);
      const t = (await snapshot(page)).controls.trekker;
      assert.equal(t.niche.neighbours, n.niche_250.neighbours, `neighbours of ${n.n}`);
      assert.deepEqual(Object.fromEntries(t.niche.levels.map((l) => [l.level, l.count])), n.niche_250.by_cluster, `by cluster of ${n.n}`);
      assert.equal(t.inspector.barcode, n.barcode);
      assert.equal(t.inspector.title, n.old_card.title_by_cluster);
      assert.equal(t.insights.open, true);
      // the old words of the readout and of the status
      assert.equal((await text(page, '[data-readout="niche"] h3')).replace(/\s+/g, " ").trim(), `Niche of picked nucleus ${n.niche_250.neighbours} neighbours within 250 µm · by cluster`);
      const status = (await text(page, '[data-pick="true"]')).replace(/\s+/g, " ").trim();
      assert.ok(status.startsWith("ACTIVE CELL") || status.startsWith("Active cell"), status);
      assert.ok(status.includes(`Picked nucleus ${n.barcode}`) && status.includes(`${n.niche_250.neighbours} neighbours within 250 µm`) && status.includes("Single-cell neighbourhood") && status.includes(n.old_card.title_by_cluster), status);
      // the inspector's own lines: the place and the positioning, as the old card wrote them
      const dd = (label) => page.locator("[data-inspector] dt", { hasText: new RegExp(`^${label}$`) }).locator("xpath=following-sibling::dd[1]").innerText();
      assert.equal((await dd("Spatial")).replace(/\s+/g, " "), n.old_card.position.physical.replace(/\s+/g, " "));
      for (const [k, v] of Object.entries(n.old_card.positioning)) assert.equal(t.inspector.positioning[k], v, `${k} of ${n.n}`);
    }
    // the niche of nothing: a click on empty space lifts the pick, the status and the inspector go
    await page.screenshot({ path: path.join(process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t", "content-trekker-linked-pick.png") });
    await page.locator('[data-pick="true"] button').click();
    const after = (await snapshot(page)).controls.trekker;
    assert.equal(after.pick, null);
    assert.equal(after.inspector, null);
    assert.equal(await page.locator('[data-pick="true"]').count(), 0);
    await page.close();
  });
});
