// Behaviour contracts of the Trajectory page (docs/rebuild/contracts.md): TRJ-C-01 to TRJ-C-08 on the tiny sample (two
// supported trajectories and one that is not), and the numbers of the fixture against the reference (S-09).
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { after, before, describe, test } from "node:test";
import { frameShot, canvasBox, choose, f32, FIXTURES, openOn, paths, settled, snapshot, startBrowser, startMany, TINY, useTool, variant } from "./harness.mjs";

const SHOTS = process.env.CNX_T_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/t";
mkdirSync(SHOTS, { recursive: true });

let app;
let browser;
before(async () => {
  app = await startMany((tmp) => [
    { id: "a", name: "Alpha", dir: variant(tmp, TINY, "a", () => undefined) },
    // only a method the page does not know, and the page is not in the list
    { id: "u", name: "Unsupported", dir: variant(tmp, TINY, "u", (m) => ((m.trajectories = m.trajectories.filter((t) => t.method === "custom_method")), (m.pages = m.pages.filter((p) => p !== "trajectory")))) },
    // no trajectory at all, and the page is not in the list
    { id: "n", name: "None", dir: variant(tmp, TINY, "n", (m) => ((m.trajectories = []), (m.pages = m.pages.filter((p) => p !== "trajectory")))) },
    // the page is in the list but there is nothing it can show
    { id: "e", name: "Empty", dir: variant(tmp, TINY, "e", (m) => (m.trajectories = m.trajectories.filter((t) => t.method === "custom_method"))) },
    // only PAGA, no author's choices
    { id: "p", name: "Plain", dir: variant(tmp, TINY, "p", (m) => ((m.trajectories = m.trajectories.filter((t) => t.method === "paga")), (m.defaults = null))) },
    // no variable to compare, no presets
    { id: "f", name: "Free", dir: variant(tmp, TINY, "f", (m) => (m.defaults.variable_to_compare = null)) },
    // the author's presets for the page and no variable to compare
    {
      id: "d",
      name: "Display",
      dir: variant(tmp, TINY, "d", (m) => {
        m.defaults.variable_to_compare = null;
        m.defaults.display = { trajectory_group_labels: true, trajectory_draw_border: false, trajectory_keep_square: true, trajectory_density_opacity: 0.3, trajectory_show_trend_line: false, trajectory_trend_line_width: 5 };
      }),
    },
  ]);
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const clean = (page) => assert.deepEqual(page.problems, []);
const u32 = (file) => {
  const b = readFileSync(file);
  return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const dir = (id) => app.datasets.find((d) => d.id === id).dir;
const traj = (id, t) => ({ rows: u32(path.join(dir(id), "traj", t, "rows.u32")), xy: f32(path.join(dir(id), "traj", t, "xy.f32")), pseudotime: f32(path.join(dir(id), "traj", t, "pseudotime.f32")) });
const names = (id) => gunzipSync(readFileSync(path.join(dir(id), "cells", "names.txt.gz"))).toString("utf8").split("\n").filter((x) => x !== "");
const open = async (id, size) => {
  const page = await openOn(browser, app, `page=trajectory&dataset=${id}`, size);
  await settled(page, 500);
  return page;
};
const pages = (page) => page.locator("nav[aria-label=Pages] button").evaluateAll((els) => els.map((e) => e.dataset.page));
// the boxes are read as they come near, one after the other, as the page is scrolled
const scrollToBoxes = async (page) => {
  for (const [box, name] of [[".cnx-distribution", "distribution"], [".cnx-states", "states"], [".cnx-metrics", "metrics"]]) {
    await page.locator(box).scrollIntoViewIfNeeded();
    await page.waitForFunction((n) => window.__cnxProbe.stats()[n]?.opened === true, name);
  }
};

describe("TRJ-C-01 three data sets", () => {
  test("only the one with a supported trajectory has the page; a page that is listed but has nothing says so", async () => {
    for (const [id, has] of [["a", true], ["u", false], ["n", false]]) {
      const page = await openOn(browser, app, `dataset=${id}`);
      await settled(page);
      assert.equal((await pages(page)).includes("trajectory"), has, id);
      await page.close();
    }
    const page = await openOn(browser, app, "page=trajectory&dataset=e");
    await page.locator("[data-empty=trajectory]").waitFor();
    assert.equal(await page.locator("[data-empty=trajectory]").innerText(), "No trajectories available to display.");
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("TRJ-C-02 a method and a trajectory", () => {
  test("opens on the first of each, draws the cells that have a pseudotime at the coordinates of the file, with the edges", async () => {
    const page = await open("a");
    let s = await snapshot(page);
    assert.equal(s.controls.method, "paga");
    assert.equal(s.controls.name, "paga_1");
    assert.deepEqual(s.controls.methods, ["paga", "monocle2"]);
    assert.equal(s.panels.length, 1);
    const t = traj("a", "000");
    assert.equal(s.panels[0].nPoints, t.rows.length);
    assert.equal(s.panels[0].space, "traj:paga/paga_1");
    assert.equal(s.panels[0].lines.segments, app.datasets[0].manifest.trajectories[0].edges.n);
    const pick = [0, 40, 99];
    const got = await page.evaluate((r) => window.__cnxProbe.coords(0, r), pick.map((i) => t.rows[i]));
    pick.forEach((i, k) => assert.ok(Math.abs(got[k][0] - t.xy[i * 2]) < 1e-3 && Math.abs(got[k][1] - t.xy[i * 2 + 1]) < 1e-3, `point ${i}`));
    await page.screenshot({ path: path.join(SHOTS, "trj-c02-paga.png") });
    // another method: its names, its cells, no edges, the view is its own
    const before = s.panels[0].camera;
    await choose(page, "Method", "Monocle 2");
    await settled(page, 500);
    s = await snapshot(page);
    assert.deepEqual(s.controls.names, ["mono"]);
    assert.equal(s.controls.name, "mono");
    assert.equal(s.panels[0].nPoints, traj("a", "001").rows.length);
    assert.equal(s.panels[0].lines.segments, 0);
    assert.notDeepEqual(s.panels[0].camera, before);
    assert.deepEqual(s.errors, []);
    clean(page);
    await page.close();
  });
});

describe("TRJ-C-03 colouring", () => {
  test("by state, pseudotime and a grouping variable; the data set's default group first, `state` without one", async () => {
    const page = await open("a");
    let s = await snapshot(page);
    assert.equal(s.controls.colorBy, "cell_type");
    const plain = await open("p");
    assert.equal((await snapshot(plain)).controls.colorBy, "state");
    await plain.close();
    await choose(page, "Colour by", "State");
    await settled(page, 400);
    s = await snapshot(page);
    assert.deepEqual(s.legend[0].items.map((i) => i.label), ["a", "b", "c"]);
    assert.equal(s.legend[0].items.reduce((a, i) => a + i.count, 0), 100);
    // a level can be hidden
    await page.locator(".cnx-legend button", { hasText: "a" }).first().click();
    await settled(page, 400);
    s = await snapshot(page);
    assert.ok(s.panels[0].nVisible < 100 && s.panels[0].nVisible > 0);
    assert.equal(s.legend[0].items[0].hidden, true);
    await choose(page, "Colour by", "Pseudotime");
    await settled(page, 400);
    s = await snapshot(page);
    assert.equal(s.panels[0].colorBy.kind, "number");
    assert.deepEqual(s.panels[0].color.range, [0, 1]);
    assert.equal(s.panels[0].color.ramp, "viridis");
    assert.equal(await page.locator(".cnx-colorbar[aria-label^='Pseudotime:']").count(), 1);
    await choose(page, "Colour by", "sample");
    await settled(page, 400);
    s = await snapshot(page);
    assert.equal(s.panels[0].colorBy.kind, "category");
    assert.equal(s.panels[0].colorBy.column, "sample");
    await choose(page, "Split by", "cell_type");
    await settled(page, 400);
    const split = await snapshot(page);
    assert.ok(split.panels.length > 1);
    assert.equal(await page.locator(".cnx-scatter-pane .cnx-pane-head").count(), split.panels.length);
    await page.screenshot({ path: path.join(SHOTS, "split.png") });
    const sync = page.locator("[data-switch='Sync zoom'] input");
    assert.equal(await sync.isChecked(), true);
    await sync.uncheck();
    await choose(page, "Columns", "1");
    await settled(page);
    const controls = (await snapshot(page)).controls;
    assert.equal(controls.syncZoom, false);
    assert.equal(controls.columns, 1);
    await choose(page, "Split by", "None");
    await settled(page, 400);
    s = await snapshot(page);
    assert.equal(s.panels.length, 1);
    assert.deepEqual(s.errors, []);
    clean(page);
    await page.close();
  });
});

describe("TRJ-C-04 a selection and its table", () => {
  test("rows are cells of the data set; the table has the position, the pseudotime and the state of every selected cell", async () => {
    const page = await open("a");
    await useTool(page, "Box");
    const b = await canvasBox(page);
    await page.mouse.move(b.x + b.w * 0.25, b.y + b.h * 0.25);
    await page.mouse.down();
    await page.mouse.move(b.x + b.w * 0.75, b.y + b.h * 0.75, { steps: 6 });
    await page.mouse.up();
    await settled(page, 400);
    const s = await snapshot(page);
    const n = s.selection.n;
    assert.ok(n > 0 && n < 100, `selected ${n}`);
    const t = traj("a", "000");
    const inTrajectory = new Set(t.rows);
    assert.ok(s.selection.rows.every((r) => inTrajectory.has(r)), "every selected row is a cell of the trajectory");
    await page.getByRole("button", { name: "Show table", exact: true }).click();
    await page.waitForFunction(() => window.__cnxProbe.table().open && !window.__cnxProbe.table().loading);
    const tab = await page.evaluate(() => window.__cnxProbe.table());
    assert.equal(tab.nRows, n);
    for (const c of ["DR_1", "DR_2", "pseudotime", "state"]) assert.ok(tab.columns.includes(c), c);
    // the rows of the table are the selected cells in the order of the data set
    const rows = s.selection.rows.slice(0, 3);
    const cells = await page.evaluate(() => window.__cnxProbe.tableCells([0, 1, 2]));
    const all = names("a");
    const col = tab.columns;
    rows.forEach((r, i) => {
      assert.equal(cells[i][0], all[r]);
      const k = t.rows.indexOf(r);
      const at = (name) => cells[i][col.indexOf(name)];
      assert.ok(Math.abs(Number(at("DR_1")) - t.xy[k * 2]) < 1e-3);
      assert.ok(Math.abs(Number(at("pseudotime")) - t.pseudotime[k]) < 1e-4);
      assert.ok(["a", "b", "c"].includes(at("state")));
    });
    await page.screenshot({ path: path.join(SHOTS, "trj-c04-table.png") });
    await frameShot(page, path.join(SHOTS, "frame-trajectory.png"));
    await page.locator(".cnx-selection-bar button", { hasText: "Clear" }).click();
    await page.waitForFunction(() => !window.__cnxProbe.table().open || window.__cnxProbe.table().nRows === 0);
    clean(page);
    await page.close();
  });
});

describe("TRJ-C-05 the boxes under the picture", () => {
  test("ask for nothing until they come near the screen", async () => {
    const page = await open("a", { width: 1200, height: 520 });
    let s = await snapshot(page);
    assert.equal(s.stats.distribution.opened, false);
    assert.equal(s.stats.states.opened, false);
    assert.equal(s.stats.metrics.opened, false);
    const first = paths(s);
    // the picture's own files: the manifest, the trajectory, the colour column
    for (const p of first) assert.ok(p === "manifest.json" || p.startsWith("traj/000/") || /^meta\/002\./.test(p), `unexpected request ${p}`);
    await scrollToBoxes(page);
    await page.waitForFunction(() => window.__cnxProbe.stats().states.composition !== null && window.__cnxProbe.stats().metrics.groups !== null);
    s = await snapshot(page);
    assert.equal(s.stats.distribution.opened && s.stats.states.opened && s.stats.metrics.opened, true);
    const later = paths(s).filter((p) => !first.includes(p));
    assert.ok(later.some((p) => /^meta\/001\./.test(p)), "the variable of the distribution");
    assert.ok(later.some((p) => /^meta\/000\./.test(p)), "the group of the states");
    assert.ok(later.some((p) => /^meta\/006\./.test(p) || /^meta\/00[6-9]\./.test(p)), "the metric column");
    await page.screenshot({ path: path.join(SHOTS, "trj-c05-boxes.png") });
    clean(page);
    await page.close();
  });

  test("the distribution: a curve for each group with two cells; the points of a number with a trend line the controls change", async () => {
    const page = await open("f", { width: 1200, height: 520 });
    await scrollToBoxes(page);
    let s = await snapshot(page);
    const d = () => page.evaluate(() => window.__cnxProbe.stats().distribution);
    await choose(page, "Variable", "state");
    await page.waitForFunction(() => window.__cnxProbe.stats().distribution.variable === "state" && window.__cnxProbe.stats().distribution.curves !== null);
    let dist = await d();
    assert.deepEqual(dist.curves.map((c) => c.level), ["a", "b", "c"]);
    assert.ok(dist.choices.includes("nUMI"));
    assert.equal(dist.densityOpacity, 0.6);
    assert.ok(dist.curves.every((c) => c.points === 512 && c.n >= 2));
    await choose(page, "Variable", "nUMI");
    await page.waitForFunction(() => window.__cnxProbe.stats().distribution.kind === "number");
    dist = await d();
    assert.equal(dist.nPoints, 100);
    assert.equal(dist.trend, true);
    assert.equal(dist.bandwidth, 7);
    assert.equal(dist.trendWidth, 2);
    await page.locator(".cnx-distribution .cnx-gear-button").click();
    await page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Bandwidth" }) }).locator("input").fill("20");
    await page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Width of line" }) }).locator("input").fill("5");
    await page.waitForFunction(() => window.__cnxProbe.stats().distribution.bandwidth === 20 && window.__cnxProbe.stats().distribution.trendWidth === 5);
    await page.locator(".cnx-switch[data-switch='Show trend line'] input").uncheck();
    await page.waitForFunction(() => window.__cnxProbe.stats().distribution.trend === false);
    await page.locator(".cnx-distribution .cnx-gear-button").click();
    // the size and opacity of the points follow the page's settings
    const before = (await d()).pointSize;
    await page.locator(".cnx-settings-button").click();
    await page.locator(".cnx-drawer").first().waitFor();
    await page.screenshot({ path: path.join(SHOTS, "settings.png") });
    await page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Point size" }) }).locator("input").fill(String(before * 2));
    await page.keyboard.press("Escape");
    await page.waitForFunction((v) => window.__cnxProbe.stats().distribution.pointSize === v, before * 2);
    await page.locator(".cnx-distribution").scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "trj-c05-distribution.png") });
    s = await snapshot(page);
    assert.deepEqual(s.errors, []);
    clean(page);
    await page.close();
  });

  test("the states by group, as bars and as a table, and the metric tabs", async () => {
    const page = await open("a", { width: 1200, height: 520 });
    await scrollToBoxes(page);
    await page.waitForFunction(() => window.__cnxProbe.stats().states.composition !== null);
    let s = await snapshot(page);
    const comp = s.stats.states.composition;
    // the cells of the trajectory, and no others
    assert.equal(comp.rows.reduce((a, r) => a + r.total, 0), 100);
    assert.deepEqual(comp.rows.map((r) => r.level), ["a", "b", "c"]);
    await choose(page, "Plot type", "Sankey plot");
    await page.waitForFunction(() => window.__cnxProbe.stats().states.chart?.kind === "sankey");
    await page.locator(".cnx-switch[data-switch='Show table'] input").check();
    assert.equal(await page.locator("[aria-label='States by group table'] tbody tr").count(), 3);
    const states = page.locator("[aria-label='States by group table']");
    assert.ok((await states.locator("th").allTextContents()).includes("# of cells"));
    await states.scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(SHOTS, "states.png") });
    assert.deepEqual(s.stats.metrics.tabs.map((t) => t.metric), ["nUMI", "nGene", "mito"]);
    await page.locator("[data-metric=nGene]").click();
    await page.screenshot({ path: path.join(SHOTS, "metrics.png") });
    await page.waitForFunction(() => window.__cnxProbe.stats().metrics.tab === "nGene" && window.__cnxProbe.stats().metrics.groups !== null);
    s = await snapshot(page);
    assert.equal(s.stats.metrics.groups.reduce((a, g) => a + g.n, 0), 100);
    assert.deepEqual(s.stats.metrics.groups.map((g) => g.group), ["a", "b", "c"]);
    clean(page);
    await page.close();
  });
});

describe("TRJ-C-06 another data set", () => {
  test("the choices go back to its own, with no complaint about a method it does not have", async () => {
    const page = await open("a");
    await choose(page, "Method", "Monocle 2");
    await settled(page, 500);
    await choose(page, "Colour by", "Pseudotime");
    await settled(page, 400);
    let s = await snapshot(page);
    assert.equal(s.controls.method, "monocle2");
    await choose(page, "Dataset", "Plain");
    await page.waitForFunction(() => window.__cnxProbe.controls().methods?.length === 1);
    await settled(page, 500);
    s = await snapshot(page);
    assert.equal(s.controls.method, "paga");
    assert.equal(s.controls.name, "paga_1");
    assert.equal(s.controls.colorBy, "state");
    assert.deepEqual(s.errors, []);
    assert.equal(s.panels[0].nPoints, 100);
    assert.equal(await page.locator(".cnx-error").count(), 0);
    clean(page);
    await page.close();
  });
});

describe("TRJ-C-07 the variables of the distribution", () => {
  test("the state and the grouping columns when the author named a variable to compare; the state and every column but the barcode without", async () => {
    const a = await open("a");
    const named = (await snapshot(a)).controls.variableChoices;
    assert.deepEqual(named, ["state", "cluster", "sample", "cell_type", "phase"]);
    await a.close();
    const d = await open("d");
    const free = (await snapshot(d)).controls.variableChoices;
    const manifest = app.datasets.find((x) => x.id === "d").manifest;
    assert.deepEqual(free, ["state", ...manifest.meta.map((c) => c.name).filter((n) => n !== "cell_barcode")]);
    assert.ok(free.includes("nUMI"));
    await d.close();
  });
});

describe("TRJ-C-08 what the author preset", () => {
  test("the page starts on the presets, or on the built-in values without them", async () => {
    const d = await open("d", { width: 1200, height: 520 });
    let s = await snapshot(d);
    assert.equal(s.controls.groupLabels, true);
    assert.equal(s.controls.pointBorder, false);
    assert.equal(s.controls.keepSquare, true);
    await scrollToBoxes(d);
    await choose(d, "Variable", "nUMI");
    await d.waitForFunction(() => window.__cnxProbe.stats().distribution.kind === "number");
    s = await snapshot(d);
    assert.equal(s.stats.distribution.trend, false);
    assert.equal(s.stats.distribution.trendWidth, 5);
    await choose(d, "Variable", "state");
    await d.waitForFunction(() => window.__cnxProbe.stats().distribution.kind === "category");
    assert.equal((await snapshot(d)).stats.distribution.densityOpacity, 0.3);
    await d.close();
    const p = await open("p");
    s = await snapshot(p);
    assert.equal(s.controls.groupLabels, false);
    assert.equal(s.controls.pointBorder, true);
    assert.equal(s.controls.keepSquare, false);
    await p.close();
  });
});

describe("S-09 the fixture against the reference", () => {
  test("the first trajectory has its cells and edges, and one with cells that have no pseudotime leaves them out", async () => {
    const own = await startMany(() => [{ id: "f", name: "Fixture", dir: path.join(FIXTURES, "fixture-trajectory.cnx") }], "trajectory");
    try {
      const page = await openOn(browser, own, "page=trajectory&dataset=f");
      await settled(page, 500);
      let s = await snapshot(page);
      await page.screenshot({ path: path.join(SHOTS, "fixture.png") });
      assert.equal(s.panels[0].nPoints, 120);
      assert.equal(s.panels[0].lines.segments, 3);
      await choose(page, "Trajectory", "cell_type (velocity_pseudotime)");
      await settled(page, 500);
      s = await snapshot(page);
      assert.equal(s.panels[0].nPoints, 108);
      await choose(page, "Method", "RNA velocity (scVelo)");
      await settled(page, 500);
      s = await snapshot(page);
      assert.equal(s.panels[0].lines.segments, 48);
      assert.deepEqual(s.errors, []);
      clean(page);
      await page.close();
    } finally {
      await own.stop();
    }
  });
});

if (process.env.CNX_TRAJECTORY_INPUT) {
  test("TJ-01 to TJ-12 the exported trajectory, its selection and the three sections", async () => {
    const own = await startMany(() => [{ id: "external", name: "Trajectory sample", dir: process.env.CNX_TRAJECTORY_INPUT }], "trajectory");
    try {
      const page = await openOn(browser, own, "page=trajectory&dataset=external", { width: 1440, height: 900 });
      const shot = (name) => page.screenshot({ path: path.join(SHOTS, "external-" + name + ".png") });
      await page.waitForFunction(() => window.__cnxProbe.panels()[0]?.nPoints > 0, null, { timeout: 120000 });
      await settled(page, 600);
      const n = (await snapshot(page)).panels[0].nPoints;
      if (process.env.CNX_TRAJECTORY_COUNT) assert.equal(n, Number(process.env.CNX_TRAJECTORY_COUNT));
      await shot("initial");
      await page.locator(".cnx-settings-button").click();
      await page.locator(".cnx-drawer").first().waitFor();
      await shot("settings");
      await page.keyboard.press("Escape");
      await useTool(page, "Box");
      const b = await canvasBox(page);
      await page.mouse.move(b.x + b.w * 0.1, b.y + b.h * 0.2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.w * 0.9, b.y + b.h * 0.8, { steps: 6 });
      await page.mouse.up();
      await settled(page, 500);
      const selected = (await snapshot(page)).selection.n;
      assert.ok(selected > 0 && selected <= n);
      await shot("selection");
      await page.getByRole("button", { name: "Show table", exact: true }).click();
      await page.waitForFunction(() => window.__cnxProbe.table().open && !window.__cnxProbe.table().loading, null, { timeout: 120000 });
      await page.locator(".cnx-seltable-grid").scrollIntoViewIfNeeded();
      await shot("table");
      await scrollToBoxes(page);
      for (const name of ["distribution", "states", "metrics"]) {
        await page.locator(".cnx-" + name).scrollIntoViewIfNeeded();
        await settled(page, 500);
        await shot(name);
      }
      clean(page);
      await page.close();
    } finally {
      await own.stop();
    }
  });
}
