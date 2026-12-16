// Gate A, item 1: the Projection page shows each exported sample data set as its numeric reference says
// (tests/reference/<name>.json): the cells, the counts of the levels of the first group, and the coordinates (the
// number, the extremes and the sum of absolute values of every axis, of the coordinates the page has uploaded).
//
//   CNX_E2E_CNX=<folder with <name>.cnx> npm run e2e:reference
//
// Data sets of the folder that have no reference are skipped, as are those that are not there.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { drag, openPage, openSettings, closeSettings, ROOT, settled, startAppOn, startBrowser, useTool } from "./harness.mjs";

const folder = process.env.CNX_E2E_CNX;
if (folder === undefined) throw new Error("set CNX_E2E_CNX to the folder with the .cnx data sets");
const names = (process.env.CNX_E2E_NAMES ?? "visium-prostate,visium-breast,visium-dlpfc,visium-mouse_brain,xenium-prime,cosmx,ms,eae,tcell,allen,1m").split(",").filter((n) => existsSync(path.join(folder, `${n}.cnx`)));
let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const close = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-4 * Math.max(1, Math.abs(b)), `${what}: ${a} against ${b}`);

for (const name of names) {
  describe(name, () => {
    test("the cells, the counts of the first group and the coordinates of the first projection", async () => {
      const ref = JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", `${name}.json`), "utf8"));
      const app = await startAppOn(path.join(folder, `${name}.cnx`));
      try {
        const page = await openPage(browser, app);
        await settled(page, 500);
        const state = await page.evaluate(() => {
          const p = window.__cnxProbe;
          return { panels: p.panels(), legend: p.legend(), errors: p.errors() };
        });
        assert.deepEqual(state.errors, []);
        const m = app.a.manifest;
        assert.equal(state.panels[0].nPoints, ref.n_cells);
        assert.equal(m.n_cells, ref.n_cells);
        // the first group's levels and counts
        const col = m.groups.main_group ?? m.groups.columns[0];
        const refCol = Object.entries(ref.meta).find(([k]) => k.toLowerCase() === col.toLowerCase())?.[1];
        assert.ok(refCol, `no reference for the column ${col}`);
        const shown = Object.fromEntries(state.legend[0].items.map((i) => [i.label, i.count]));
        assert.equal(Object.values(shown).reduce((a, b) => a + b, 0), ref.n_cells);
        for (const [level, count] of Object.entries(refCol.levels.counts)) assert.equal(shown[level] ?? 0, count, `level ${level}`);
        // the coordinates of the projection the page opened on
        const proj = state.panels[0].space.replace("projection:", "");
        const info = m.projections.find((p) => p.id === proj);
        const refProj = Object.entries(ref.projections).find(([k]) => k.toLowerCase() === info.name.toLowerCase())?.[1];
        assert.ok(refProj, `no reference for the projection ${info.name}`);
        const stats = await page.evaluate((n) => {
          const rows = Array.from({ length: n }, (_, i) => i);
          const xyz = window.__cnxProbe.coords(0, rows);
          const out = [];
          for (let a = 0; a < xyz[0].length; a++) {
            let min = Infinity;
            let max = -Infinity;
            let abs = 0;
            let na = 0;
            for (const r of xyz) {
              const v = r[a];
              if (Number.isNaN(v)) {
                na++;
                continue;
              }
              if (v < min) min = v;
              if (v > max) max = v;
              abs += Math.abs(v);
            }
            out.push({ n: xyz.length, n_na: na, min, max, abs_sum: abs });
          }
          return out;
        }, ref.n_cells);
        const refAxes = Object.values(refProj.columns);
        assert.equal(stats.length, refAxes.length);
        stats.forEach((s, i) => {
          const r = refAxes[i];
          assert.equal(s.n, r.n);
          assert.equal(s.n_na, r.n_na ?? 0, `axis ${i} cells without a position`);
          close(s.min, r.min, `axis ${i} min`);
          close(s.max, r.max, `axis ${i} max`);
          close(s.abs_sum, r.abs_sum, `axis ${i} abs_sum`);
        });
        // a filter that keeps the biggest level of the group leaves as many cells as the reference counts there
        const meta = m.meta.find((c) => c.name === col);
        if (meta?.levels !== undefined) {
          const [level, want] = Object.entries(refCol.levels.counts).sort((x, y) => y[1] - x[1])[0];
          await openSettings(page);
          const chip = page.locator(`.cnx-chip-button[data-column="${col}"]`);
          await chip.click();
          const row = page.locator(`[id="${await chip.getAttribute("aria-controls")}"]`);
          const menuBox = await row.boundingBox();
          assert.ok(menuBox && menuBox.y >= 0 && menuBox.y + menuBox.height <= page.viewportSize().height + 1, "all filter choices are reachable within the window");
          await row.locator("button", { hasText: "None" }).click();
          await row.locator(".cnx-check").filter({ hasText: new RegExp(`^\\s*${level.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).locator("input").check();
          await page.locator(".cnx-drawer[aria-label=Settings] .cnx-drawer-close").click();
          await closeSettings(page);
          await settled(page, 500);
          const shown = await page.evaluate(() => window.__cnxProbe.statusLine());
          assert.equal(shown.shown, want, `cells left by the filter on ${col} = ${level}`);
        }
        await page.close();
      } finally {
        await app.stop();
      }
    });

    test("the table of every cell the page can place, and the file R makes of it, have the reference's cells and counts", async () => {
      const ref = JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", `${name}.json`), "utf8"));
      const app = await startAppOn(path.join(folder, `${name}.cnx`));
      try {
        const page = await openPage(browser, app);
        await settled(page, 500);
        await useTool(page, "Box");
        await drag(page, [0.001, 0.001], [0.999, 0.999]);
        await settled(page, 500);
        const sel = await page.evaluate(() => ({ n: window.__cnxProbe.selection().n, visibleN: window.__cnxProbe.selection().visibleN }));
        assert.ok(sel.visibleN > 0, "the box selected nothing");
        await page.locator(".cnx-seltable-collapsed button", { hasText: "Show table" }).click();
        await page.waitForFunction(() => window.__cnxProbe.table().open && !window.__cnxProbe.table().loading, null, { timeout: 120_000 });
        const t = await page.evaluate(() => window.__cnxProbe.table());
        assert.equal(t.nRows, sel.visibleN);
        await page.locator(".cnx-seltable-buttons button", { hasText: "Download" }).click();
        const [download] = await Promise.all([page.waitForEvent("download", { timeout: 1_800_000 }), page.locator(".cnx-popmenu-list button", { hasText: "CSV" }).click()]);
        const lines = readFileSync(await download.path(), "utf8").split("\n");
        if (lines[lines.length - 1] === "") lines.pop();
        assert.equal(lines.length - 1, sel.visibleN, "one row per selected cell");
        const header = lines[0].split(",").map((h) => h.replaceAll('"', ""));
        assert.deepEqual(header, t.columns.map((c) => (c === "@cell" ? "barcode" : c)));
        const out = await page.evaluate(() => window.__cnxProbe.lastExport());
        assert.equal(out.nRows, sel.visibleN);
        // every cell is selected when the page can place all of them: the file then has the reference's counts
        if (sel.visibleN === ref.n_cells) {
          const col = app.a.manifest.groups.main_group ?? app.a.manifest.groups.columns[0];
          const refCol = Object.entries(ref.meta).find(([k]) => k.toLowerCase() === col.toLowerCase())[1];
          const at = header.indexOf(col);
          assert.ok(at > 0, `the file has no column ${col}`);
          const counts = {};
          const seen = new Set();
          for (let i = 1; i < lines.length; i++) {
            const f = lines[i].split(",");
            const level = (f[at] ?? "").replaceAll('"', "");
            counts[level] = (counts[level] ?? 0) + 1;
            seen.add(f[0]);
          }
          assert.equal(seen.size, ref.n_cells, "the barcodes in the file are all different");
          for (const [level, count] of Object.entries(refCol.levels.counts)) assert.equal(counts[level] ?? 0, count, `level ${level} in the file`);
        }
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
