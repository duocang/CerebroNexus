// FP-13 on the Projection page: a trajectory in the Projection drop-down (the cells of the trajectory at the places
// the Trajectory page puts them, with its edges), and the picture of it. Run with
//
//   CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e node --test --test-timeout=240000 ../tests/e2e/projection/trajectory.e2e.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { canvasBox, drag, f32, FIXTURES, openOn, openSettings, settled, snapshot, startBrowser, startMany, TINY, useTool, variant } from "../specialist/harness.mjs";

// the demo data set of the complete viewer, if it is on this machine
const COMPLETE = process.env.CNX_COMPLETE_VIEWER ?? "C:/Users/wangx/Projects/data/large-examples/cnx-content/complete-viewer.cnx";
const SHOTS = process.env.CNX_FP13_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/fp13";
mkdirSync(SHOTS, { recursive: true });

let app;
let browser;
before(async () => {
  app = await startMany((tmp) => [
    { id: "a", name: "Alpha", dir: variant(tmp, TINY, "a", () => undefined) },
    // no trajectory: the list is the plain list of the projections
    // the fixture of the Trajectory page: six real trajectories, two of them over only some of the cells
    { id: "f", name: "Fixture", dir: path.join(FIXTURES, "fixture-trajectory.cnx") },
    ...(existsSync(COMPLETE) ? [{ id: "c", name: "Complete", dir: COMPLETE }] : []),
    { id: "n", name: "None", dir: variant(tmp, TINY, "n", (m) => ((m.trajectories = []), (m.pages = m.pages.filter((p) => p !== "trajectory")))) },
    // only a method the Trajectory page does not know
    { id: "u", name: "Unsupported", dir: variant(tmp, TINY, "u", (m) => ((m.trajectories = m.trajectories.filter((t) => t.method === "custom_method")), (m.pages = m.pages.filter((p) => p !== "trajectory")))) },
  ]);
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const dir = (id) => app.datasets.find((d) => d.id === id).dir;
const has = (id) => app.datasets.some((d) => d.id === id);
const u32 = (file) => {
  const b = readFileSync(file);
  return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const traj = (t, edges = true, id = "a") => ({ rows: u32(path.join(dir(id), "traj", t, "rows.u32")), xy: f32(path.join(dir(id), "traj", t, "xy.f32")), edges: edges ? f32(path.join(dir(id), "traj", t, "edges.f32")) : null });
const open = async (id, page = "projection") => {
  const p = await openOn(browser, app, `page=${page}&dataset=${id}`, { width: 1100, height: 720 });
  await settled(p, 500);
  return p;
};
const clean = (page) => assert.deepEqual(page.problems, []);
/** The drop-down with this label, opened: its headings and its options, in order. */
const listOf = async (page, label) => {
  await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: label }) }).locator("button").click();
  const items = await page.locator("[role=listbox]:not(.cnx-gene-list) > li").evaluateAll((els) => els.map((e) => ({ role: e.getAttribute("role"), text: e.textContent.trim() })));
  await page.keyboard.press("Escape");
  await page.locator("[role=listbox]:not(.cnx-gene-list)").waitFor({ state: "hidden" });
  return items;
};
const pick = async (page, label, option) => {
  await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: label }) }).locator("button").click();
  await page.locator("[role=option]", { hasText: option }).first().click();
  await settled(page, 500);
};

describe("FP-13 the Projection drop-down lists the trajectories", () => {
  test("the projections, then the trajectories of the methods the Trajectory page shows, each under its heading", async () => {
    const page = await open("a");
    assert.deepEqual(await listOf(page, "Projection"), [
      { role: "presentation", text: "Projections" },
      { role: "option", text: "umap" },
      { role: "option", text: "pca" },
      { role: "option", text: "tsne" },
      { role: "presentation", text: "Trajectories" },
      { role: "option", text: "paga // paga_1" },
      { role: "option", text: "monocle2 // mono" },
    ]);
    clean(page);
    await page.close();
  });

  test("a data set with no trajectory, or with only a method the page does not know, has the plain list", async () => {
    for (const id of ["n", "u"]) {
      const page = await open(id);
      assert.deepEqual(await listOf(page, "Projection"), [
        { role: "option", text: "umap" },
        { role: "option", text: "pca" },
        { role: "option", text: "tsne" },
      ]);
      clean(page);
      await page.close();
    }
  });
});

describe("FP-13 choosing a trajectory", () => {
  test("draws the cells of the trajectory only, at its coordinates, with its edges, and a projection after it draws every cell again", async () => {
    const page = await open("a");
    const t = traj("000");
    await pick(page, "Projection", "paga // paga_1");
    let s = await snapshot(page);
    assert.equal(s.panels[0].space, "traj:paga/paga_1");
    assert.equal(s.panels[0].state, "ready");
    assert.equal(s.panels[0].nVisible, t.rows.length);
    assert.equal(s.panels[0].lines.segments, t.edges.length / 4);
    assert.equal(s.controls.projection, "trajectory:000");
    assert.deepEqual(await page.evaluate(() => window.__cnxProbe.statusLine()), { shown: t.rows.length, total: 300 });
    const drawn = await page.evaluate(() => window.__cnxProbe.drawnRows(0));
    assert.deepEqual(drawn, Array.from(t.rows));
    assert.equal(s.legend[0].items.reduce((a, i) => a + i.count, 0), t.rows.length);
    // the places are those of the Trajectory page's files
    const coords = await page.evaluate((rows) => window.__cnxProbe.coords(0, rows), Array.from(t.rows.slice(0, 5)));
    coords.forEach((c, i) => assert.deepEqual(c, [t.xy[i * 2], t.xy[i * 2 + 1]]));
    await page.screenshot({ path: path.join(SHOTS, "projection-trajectory.png") });
    await pick(page, "Projection", "umap");
    s = await snapshot(page);
    assert.equal(s.panels[0].space, "projection:000");
    assert.equal(s.panels[0].nVisible, 300);
    assert.equal(s.panels[0].lines, undefined);
    clean(page);
    await page.close();
  });

  test("a lasso over the whole panel picks the cells of the trajectory and no others; Settings shares of the cells count within it", async () => {
    const page = await open("a");
    const t = traj("001", false);
    await pick(page, "Projection", "monocle2 // mono");
    await useTool(page, "Box");
    await drag(page, [0.02, 0.02], [0.98, 0.98]);
    await settled(page, 500);
    const sel = await page.evaluate(() => window.__cnxProbe.selection());
    assert.equal(sel.n, t.rows.length);
    assert.deepEqual(sel.rows, Array.from(t.rows));
    assert.equal((await snapshot(page)).panels[0].lines, undefined, "this trajectory has no edges");
    await openSettings(page);
    await page.locator(".cnx-slider", { has: page.locator("label", { hasText: "Show % of cells" }) }).locator("input").fill("50");
    await settled(page, 500);
    const shown = (await snapshot(page)).panels[0].nVisible;
    assert.ok(shown > 10 && shown < t.rows.length, `${shown} of ${t.rows.length}`);
    clean(page);
    await page.close();
  });

  test("the card of a cell tells its state and its pseudotime", async () => {
    const page = await open("a");
    const t = traj("000");
    await pick(page, "Projection", "paga // paga_1");
    const b = await canvasBox(page);
    // the camera is on its first view: find where the first cell is on the panel
    const [xy] = await page.evaluate((rows) => window.__cnxProbe.coords(0, rows), [t.rows[0]]);
    const cam = (await snapshot(page)).panels[0].camera;
    const px = b.x + ((xy[0] - cam.x0) / (cam.x1 - cam.x0)) * b.w;
    const py = b.y + (1 - (xy[1] - cam.y0) / (cam.y1 - cam.y0)) * b.h;
    await page.mouse.move(px, py, { steps: 4 });
    await page.waitForFunction(() => window.__cnxProbe.card().stage === "hover" && window.__cnxProbe.card().title !== null, null, { timeout: 5000 });
    const card = await page.evaluate(() => window.__cnxProbe.card());
    assert.equal(card.row, t.rows[0]);
    assert.ok("State" in card.values && "Pseudotime" in card.values, JSON.stringify(card));
    assert.match(card.values.Pseudotime, /^\d+\.\d\d$/);
    clean(page);
    await page.close();
  });
});

describe("FP-13 the picture of a trajectory", () => {
  test("Download PNG writes the cells of the trajectory and its edges, named for the trajectory, with the axes of the Trajectory page", async () => {
    const page = await open("a");
    await pick(page, "Projection", "paga // paga_1");
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".cnx-tools button[aria-label=\"Download PNG\"]").click()]);
    assert.match(download.suggestedFilename(), /^projection-paga_paga_1-\d{8}-\d{6}\.png$/);
    const bytes = readFileSync(await download.path());
    assert.equal(bytes.subarray(1, 4).toString("latin1"), "PNG");
    const out = await page.evaluate(() => window.__cnxProbe.lastExport());
    assert.equal(out.kind, "png");
    assert.match(out.note, /DR_1 .* to .*DR_2 .* to /);
    // the edges are in the picture: dark grey pixels of the colour the Trajectory page draws them in
    const dark = await page.evaluate(async (b64) => {
      const bmp = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob());
      const c = document.createElement("canvas");
      c.width = bmp.width;
      c.height = bmp.height;
      const g = c.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const d = g.getImageData(0, 0, bmp.width, bmp.height).data;
      let n = 0;
      for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0x30) + Math.abs(d[i + 1] - 0x30) + Math.abs(d[i + 2] - 0x30) < 12 && d[i + 3] === 255) n++;
      return n;
    }, bytes.toString("base64"));
    assert.ok(dark >= 20, `${dark} edge pixels`);
    clean(page);
    await page.close();
  });
});

describe("FP-13 the Trajectory page still has its own", () => {
  test("the page draws the same number of cells and edges as the Projection page does for the same trajectory", async () => {
    const page = await open("a", "trajectory");
    const s = await snapshot(page);
    assert.equal(s.panels[0].space, "traj:paga/paga_1");
    const t = traj("000");
    assert.equal(s.panels[0].nVisible, t.rows.length);
    assert.equal(s.panels[0].lines.segments, t.edges.length / 4);
    clean(page);
    await page.close();
  });
});

describe("FP-13 on the data sets of the Trajectory page's tests", () => {
  test("a trajectory over some of the cells (108 of 120): its cells, its edges, and a file named for it", async () => {
    const page = await open("f");
    const names = (await listOf(page, "Projection")).map((i) => i.text);
    assert.equal(names.length, 1 + 1 + 1 + 6);
    assert.deepEqual(names.slice(0, 3), ["Projections", "UMAP", "Trajectories"]);
    assert.ok(names.includes("scvelo // velocity_umap (velocity_pseudotime)"));
    await pick(page, "Projection", "scvelo // velocity_umap (velocity_pseudotime)");
    const t = traj("004", true, "f");
    const s = await snapshot(page);
    assert.equal(s.panels[0].state, "ready");
    assert.equal(t.rows.length, 108);
    assert.equal(s.panels[0].nVisible, 108);
    assert.equal(s.panels[0].nPoints, 120);
    assert.equal(s.panels[0].lines.segments, t.edges.length / 4);
    assert.deepEqual(await page.evaluate(() => window.__cnxProbe.drawnRows(0)), Array.from(t.rows));
    await page.screenshot({ path: path.join(SHOTS, "projection-fixture-trajectory.png") });
    const [download] = await Promise.all([page.waitForEvent("download"), page.locator(".cnx-tools button[aria-label=\"Download PNG\"]").click()]);
    assert.match(download.suggestedFilename(), /^projection-scvelo_velocity_umap_velocity_pseudotime_-\d{8}-\d{6}\.png$/);
    clean(page);
    await page.close();
  });

  test("the trajectory of the complete viewer's demo data", async (t) => {
    if (!has("c")) return t.skip("the data set is not on this machine");
    const page = await open("c");
    assert.ok((await listOf(page, "Projection")).some((i) => i.text === "monocle2 // lineage"));
    await pick(page, "Projection", "monocle2 // lineage");
    const s = await snapshot(page);
    assert.equal(s.panels[0].space, "traj:monocle2/lineage");
    assert.equal(s.panels[0].nVisible, 180);
    assert.equal(s.panels[0].lines.segments, traj("000", true, "c").edges.length / 4);
    clean(page);
    await page.close();
  });
});
