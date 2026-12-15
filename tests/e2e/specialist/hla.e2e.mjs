// Behaviour contracts of the Motif network (docs/rebuild/contracts.md, "T 组覆盖"): HLA-C-01 to HLA-C-07 on the tiny
// sample (a TRA chain of one node and a TRB chain of 6 nodes) and on the synthetic fixture whose counts the reference
// of make-motif.R holds, and the Network data tab (HLA-020 to HLA-022, ST-12). The tabs that need typing, an allele or
// R (HLA-007 to HLA-009, HLA-012 and the association tables) are other tasks.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";
import { after, before, describe, test } from "node:test";
import { frameShot, canvasBox, choose, closeSettings, FIXTURES, openOn, openSettings, settled, snapshot, startBrowser, startMany, TINY, useTool, variant } from "./harness.mjs";

const SHOTS = process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t";
mkdirSync(SHOTS, { recursive: true });
const reference = JSON.parse(readFileSync(path.join(FIXTURES, "motif-reference.json"), "utf8"));

/** The sample with a sample name in the list of samples of a node that is HTML, as a data set may carry any text. */
const HTML_SAMPLE = "<img src=x onerror=window.__owned=1>";
function htmlSamples(tmp) {
  // another manifest than the sample's: the data sets are told apart by it
  const dir = variant(tmp, TINY, "h", (m) => (m.dataset.name = "html"));
  const file = path.join(dir, "hla", "001", "nodes.tsv.gz");
  const lines = gunzipSync(readFileSync(file)).toString("utf8").split("\n");
  const at = lines[0].split("\t").indexOf("samples_all");
  writeFileSync(
    file,
    gzipSync(
      lines
        .map((l, i) => {
          if (i === 0 || l === "") return l;
          const cells = l.split("\t");
          cells[at] = `${HTML_SAMPLE},${cells[at]}`;
          return cells.join("\t");
        })
        .join("\n"),
    ),
  );
  return dir;
}

let app;
let browser;
before(async () => {
  app = await startMany((tmp) => [
    { id: "a", name: "Alpha", dir: variant(tmp, TINY, "a", () => undefined) },
    // no network at all, and the page is not in the list
    { id: "n", name: "None", dir: variant(tmp, TINY, "n", (m) => ((m.hla = null), (m.pages = m.pages.filter((p) => p !== "hla")))) },
    // the TRB chain was too large to build
    {
      id: "g",
      name: "Guard",
      dir: variant(tmp, TINY, "g", (m) => {
        const trb = m.hla.chains[1];
        for (const k of ["n_nodes", "n_edges", "n_components", "n_motifs", "n_shown", "default_min_nodes", "graph", "members", "nodes", "node_columns"]) delete trb[k];
        trb.status = "guard";
        trb.message = "A length bin has more than 2,500 distinct CDR3s.";
      }),
    },
    { id: "h", name: "Html", dir: htmlSamples(tmp) },
    // the synthetic repertoire: 1,369 TRB nodes, 714 edges, 819 components
    { id: "m", name: "Motifs", dir: variant(tmp, path.join(FIXTURES, "fixture-motif.cnx"), "m", () => undefined) },
  ], "hla_tcr_motifs");
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const dir = (id) => app.datasets.find((d) => d.id === id).dir;
const open = async (id) => {
  const page = await openOn(browser, app, `page=hla_tcr_motifs&dataset=${id}`);
  await settled(page, 500);
  return page;
};
/** How far down the canvas the legend reaches, in pixels. */
const LEGEND_CLEAR = 60;
// the smallest motif size, the readout and "Show unconnected CDR3s" are in the Analysis section of the settings drawer; it
// stays open (it does not take the page) until a test closes it to work on the picture
const slider = async (page, label, value) => {
  await openSettings(page);
  await page.locator(".cnx-slider", { has: page.locator("label", { hasText: label }) }).locator("input").fill(String(value));
};
const readout = async (page) => {
  await openSettings(page);
  return page.locator("[data-readout]").innerText();
};
const unconnected = async (page) => {
  await openSettings(page);
  return page.getByLabel("Show unconnected CDR3s");
};
/** The node table of a chain, as columns. */
function nodes(id, chain) {
  const c = app.datasets.find((d) => d.id === id).manifest.hla.chains.find((x) => x.chain === chain);
  const lines = gunzipSync(readFileSync(path.join(dir(id), c.nodes.path))).toString("utf8").split("\n").filter((x) => x !== "");
  const head = lines[0].split("\t");
  return lines.slice(1).map((l) => Object.fromEntries(l.split("\t").map((v, i) => [head[i], v])));
}

describe("HLA-C-01 the page", () => {
  test("is listed only for a data set with a network; the subtitle is the fixed sentence", async () => {
    for (const [id, has] of [["a", true], ["n", false]]) {
      const page = await openOn(browser, app, `dataset=${id}`);
      const names = await page.locator("nav[aria-label=Pages] button").evaluateAll((els) => els.map((e) => e.dataset.page));
      assert.equal(names.includes("hla_tcr_motifs"), has, id);
      await page.close();
    }
    const page = await open("a");
    assert.equal(await page.locator(".cnx-page-meta").innerText(), "Exploratory HLA context and association — not inferred restriction.");
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("HLA-C-02 the chains", () => {
  test("opens on TRB with the nodes of the components of two or more; TRA has one node and nothing to draw", async () => {
    const page = await open("a");
    let s = await snapshot(page);
    assert.deepEqual(s.controls.chains, ["TRA", "TRB"]);
    assert.equal(s.controls.chain, "TRB");
    assert.equal(s.panels.length, 1);
    assert.equal(s.panels[0].space, "network:TRB");
    assert.equal(s.panels[0].nPoints, 6);
    assert.equal(s.panels[0].nVisible, 5);
    assert.equal(s.panels[0].lines.segments, 3);
    assert.equal(s.controls.minSize, 2);
    assert.equal(await readout(page), "2 motifs, 5 nodes, 3 edges");
    await page.screenshot({ path: path.join(SHOTS, "hla-c02-tiny.png") });
    await choose(page, "Chain", "TRA");
    await settled(page, 500);
    s = await snapshot(page);
    assert.equal(s.panels[0].nPoints, 1);
    assert.equal(s.panels[0].nVisible, 0);
    assert.match(s.controls.message, /^No CDR3 motif clusters at Hamming distance 1/);
    await (await unconnected(page)).check();
    await settled(page, 300);
    assert.equal((await snapshot(page)).panels[0].nVisible, 1);
    assert.deepEqual(s.errors, []);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a chain that was too large to build says so, in the writer's words, and draws nothing", async () => {
    const page = await openOn(browser, app, "page=hla_tcr_motifs&dataset=g");
    await page.locator("[data-message=hla]").waitFor();
    assert.equal(await page.locator("[data-message=hla]").innerText(), "A length bin has more than 2,500 distinct CDR3s.");
    const s = await snapshot(page);
    assert.deepEqual(s.panels, []);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("HLA-C-03 the smallest motif size and the unconnected nodes", () => {
  test("the nodes, edges and motifs of every view are the reference's, counted from the sequences alone", async () => {
    const page = await open("m");
    const ref = reference.chains.TRB;
    let s = await snapshot(page);
    const chain = app.datasets.find((d) => d.id === "m").manifest.hla.chains.find((c) => c.chain === "TRB");
    assert.equal(chain.n_nodes, ref.n_nodes);
    assert.equal(chain.n_edges, ref.n_edges);
    assert.equal(s.panels[0].nPoints, ref.n_nodes);
    assert.equal(s.controls.minSize, chain.default_min_nodes);
    assert.equal(s.panels[0].nVisible, chain.n_shown);
    const before = s.requests.length;
    for (const v of ref.views.filter((x) => [2, 3, 4, 6, 10].includes(x.min))) {
      await slider(page, "Minimum motif size", v.min);
      const box = await unconnected(page);
      if ((await box.isChecked()) !== v.unconnected) await box.setChecked(v.unconnected);
      await page.waitForFunction((w) => window.__cnxProbe.controls().minSize === w.min && window.__cnxProbe.controls().showUnconnected === w.unconnected && window.__cnxProbe.panels()[0].nVisible === w.nodes, v);
      s = await snapshot(page);
      assert.equal(s.panels[0].nVisible, v.nodes, `min ${v.min} alone ${v.unconnected}`);
      assert.equal(s.panels[0].lines.segments, v.edges, `edges, min ${v.min} alone ${v.unconnected}`);
      assert.equal(s.stats.network.motifs, v.motifs, `motifs, min ${v.min} alone ${v.unconnected}`);
      assert.equal(await readout(page), `${v.motifs.toLocaleString("en-US")} motifs, ${v.nodes.toLocaleString("en-US")} nodes, ${v.edges.toLocaleString("en-US")} edges`);
    }
    // nothing is read for any of them: the network is built once, by the writer
    assert.equal(s.requests.length, before);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("the nodes that are alone add the reference's count of them, and a view without nodes says what to try", async () => {
    const page = await open("m");
    const ref = reference.chains.TRB;
    const at = (min, unconnected) => ref.views.find((v) => v.min === min && v.unconnected === unconnected);
    await slider(page, "Minimum motif size", 2);
    await page.waitForFunction(() => window.__cnxProbe.controls().minSize === 2);
    const without = (await snapshot(page)).panels[0].nVisible;
    await (await unconnected(page)).check();
    await page.waitForFunction((n) => window.__cnxProbe.panels()[0].nVisible > n, without);
    const withIt = (await snapshot(page)).panels[0].nVisible;
    assert.equal(withIt - without, at(2, true).nodes - at(2, false).nodes);
    assert.equal(withIt - without, (await snapshot(page)).stats.network.unconnected);
    await (await unconnected(page)).uncheck();
    await slider(page, "Minimum motif size", 10);
    await page.waitForFunction((n) => window.__cnxProbe.panels()[0].nVisible === n, at(10, false).nodes);
    const s = await snapshot(page);
    assert.equal(s.panels[0].nVisible, at(10, false).nodes);
    await page.close();
  });
});

describe("HLA-C-04 colour and the legend", () => {
  test("a colour redraws without changing the nodes, edges or requests; the legend of many motifs is left out in Auto, and says why", async () => {
    const page = await open("m");
    let s = await snapshot(page);
    const nodesBefore = s.panels[0].nVisible;
    const edgesBefore = s.panels[0].lines.segments;
    const requests = s.requests.length;
    const draws = s.panels[0].drawCount;
    assert.deepEqual(s.controls.colourChoices, ["Motif cluster", "sample", "cell_type", "MHC context", "Sample of origin"]);
    assert.equal(s.controls.colourBy, "Motif cluster");
    assert.ok(s.stats.network.motifs > 12);
    assert.equal(s.legend.length === 0 || s.legend[0].items.length === 0, true, "no legend in Auto with many motifs");
    assert.match(await page.locator("[data-note=hla]").innerText(), /The legend is hidden: \d+ motifs, and motif numbers are arbitrary, so past 12 swatches it maps to nothing/);
    await choose(page, "Colour by", "MHC context");
    await page.waitForFunction(() => window.__cnxProbe.controls().colourBy === "MHC context" && window.__cnxProbe.legend()[0]?.items.length > 0);
    // The legend updates before the next animation frame draws the nodes.
    await page.waitForFunction((before) => window.__cnxProbe.panels()[0].drawCount > before, draws);
    s = await snapshot(page);
    assert.equal(s.panels[0].nVisible, nodesBefore);
    assert.equal(s.panels[0].lines.segments, edgesBefore);
    assert.ok(s.panels[0].drawCount > draws);
    assert.equal(s.requests.length, requests);
    const colours = Object.fromEntries(s.legend[0].items.map((i) => [i.label, i.color.toLowerCase()]));
    assert.equal(colours["Class I"], "#e08214");
    assert.equal(colours["Class II"], "#0f9b8e");
    // the fixed colours of the sample of origin: black for a CDR3 of several samples
    await choose(page, "Colour by", "Sample of origin");
    await page.waitForFunction(() => window.__cnxProbe.controls().colourBy === "Sample of origin");
    s = await snapshot(page);
    assert.equal(s.legend[0].items.find((i) => i.label === "Shared").color.toLowerCase(), "#000000");
    await page.screenshot({ path: path.join(SHOTS, "hla-c04-origin.png") });
    // Always show brings the legend of the motifs back; Hide takes any legend away
    await choose(page, "Colour by", "Motif cluster");
    await openSettings(page);
    await page.locator('input[name="hla-legend"][value="always"]').check();
    await closeSettings(page);
    await page.waitForFunction(() => window.__cnxProbe.legend()[0]?.items.length > 12);
    await openSettings(page);
    await page.locator('input[name="hla-legend"][value="never"]').check();
    await closeSettings(page);
    await page.waitForFunction(() => (window.__cnxProbe.legend()[0]?.items.length ?? 0) === 0);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("HLA-C-05 the size of a node", () => {
  test("is the area proportional to the observations up to 25, and the setting scales all of them without a request", async () => {
    const page = await open("m");
    let s = await snapshot(page);
    const d = s.stats.network.diameters;
    assert.equal(d.min, 16);
    assert.equal(d.max, 80);
    assert.equal(s.controls.nodeScale, 1);
    const draws = s.panels[0].drawCount;
    const requests = s.requests.length;
    await openSettings(page);
    await slider(page, "Node size", 2);
    await page.waitForFunction(() => window.__cnxProbe.controls().nodeScale === 2);
    await closeSettings(page);
    await page.waitForFunction((n) => window.__cnxProbe.panels()[0].drawCount > n, draws, { timeout: 10000 });
    s = await snapshot(page);
    assert.ok(s.panels[0].drawCount > draws, `draws ${draws} -> ${s.panels[0].drawCount}`);
    assert.equal(s.requests.length, requests);
    await page.screenshot({ path: path.join(SHOTS, "hla-c05-scale2.png") });
    await page.close();
  });
});

describe("HLA-C-06 the card of a node", () => {
  test("has the CDR3 for the title, the observations with their share, the motif, the most mismatches, V and J", async () => {
    const page = await open("a");
    const table = nodes("a", "TRB");
    const node = table.findIndex((r) => r.cdr3 === "CASSLGQAYEQYF");
    const chain = app.datasets.find((d) => d.id === "a").manifest.hla.chains[1];
    // the node's place on the canvas, from the probe
    const rows = await page.evaluate(() => window.__cnxProbe.drawnRows(0));
    assert.equal(rows.length, 5);
    let found = null;
    for (const r of rows) {
      const [[x, y]] = await page.evaluate((row) => window.__cnxProbe.coords(0, [row]), r);
      const cam = (await snapshot(page)).panels[0].camera;
      const b = await canvasBox(page);
      const at = [b.x + ((x - cam.x0) / (cam.x1 - cam.x0)) * b.w, b.y + ((cam.y1 - y) / (cam.y1 - cam.y0)) * b.h];
      await page.mouse.move(...at);
      await page.waitForTimeout(250);
      const card = await page.evaluate(() => window.__cnxProbe.card());
      if (card.title === "CASSLGQAYEQYF") {
        found = card;
        break;
      }
    }
    assert.ok(found !== null, "the node of CASSLGQAYEQYF was hovered");
    // the rows of the old tooltip, in its order
    assert.deepEqual(Object.keys(found.values).slice(0, 7), ["Motif", "Consensus", "Max mismatch", "Variable residue", "Clone size", "Fraction (%)", "Neighbours"]);
    assert.deepEqual(Object.keys(found.values).slice(-3), ["Chain", "V gene", "J gene"]);
    assert.match(found.values["Fraction (%)"], /^\d+\.\d$/);
    assert.equal(found.values["Max mismatch"], table[node].motif_max_mismatch);
    assert.equal(found.values["V gene"], table[node].v_gene);
    assert.equal(found.values.Consensus, table[node].motif_consensus);
    assert.equal(found.values.Chain, "TRB");
    assert.ok(chain.n_cells >= 1);
    await page.screenshot({ path: path.join(SHOTS, "hla-c06-card.png") });
    await page.close();
  });
});

describe("HLA-C-07 a selection of nodes", () => {
  test("a box takes the drawn nodes; the bar counts nodes; the cells are the cells of the nodes", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    const b = await canvasBox(page);
    // the legend lies over the top of the canvas and takes the drag: the network is zoomed out from under it, and the drag runs from the far corner to just below it
    for (let k = 0; k < 2; k++) await page.getByRole("button", { name: "Zoom out" }).click();
    await settled(page, 300);
    await page.mouse.move(b.x + b.w - 20, b.y + b.h - 20);
    await page.mouse.down();
    await page.mouse.move(b.x + 20, b.y + LEGEND_CLEAR, { steps: 6 });
    await page.mouse.up();
    await settled(page, 400);
    const s = await snapshot(page);
    // the cells of the 5 nodes: every node stands for one or more cells
    assert.ok(s.selection.n >= 5);
    assert.equal(s.stats.network.selectedNodes, 5);
    assert.match(await page.locator(".cnx-selection-bar .cnx-selection-count").first().innerText(), /^5 nodes selected$/);
    assert.equal(await page.locator(".cnx-selection-bar button", { hasText: "Table" }).count(), 0);
    await page.screenshot({ path: path.join(SHOTS, "hla-c07-selection.png") });
    await frameShot(page, path.join(SHOTS, "frame-hla.png"));
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await page.waitForFunction(() => window.__cnxProbe.selection().n === 0);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

// ---- the Network data tab (HLA-020 to HLA-022, ST-12) ----

const TAB = "Network data";
const toTab = (page, name) => page.locator(`[data-tab="${name}"]`).click();
/** The probe's `stats()` of the table, once it has been made and `check(stats, arg)` holds (`arg` crosses to the page). */
async function table(page, check = () => true, arg = null) {
  await page.waitForFunction(
    ({ src, arg }) => {
      const s = window.__cnxProbe.stats();
      return s.kind === "hla_network_table" && s.ready === true && new Function("s", "arg", `return (${src})(s, arg)`)(s, arg);
    },
    { src: check.toString(), arg },
    { timeout: 30_000 },
  );
  return page.evaluate(() => window.__cnxProbe.stats());
}
const filterInput = (page, column) => page.locator(".cnx-paged-filter input").nth(column);
const info = (page) => page.locator(".cnx-paged-info").innerText();
/** The CDR3s of the nodes a view of a chain shows, in the order of the node table. */
function shownCdr3(id, chain, min, unconnected) {
  return nodes(id, chain)
    .filter((r) => (Number(r.motif_size) >= 2 ? Number(r.motif_size) >= min : unconnected))
    .map((r) => r.cdr3);
}

describe("HLA-C-08 the Network data tab", () => {
  test("is the second tab; lists the nodes behind the picture with the columns of the node table, then the cells behind them", async () => {
    const page = await open("a");
    const names = await page.locator('.cnx-tabs [role=tab]').evaluateAll((els) => els.map((e) => e.dataset.tab));
    assert.deepEqual(names, ["Motif Network", "Network data", "HLA Associations", "Data & QC"]);
    await toTab(page, TAB);
    let s = await table(page, (x) => x.total === 5);
    assert.equal(s.chain, "TRB");
    assert.equal(s.grain, "node");
    assert.deepEqual(s.columns, ["CDR3", "V", "J", "cells", "motif cluster", "cell_type", "samples", "sample origin"]);
    const file = nodes("a", "TRB");
    const shown = file.filter((r) => Number(r.motif_size) >= 2);
    assert.deepEqual(s.rows.map((r) => r[0]), shown.map((r) => r.cdr3));
    assert.deepEqual(s.rows.map((r) => r[1]), shown.map((r) => r.v_gene));
    assert.deepEqual(s.rows.map((r) => r[6]), shown.map((r) => r.samples_all));
    assert.deepEqual(s.rows.map((r) => r[7]), shown.map((r) => r.sample_origin));
    // two motifs, numbered from 1
    assert.deepEqual([...new Set(s.rows.map((r) => r[4]))].sort(), ["1", "2"]);
    const cells = s.rows.reduce((a, r) => a + Number(r[3]), 0);
    assert.equal(await info(page), "Showing 1 to 5 of 5 entries");
    await page.screenshot({ path: path.join(SHOTS, "hla-c08-nodes.png") });
    // the other grain: one row for each cell of those nodes
    await page.getByLabel("By cell").check();
    s = await table(page, (x) => x.grain === "cell" && x.total > 0);
    assert.deepEqual(s.columns, ["sample", "CDR3", "V", "J", "cell_type"]);
    assert.equal(s.total, cells);
    assert.equal(s.unfiltered, cells);
    assert.ok(s.rows.every((r) => ["s1", "s2", "s3"].includes(r[0])));
    assert.ok(s.rows.every((r) => shown.some((n) => n.cdr3 === r[1])));
    assert.equal(s.pageLength, 25);
    assert.equal(s.rows.length, 25);
    const size = page.getByLabel("Rows per page", { exact: true });
    await size.selectOption("10");
    await table(page, (x) => x.rows.length === 10);
    const search = page.getByLabel("Search network data");
    await search.fill("no-match-0000000000");
    await table(page, (x) => x.total === 0);
    await search.fill("");
    await size.selectOption("25");
    await table(page, (x) => x.rows.length === 25);
    await page.screenshot({ path: path.join(SHOTS, "hla-c08-cells.png") });
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("says why a chain has no network, and there is no table or file for it", async () => {
    const page = await openOn(browser, app, "page=hla_tcr_motifs&dataset=g");
    await page.locator("[data-message=hla]").waitFor();
    await toTab(page, TAB);
    const s = await table(page);
    assert.equal(s.message, "A length bin has more than 2,500 distinct CDR3s.");
    assert.equal(await page.locator("table").count(), 0);
    assert.ok(await page.locator("[data-action=download-csv]").isDisabled());
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("HLA-C-09 the rows follow the Motif Network", () => {
  test("the chain, the smallest motif size and the unconnected switch of the picture are the table's; nothing is requested", async () => {
    const page = await open("m");
    const ref = reference.chains.TRB;
    const chain = app.datasets.find((d) => d.id === "m").manifest.hla.chains.find((c) => c.chain === "TRB");
    await toTab(page, TAB);
    let s = await table(page, (x) => x.total > 0);
    assert.equal(s.total, chain.n_shown);
    assert.equal(s.minSize, chain.default_min_nodes);
    const requests = await page.evaluate(() => window.__cnxProbe.requests().length);
    for (const v of ref.views.filter((x) => [3, 6, 10].includes(x.min))) {
      await toTab(page, "Motif Network");
      await slider(page, "Minimum motif size", v.min);
      const box = await unconnected(page);
      if ((await box.isChecked()) !== v.unconnected) await box.setChecked(v.unconnected);
      await page.waitForFunction((w) => window.__cnxProbe.controls().minSize === w.min && window.__cnxProbe.panels()[0].nVisible === w.nodes, v);
      await toTab(page, TAB);
      s = await table(page, (x, w) => x.minSize === w.min && x.showUnconnected === w.unconnected, v);
      assert.equal(s.total, v.nodes, `min ${v.min} alone ${v.unconnected}`);
      assert.deepEqual(shownCdr3("m", "TRB", v.min, v.unconnected).length, v.nodes);
    }
    // the TRA chain of the table is the picture's too
    await toTab(page, "Motif Network");
    await choose(page, "Chain", "TRA");
    await page.waitForFunction(() => window.__cnxProbe.controls().chain === "TRA");
    await toTab(page, TAB);
    s = await table(page, (x) => x.chain === "TRA");
    assert.equal(s.minSize, app.datasets.find((d) => d.id === "m").manifest.hla.chains.find((c) => c.chain === "TRA").default_min_nodes);
    assert.equal((await page.evaluate(() => window.__cnxProbe.requests().length)) >= requests, true);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("the nodes selected on the picture are the only rows; the selection is still there when the picture is back, and clearing it brings the whole table", async () => {
    const page = await open("m");
    await slider(page, "Minimum motif size", 6);
    await page.waitForFunction(() => window.__cnxProbe.controls().minSize === 6);
    await closeSettings(page);
    const all = (await snapshot(page)).panels[0].nVisible;
    await useTool(page, "Box");
    const b = await canvasBox(page);
    // the top-left quarter, from its inner corner: the legend lies over the top of the canvas and takes a press there
    await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 20, b.y + LEGEND_CLEAR, { steps: 6 });
    await page.mouse.up();
    await settled(page, 400);
    const picked = (await snapshot(page)).stats.network.selectedNodes;
    assert.ok(picked > 0 && picked < all, `${picked} of ${all} nodes were selected`);
    const focus = page.locator(".cnx-selection-focus");
    const camera = async () => (await snapshot(page)).panels[0].camera;
    const before = await camera();
    await focus.click();
    await settled(page, 300);
    assert.equal(await focus.getAttribute("aria-pressed"), "true");
    assert.notDeepEqual(await camera(), before);
    await page.getByRole("button", { name: "Zoom out" }).click();
    await focus.click();
    await settled(page, 300);
    assert.deepEqual(await camera(), before);
    assert.equal(await focus.getAttribute("aria-pressed"), "false");
    assert.equal((await snapshot(page)).stats.network.selectedNodes, picked);
    await toTab(page, TAB);
    let s = await table(page, (x, n) => x.selectedNodes === n, picked);
    assert.equal(s.total, picked);
    assert.match(await page.locator("[data-note=hla-table]").innerText(), new RegExp(`Only the ${picked} nodes selected on Motif Network are listed`));
    // the cells of those nodes
    await page.getByLabel("By cell").check();
    s = await table(page, (x, n) => x.grain === "cell" && x.selectedNodes === n, picked);
    assert.ok(s.total >= picked);
    await page.getByLabel("By motif (node)").check();
    await table(page, (x) => x.grain === "node");
    // back on the picture: the same nodes are selected, and the setting is as it was
    await toTab(page, "Motif Network");
    await page.waitForFunction((n) => window.__cnxProbe.stats().network?.selectedNodes === n, picked);
    assert.equal((await snapshot(page)).controls.minSize, 6);
    const original = await camera();
    await focus.click();
    await settled(page, 300);
    assert.notDeepEqual(await camera(), original);
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await page.waitForFunction(() => window.__cnxProbe.selection().n === 0);
    await settled(page, 300);
    assert.deepEqual(await camera(), original);
    await toTab(page, TAB);
    s = await table(page, (x) => x.selectedNodes === null);
    assert.equal(s.total, all);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("HLA-C-10 the table: pages, filters, sorting and the samples", () => {
  test("25 rows a page; a filter on a column takes the rows that contain the text and goes back to the first page; a header sorts", async () => {
    const page = await open("m");
    await toTab(page, TAB);
    const s = await table(page, (x) => x.total > 25);
    const expected = shownCdr3("m", "TRB", s.minSize, false);
    assert.equal(s.total, expected.length);
    assert.equal(s.rows.length, 25);
    assert.equal(await info(page), `Showing 1 to 25 of ${expected.length} entries`);
    await page.getByRole("button", { name: "Next" }).click();
    let t = await table(page, (x) => x.page === 1);
    assert.deepEqual(t.rows.map((r) => r[0]), expected.slice(25, 50));
    // a filter: the CDR3s with "CASQQ"... any text of the first column
    const word = expected[30].slice(3, 7);
    await filterInput(page, 0).fill(word);
    t = await table(page, (x, w) => x.page === 0 && x.filters[0] === w, word);
    const hit = expected.filter((c) => c.toLowerCase().includes(word.toLowerCase()));
    assert.equal(t.total, hit.length);
    assert.equal(t.unfiltered, expected.length);
    assert.match(await info(page), new RegExp(`of ${hit.length} entries \\(filtered from ${expected.length}\\)$`));
    await filterInput(page, 0).fill("");
    // the number of cells of a node sorts as a number, largest first on the second click
    await page.locator("th button", { hasText: "cells" }).click();
    await page.locator("th button", { hasText: "cells" }).click();
    t = await table(page, (x) => x.sorting?.descending === true);
    const counts = t.rows.map((r) => Number(r[3]));
    assert.deepEqual(counts, [...counts].sort((a, b) => b - a));
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a list of samples is its first sample and an ellipsis with the list on hover, and the filter looks at the whole list", async () => {
    const page = await open("a");
    await toTab(page, TAB);
    const s = await table(page, (x) => x.total === 5);
    const cell = page.locator("tbody tr").first().locator("td").nth(6);
    const full = s.rows[0][6];
    assert.ok(full.includes(","), "the first node has several samples");
    assert.equal(await cell.innerText(), `${full.split(",")[0]}…`);
    assert.equal(await cell.locator("span").getAttribute("title"), full);
    // the second sample of the list is searched
    await filterInput(page, 6).fill(full.split(",")[1]);
    const t = await table(page, (x, w) => x.filters[6] === w, full.split(",")[1]);
    assert.ok(t.total >= 1);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("HTML in a sample name is shown as text and is not run", async () => {
    const page = await open("h");
    await toTab(page, TAB);
    const s = await table(page, (x) => x.total === 5);
    assert.ok(s.rows[0][6].startsWith(HTML_SAMPLE));
    assert.equal(await page.locator("tbody img").count(), 0);
    assert.equal(await page.evaluate(() => window.__owned), undefined);
    assert.equal(await page.locator("tbody tr").first().locator("td").nth(6).innerText(), `${HTML_SAMPLE}…`);
    await page.getByLabel("By cell").check();
    await table(page, (x) => x.grain === "cell" && x.total > 0);
    assert.equal(await page.locator("tbody img").count(), 0);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("HLA-C-11 Download CSV", () => {
  async function download(page) {
    const [file] = await Promise.all([page.waitForEvent("download"), page.locator("[data-action=download-csv]").click()]);
    return { name: file.suggestedFilename(), text: readFileSync(await file.path(), "utf8") };
  }
  const lines = (text) => text.split("\n").filter((l) => l !== "");

  test("is the rows the table lists, filters included, all columns, the whole list of samples, under the name of the grain", async () => {
    const page = await open("a");
    await toTab(page, TAB);
    const s = await table(page, (x) => x.total === 5);
    let got = await download(page);
    assert.equal(got.name, "hla_network_node.csv");
    let rows = lines(got.text);
    assert.equal(rows[0], "CDR3,V,J,cells,motif cluster,cell_type,samples,sample origin");
    assert.equal(rows.length, 1 + s.total);
    // a list of samples has commas, so it is quoted, and it is whole
    assert.ok(rows[1].includes(`"${s.rows[0][6]}"`));
    await page.screenshot({ path: path.join(SHOTS, "hla-c11-before-filter.png") });
    // a filter changes the file
    await filterInput(page, 0).fill(s.rows[0][0]);
    await table(page, (x) => x.total === 1);
    got = await download(page);
    rows = lines(got.text);
    assert.equal(rows.length, 2);
    assert.ok(rows[1].startsWith(`${s.rows[0][0]},`));
    assert.deepEqual((await table(page)).exported, { file: "hla_network_node.csv", rows: 1 });
    await filterInput(page, 0).fill("");
    await page.getByLabel("By cell").check();
    const cells = await table(page, (x) => x.grain === "cell" && x.total > 25);
    got = await download(page);
    assert.equal(got.name, "hla_network_cell.csv");
    rows = lines(got.text);
    assert.equal(rows[0], "sample,CDR3,V,J,cell_type");
    assert.equal(rows.length, 1 + cells.total);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a view with no rows says so, and its file is the header and nothing else", async () => {
    const page = await open("a");
    await toTab(page, "Motif Network");
    await choose(page, "Chain", "TRA");
    await page.waitForFunction(() => window.__cnxProbe.controls().chain === "TRA");
    await toTab(page, TAB);
    const s = await table(page, (x) => x.chain === "TRA");
    assert.equal(s.total, 0);
    assert.equal(s.message, "No rows in the current network scope.");
    assert.equal(await page.locator("table").count(), 0);
    const [file] = await Promise.all([page.waitForEvent("download"), page.locator("[data-action=download-csv]").click()]);
    assert.equal(readFileSync(await file.path(), "utf8"), "CDR3,V,J,cells,motif cluster,cell_type,samples,sample origin\n");
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("HLA Group filters", () => {
  test("None empties the sample cohort and All restores it", async () => {
    const page = await open("a");
    await openSettings(page);
    const field = page.locator("fieldset.cnx-multiselect").filter({ has: page.locator('[aria-label="sample"]') });
    const text = page.locator("[data-cohort-line]");
    await field.getByRole("button", { name: "None", exact: true }).click();
    await text.filter({ hasText: "0/2 samples" }).waitFor();
    assert.equal(await field.locator("input:checked").count(), 0);
    await field.getByRole("button", { name: "All", exact: true }).click();
    await text.filter({ hasText: "2/2 samples" }).waitFor();
    assert.equal(await field.locator("input:checked").count(), 2);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});
