// Gate-A style check of the Gene expression page against the numeric references (tests/reference/<name>.json): the
// colour range, the colour of the 10 fixed cells for one gene, the mean of 3 genes (no derive request), the mean of 10
// genes (one derive request), RGB, and the draw order. EXP-C-02, 03, 07, 09 and CT-17.
//
//   CNX_E2E_CNX=<folder with <name>.cnx> [CNX_E2E_NAMES=a,b] npm run e2e:expression:reference
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { ROOT, settled, startAppOn, startBrowser } from "../projection/harness.mjs";
import { addGenes, channels, check, clearGenes, deriveRequests, openExpression, sameColour, state, viridis } from "./helpers.mjs";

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

const colourAt = (page, rows) => page.evaluate((r) => window.__cnxProbe.colorOf(0, r), rows);
const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

for (const name of names) {
  describe(name, () => {
    test("one gene, three genes, ten genes, RGB and the draw order", async () => {
      const ref = JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", `${name}.json`), "utf8"));
      const e = ref.expression;
      const rows = e.cell_index_1based.map((i) => i - 1);
      const present = e.genes.filter((g) => e.values[g].nnz > 0).sort((a, b) => e.values[b].nnz - e.values[a].nnz);
      assert.ok(present.length >= 10, `only ${present.length} of the reference genes have values`);
      const app = await startAppOn(path.join(folder, `${name}.cnx`));
      try {
        const page = await openExpression(browser, app, "a");
        const n = ref.n_cells;
        // EXP-C-01: nothing chosen, nothing read
        let s = await state(page);
        assert.equal(s.panels[0].colorBy.kind, "none");
        // CT-17: one gene
        const g = present[0];
        const t0 = Date.now();
        await addGenes(page, g, 400);
        console.log(`  ${name}: ${g} chosen and drawn, quiet after ${Date.now() - t0} ms (400 ms of it is the wait for quiet)`);
        s = await state(page);
        assert.deepEqual(s.errors, []);
        assert.equal(s.panels[0].colorBy.kind, "gene");
        const max = e.values[g].max;
        assert.ok(Math.abs(s.panels[0].color.range[1] - max) <= 1e-4 * Math.max(1, max), `range ${s.panels[0].color.range} against max ${max}`);
        const got = await colourAt(page, rows);
        rows.forEach((r, k) => sameColour(got[k], viridis(e.values[g].cells[k], 0, s.panels[0].color.range[1]), `${g} at row ${r}`));
        // EXP-C-09: draw order, high on top
        const pos = await page.evaluate(({ r, n }) => {
          const o = window.__cnxProbe.drawOrder(0, n);
          const at = new Map();
          o.forEach((row, i) => at.set(row, i));
          return r.map((x) => at.get(x));
        }, { r: rows, n });
        const vals = e.values[g].cells;
        for (let i = 0; i < rows.length; i++) for (let j = 0; j < rows.length; j++) if (vals[i] > vals[j]) assert.ok(pos[i] > pos[j], `${g}: row ${rows[i]} (${vals[i]}) drawn before row ${rows[j]} (${vals[j]})`);
        await check(page, "Highest expression on top", false);
        s = await state(page);
        assert.equal(s.controls.topFirst, false);
        const plain = await page.evaluate(({ r }) => window.__cnxProbe.drawOrder(0, Math.max(...r) + 1).filter((x, i) => x !== i).length, { r: rows });
        assert.equal(plain, 0, "the data set's own order when the switch is off");
        await check(page, "Highest expression on top", true);
        // EXP-C-02: the mean of three genes, no derive request
        await clearGenes(page, 400);
        await addGenes(page, present.slice(0, 3).join(","), 500);
        s = await state(page);
        assert.equal(deriveRequests(s.requests).length, 0, "no derive request for 3 genes");
        let want = rows.map((_, k) => mean(present.slice(0, 3).map((x) => e.values[x].cells[k])));
        let range = s.panels[0].color.range[1];
        let col = await colourAt(page, rows);
        rows.forEach((r, k) => sameColour(col[k], viridis(want[k], 0, range), `mean of 3 at row ${r}`));
        // EXP-C-03: ten genes, one derive request, the same meaning
        await addGenes(page, present.slice(3, 10).join(","), 500);
        const t1 = Date.now();
        for (;;) {
          s = await state(page);
          if (deriveRequests(s.requests).some((d) => d.ok !== undefined) || Date.now() - t1 > 60_000) break;
          await new Promise((r) => setTimeout(r, 100));
        }
        await settled(page, 500);
        s = await state(page);
        console.log(`  ${name}: the mean of 10 genes was there after ${Date.now() - t1} ms`);
        assert.equal(deriveRequests(s.requests).length, 1, JSON.stringify(deriveRequests(s.requests)));
        assert.equal(s.panels[0].colorBy.kind, "gene");
        assert.deepEqual(s.errors, []);
        want = rows.map((_, k) => mean(present.slice(0, 10).map((x) => e.values[x].cells[k])));
        range = s.panels[0].color.range[1];
        col = await colourAt(page, rows);
        rows.forEach((r, k) => {
          const w = viridis(want[k], 0, range);
          const c = channels(col[k]);
          for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(c[ch] - w[ch]) <= 4, `mean of 10 at row ${r}: ${col[k]} against [${w}]`);
        });
        // back to nine genes: no further request
        await page.locator(`.cnx-chosen button[aria-label="Remove ${present[9]}"]`).click();
        await settled(page, 500);
        s = await state(page);
        assert.equal(s.controls.genes.length, 9, "the chip took the gene away");
        assert.equal(deriveRequests(s.requests).length, 1, "nothing derived for nine genes");
        // G-05: the same ten genes again are not computed again
        await addGenes(page, present[9], 500);
        s = await state(page);
        assert.equal(s.controls.genes.length, 10);
        assert.equal(deriveRequests(s.requests).length, 1, "the same set is not derived twice");
        // EXP-C-07: RGB, each channel on its own maximum
        await clearGenes(page, 400);
        const three = present.slice(0, 3);
        await addGenes(page, three.join(","), 400);
        await check(page, "RGB co-expression", true);
        s = await state(page);
        assert.deepEqual(s.controls.rgb, three);
        col = await colourAt(page, rows);
        rows.forEach((r, k) => {
          const want3 = three.map((x) => Math.round(Math.min(1, e.values[x].cells[k] / e.values[x].max) * 255));
          const c = channels(col[k]);
          for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(c[ch] - want3[ch]) <= 1, `RGB at row ${r}: ${col[k]} against [${want3}]`);
        });
        assert.deepEqual(page.problems, []);
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
