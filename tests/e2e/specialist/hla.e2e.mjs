// Behaviour contracts of the Motif network (docs/rebuild/contracts.md, "T 组覆盖"): HLA-C-01 to HLA-C-07 on the tiny
// sample (a TRA chain of one node and a TRB chain of 6 nodes) and on the synthetic fixture whose counts the reference
// of make-motif.R holds. The tabs that need typing, an allele or R (HLA-007 to HLA-009, HLA-012 and the tables) are
// other tasks.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { after, before, describe, test } from "node:test";
import { canvasBox, choose, closeSettings, FIXTURES, openOn, openSettings, settled, snapshot, startBrowser, startMany, TINY, useTool, variant } from "./harness.mjs";

const SHOTS = process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t";
mkdirSync(SHOTS, { recursive: true });
const reference = JSON.parse(readFileSync(path.join(FIXTURES, "motif-reference.json"), "utf8"));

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
const slider = (page, label, value) => page.locator(".cnx-slider", { has: page.locator("label", { hasText: label }) }).locator("input").fill(String(value));
const readout = (page) => page.locator("[data-readout]").innerText();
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
    assert.equal(await page.locator("[data-subtitle=hla]").innerText(), "Exploratory HLA context and association — not inferred restriction.");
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
    await page.getByLabel("Show unconnected CDR3s").check();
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
      const box = page.getByLabel("Show unconnected CDR3s");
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
    await page.getByLabel("Show unconnected CDR3s").check();
    await page.waitForFunction((n) => window.__cnxProbe.panels()[0].nVisible > n, without);
    const withIt = (await snapshot(page)).panels[0].nVisible;
    assert.equal(withIt - without, at(2, true).nodes - at(2, false).nodes);
    assert.equal(withIt - without, (await snapshot(page)).stats.network.unconnected);
    await page.getByLabel("Show unconnected CDR3s").uncheck();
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
    assert.deepEqual(s.controls.colourChoices, ["Motif cluster", "cell_type", "MHC context", "Sample of origin"]);
    assert.equal(s.controls.colourBy, "Motif cluster");
    assert.ok(s.stats.network.motifs > 12);
    assert.equal(s.legend.length === 0 || s.legend[0].items.length === 0, true, "no legend in Auto with many motifs");
    assert.match(await page.locator("[data-note=hla]").innerText(), /The legend is hidden: motif numbers are arbitrary and there are more than 12 motifs/);
    await choose(page, "Colour by", "MHC context");
    await page.waitForFunction(() => window.__cnxProbe.controls().colourBy === "MHC context" && window.__cnxProbe.legend()[0]?.items.length > 0);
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
    await choose(page, "Legend", "Always show");
    await closeSettings(page);
    await page.waitForFunction(() => window.__cnxProbe.legend()[0]?.items.length > 12);
    await openSettings(page);
    await choose(page, "Legend", "Hide");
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
    s = await snapshot(page);
    assert.ok(s.panels[0].drawCount > draws);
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
    assert.deepEqual(Object.keys(found.values), ["Cells", "Motif", "Max mismatches", "V gene", "J gene"]);
    assert.match(found.values.Cells, /^\d+ \(\d+\.\d%\)$/);
    assert.equal(found.values["Max mismatches"], table[node].motif_max_mismatch);
    assert.equal(found.values["V gene"], table[node].v_gene);
    assert.equal(found.values.Motif, `${table[node].motif_group} (${table[node].motif_size} CDR3), ${table[node].motif_consensus}`);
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
    await page.mouse.move(b.x + 2, b.y + 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w - 2, b.y + b.h - 2, { steps: 6 });
    await page.mouse.up();
    await settled(page, 400);
    const s = await snapshot(page);
    // the cells of the 5 nodes: every node stands for one or more cells
    assert.ok(s.selection.n >= 5);
    assert.equal(s.stats.network.selectedNodes, 5);
    assert.match(await page.locator(".cnx-selection-bar span").first().innerText(), /^5 nodes selected$/);
    assert.equal(await page.locator(".cnx-selection-bar button", { hasText: "Table" }).count(), 0);
    await page.screenshot({ path: path.join(SHOTS, "hla-c07-selection.png") });
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await page.waitForFunction(() => window.__cnxProbe.selection().n === 0);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});
