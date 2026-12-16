// FP-02: what the cell boundaries and the molecule points cost on the big spatial data sets. Not a pass/fail test of
// correctness (the unit and e2e tests do that); it writes down times and frame rates to compare with the budget of
// spec 10.5. Run it on a machine that has a real GPU and is not doing anything else:
//
//   CNX_E2E_CNX=<folder with <name>.cnx> [CNX_E2E_NAMES=allen,cosmx,xenium-prime] [CNX_PERF_ANGLE=d3d11] \
//   [CNX_PERF_OUT=<file.json>] node --test --test-timeout=1200000 tests/e2e/spatial/overlay-perf.e2e.mjs
//
// For each data set it takes the section with the most boundary polygons and writes:
//   open_ms           page open until the first section is drawn and quiet
//   boundaries_ms     the "Cells" button (off to outlines) until the outlines are counted in the probe and the panel was drawn
//   boundaries        polygons and vertices drawn
//   molecules_ms      the molecule switch and the first gene until its points are counted and drawn
//   molecules         points drawn, whether the file is a sample (`truncated`)
//   gene_again_ms     a second gene of the same file (the file is read once; budget 100 ms with the block cached)
//   fps_boundaries    frames a second while the panel is panned with the outlines on
//   fps_plain         the same without them (the points alone), for the comparison
//   long_task_ms      the longest task of the page's main thread during the toggles
import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { after, before, describe, test } from "node:test";
import { createRequire } from "node:module";
import { chipBox } from "./chips.mjs";
import { canvasBox, closeSettings, openSettings, ROOT, settled, startAppOn } from "../projection/harness.mjs";

const require = createRequire(path.join(ROOT, "srcts", "package.json"));
const folder = process.env.CNX_E2E_CNX;
if (folder === undefined) throw new Error("set CNX_E2E_CNX to the folder with the .cnx data sets");
const names = (process.env.CNX_E2E_NAMES ?? "allen,cosmx,xenium-prime").split(",").filter((n) => existsSync(path.join(folder, `${n}.cnx`)));
const angle = process.env.CNX_PERF_ANGLE ?? "d3d11";
const results = {};
let browser;
before(async () => {
  const { chromium } = require("playwright-core");
  browser = await chromium.launch({ channel: process.env.CNX_E2E_CHANNEL ?? "chrome", headless: true, args: [`--use-angle=${angle}`, "--ignore-gpu-blocklist", "--enable-gpu-rasterization"] });
});
after(async () => {
  await browser?.close();
  const out = process.env.CNX_PERF_OUT;
  if (out !== undefined) writeFileSync(out, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { panels: p.panels(), controls: p.controls(), errors: p.errors() };
  });

/** Waits for `ready(state)` and for a draw after `t0` (a `performance.now()` of the page) and returns the time it took. */
const drawsNow = async (page) => (await state(page)).panels[0].drawCount;
async function until(page, t0, draws0, ready, limit = 120_000) {
  for (;;) {
    const s = await state(page);
    if (ready(s) && s.panels[0].drawCount > draws0) return Math.round((await page.evaluate(() => performance.now())) - t0);
    if ((await page.evaluate(() => performance.now())) - t0 > limit) throw new Error("the page did not get there");
    await sleep(5);
  }
}

/** Frames a second over a pan of `steps` moves with the shift key (a pan on any tool). */
async function fps(page, steps = 90) {
  const box = await page.$eval(".cnx-canvas-frame canvas", (c) => {
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await page.evaluate(() => {
    window.__frames = 0;
    window.__run = true;
    const tick = () => {
      window.__frames++;
      if (window.__run) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await page.keyboard.down("Shift");
  await page.mouse.move(box.x + box.w * 0.3, box.y + box.h * 0.5);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) await page.mouse.move(box.x + box.w * (0.3 + 0.4 * Math.sin(Math.PI * i / steps)), box.y + box.h * (0.5 + 0.1 * Math.sin(4 * Math.PI * i / steps)));
  await page.mouse.up();
  await page.keyboard.up("Shift");
  const seconds = (Date.now() - t0) / 1000;
  const frames = await page.evaluate(() => {
    window.__run = false;
    return window.__frames;
  });
  return Math.round((frames / seconds) * 10) / 10;
}

// Compare the visible part of the 8.8.0 bounding-box pass with the probe.
// The old pass includes an off-screen margin. Count only the viewport here.
async function verifyXenium(page, dir, section, detail) {
  const { x0, x1, y0, y1 } = detail.camera;
  const bytes = readFileSync(path.join(dir, section.boundaries.res.path));
  const n = section.boundaries.n_polygons;
  const offset = (2 * n + 1) * 4;
  let count = 0, vertices = 0, pick;
  for (let i = 0; i < n; i++) {
    const start = bytes.readUInt32LE((n + i) * 4);
    const end = bytes.readUInt32LE((n + i + 1) * 4);
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (let k = start; k < end; k++) {
      const x = bytes.readFloatLE(offset + k * 8);
      const y = bytes.readFloatLE(offset + k * 8 + 4);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    if (right < x0 || left > x1 || bottom < y0 || top > y1) continue;
    count++;
    vertices += end - start;
    const fx = ((left + right) / 2 - x0) / (x1 - x0);
    const fy = ((top + bottom) / 2 - y0) / (y1 - y0);
    if (!pick && Math.min(fx, 1 - fx, fy, 1 - fy) > 0.3 && right - left > 12 && bottom - top > 12) {
      pick = { fx, fy, row: bytes.readUInt32LE(i * 4) };
    }
  }
  assert.equal(detail.boundaries.polygons, Math.min(30000, count));
  assert.equal(detail.boundaries.vertices, vertices);
  assert.ok(pick);
  const b = await canvasBox(page);
  await page.mouse.click(b.x + pick.fx * b.w, b.y + pick.fy * b.h);
  await settled(page);
  const rows = await page.evaluate(() => window.__cnxProbe.selection().rows);
  assert.deepEqual(rows, [pick.row]);
  return { count, vertices, matched: true };
}

for (const name of names) {
  describe(`overlay cost on ${name}`, () => {
    test("boundaries and molecules", async () => {
      const dir = path.join(folder, `${name}.cnx`);
      const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
      const sections = manifest.spatial.sections;
      const withBoundaries = sections.filter((s) => s.boundaries !== null);
      const withMolecules = sections.filter((s) => s.molecules !== null);
      const row = { sections: sections.length, cells: manifest.n_cells };
      results[name] = row;
      const target = [...withBoundaries].sort((a, b) => b.boundaries.n_polygons - a.boundaries.n_polygons)[0] ?? withMolecules[0];
      const app = await startAppOn(dir);
      try {
        const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
        page.problems = [];
        page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
        const t0 = Date.now();
        await page.goto(`${app.url}?page=spatial&dataset=a`, { waitUntil: "networkidle" }).catch(() => undefined);
        await page.evaluate(() => window.__cnxProbe?.page());
        await settled(page, 600);
        row.open_ms = Date.now() - t0;
        row.gpu = await page.evaluate(() => {
          const gl = document.createElement("canvas").getContext("webgl2");
          const ext = gl?.getExtension("WEBGL_debug_renderer_info");
          const renderer = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
          gl?.getExtension("WEBGL_lose_context")?.loseContext();
          return { backend: window.__cnxProbe.gpu().backend, renderer };
        });
        if (!target) {
          const s = await state(page);
          assert.ok(s.panels.length > 0);
          assert.deepEqual(s.errors, []);
          assert.deepEqual(page.problems, []);
          row.note = "control without boundaries or molecules";
          await page.close();
          return;
        }
        // the section with the most outlines, alone
        if (sections.length > 1) {
          const want = sections.find((s) => s.id === target.id);
          const box = (n) => chipBox(page, new RegExp(`^\\s*${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`));
          if (!(await (await box(want.name)).isChecked())) await (await box(want.name)).click();
          for (const id of (await state(page)).controls.sections) {
            if (id === target.id) continue;
            const o = sections.find((s) => s.id === id);
            if (await (await box(o.name)).isChecked()) await (await box(o.name)).click();
          }
          await settled(page, 800);
        }
        row.section = { id: target.id, cells: target.n, polygons: target.boundaries?.n_polygons ?? 0, vertices: target.boundaries?.n_vertices ?? 0, molecules: target.molecules?.n ?? 0 };
        await page.evaluate(() => {
          window.__long = 0;
          new PerformanceObserver((l) => {
            for (const e of l.getEntries()) window.__long = Math.max(window.__long, e.duration);
          }).observe({ entryTypes: ["longtask"] });
        });
        if (target.boundaries !== null) {
          // The overview can legitimately draw zero rings under the 4 px
          // threshold. Record it, then use a view where outlines are visible.
          row.overview_polygons = (await state(page)).panels[0].overlays?.boundaries.polygons ?? 0;
          row.zoom_steps = 0;
          const zoom = page.locator('.cnx-tools button[aria-label="Zoom in"]').first();
          const describe = async () => {
            const s = await state(page);
            const p = s.panels[0];
            return { camera: p.camera, boundaries: p.overlays?.boundaries, errors: s.errors };
          };
          row.overview = await describe();
          while (!(await state(page)).panels[0].overlays?.boundaries.polygons && row.zoom_steps < 12) {
            await zoom.click({ timeout: 5000 });
            row.zoom_steps++;
            await sleep(220);
          }
          await settled(page, 400);
          // Leave room above the threshold for the Settings drawer.
          await zoom.click();
          await zoom.click();
          await settled(page, 400);
          row.zoom_steps += 2;
          row.detail = await describe();
          assert.ok(row.detail.boundaries?.polygons, "no visible outlines after zoom");
          if (process.env.CNX_VERIFY_XENIUM === "1" && name === "xenium-prime") {
            row.reference = await verifyXenium(page, dir, target, row.detail);
            await page.close();
            return;
          }
          await openSettings(page);
          const cells = page.locator(".cnx-drawer[aria-label=Settings] button", { hasText: /^Cells: / });
          while ((await cells.textContent()) !== "Cells: off") await cells.click();
          await closeSettings(page);
          row.fps_plain = await fps(page);
          await openSettings(page);
          row.beforeToggle = await describe();
          const d1 = await drawsNow(page);
          const t1 = await page.evaluate(() => performance.now());
          await cells.click();
          try {
            row.boundaries_ms = await until(page, t1, d1, (s) => s.panels[0].overlays?.boundaries.polygons > 0, 15000);
          } catch (error) {
            row.afterToggle = await describe();
            row.draws = [d1, await drawsNow(page)];
            throw error;
          }
          const s = await state(page);
          row.boundaries = { polygons: s.panels[0].overlays.boundaries.polygons, vertices: s.panels[0].overlays.boundaries.vertices };
          await closeSettings(page);
          row.fps_boundaries = await fps(page);
          await openSettings(page);
          while ((await cells.textContent()) !== "Cells: off") await cells.click();
          await closeSettings(page);
        }
        if (target.boundaries === null) row.fps_plain = await fps(page);
        if (target.molecules !== null) {
          const genes = gunzipSync(readFileSync(path.join(dir, target.molecules.genes.path))).toString("utf8").split(/\r?\n/).filter((g) => g !== "");
          await openSettings(page);
          await page.locator("label", { hasText: /^\s*Molecules\s*$/ }).locator("input").check();
          const input = page.locator("#cnx-molecule-input");
          await input.waitFor();
          const d2 = await drawsNow(page);
          const t2 = await page.evaluate(() => performance.now());
          await input.fill(genes[0]);
          await input.press("Enter");
          row.molecules_ms = await until(page, t2, d2, (s) => s.panels[0].overlays?.molecules.points > 0);
          const m = (await state(page)).panels[0].overlays.molecules;
          row.molecules = { genes: m.genes, points: m.points, truncated: m.truncated };
          const d3 = await drawsNow(page);
          const t3 = await page.evaluate(() => performance.now());
          const before = m.points;
          await input.fill(genes[Math.min(1, genes.length - 1)]);
          await input.press("Enter");
          row.gene_again_ms = await until(page, t3, d3, (s) => s.panels[0].overlays?.molecules.points !== before || genes.length < 2);
          await closeSettings(page);
          row.fps_molecules = await fps(page);
        }
        row.long_task_ms = Math.round(await page.evaluate(() => window.__long));
        assert.deepEqual(page.problems, []);
        assert.deepEqual((await state(page)).errors, []);
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
