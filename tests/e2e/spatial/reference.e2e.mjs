// The Spatial page against the numeric references on the real spatial data sets (SP-04, SP-06, SP-08):
//  - the panels hold the cells of their sections and only the sections in view are read (SP-03);
//  - one gene colours a section with the values of the reference cells that lie in it, on the scale of the whole
//    space (SPT-C-?, CT-17); three genes give the channels (SPT-014);
//  - the Moran's I on the corner of a one-section view is what the old function gave (tests/reference/spatial), asks
//    R once for each section and gene, and is not asked again (SPT-C-07).
//
//   CNX_E2E_CNX=<folder with <name>.cnx> [CNX_E2E_NAMES=a,b] npm run e2e:spatial:reference
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { channels, deriveRequests, sameColour, viridis } from "../expression/helpers.mjs";
import { choose, ROOT, settled, startAppOn, startBrowser } from "../projection/harness.mjs";

const folder = process.env.CNX_E2E_CNX;
if (folder === undefined) throw new Error("set CNX_E2E_CNX to the folder with the .cnx data sets");
const names = (process.env.CNX_E2E_NAMES ?? "visium-breast,visium-dlpfc,visium-mouse_brain,visium-prostate,xenium-prime,cosmx,ms,eae,allen").split(",").filter((n) => existsSync(path.join(folder, `${n}.cnx`)));
let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const u32 = (file) => {
  const b = readFileSync(file);
  return new Uint32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const state = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { panels: p.panels(), controls: p.controls(), requests: p.requests(), errors: p.errors() };
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Leaves exactly the named section chosen. */
async function onlySection(page, manifest, id) {
  const sections = manifest.spatial.sections;
  if (sections.length < 2) return;
  const box = (name) => page.locator(".cnx-multiselect label, .cnx-multiselect .cnx-option", { hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).locator("input").first();
  const want = sections.find((s) => s.id === id);
  if (!(await box(want.name).isChecked())) await box(want.name).click();
  for (const other of (await state(page)).controls.sections) {
    if (other === id) continue;
    const o = sections.find((s) => s.id === other);
    if (await box(o.name).isChecked()) await box(o.name).click();
  }
  await settled(page, 600);
}

for (const name of names) {
  describe(name, () => {
    test("sections, one gene, three genes and Moran's I", async () => {
      const dir = path.join(folder, `${name}.cnx`);
      const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
      const ref = JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", `${name}.json`), "utf8"));
      const moran = JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", "spatial", `${name}.json`), "utf8")).moran;
      const e = ref.expression;
      const fixed = e.cell_index_1based.map((i) => i - 1);
      const present = e.genes.filter((g) => e.values[g].nnz > 0).sort((a, b) => e.values[b].nnz - e.values[a].nnz);
      const gene = present[0];
      assert.equal(gene, moran[0].gene, "the reference of Moran's I used the same gene");
      const app = await startAppOn(dir);
      try {
        const page = await browser.newPage({ viewport: { width: 1200, height: 900 } });
        page.problems = [];
        page.on("pageerror", (err) => page.problems.push(`pageerror: ${err.message}`));
        page.on("console", (m) => {
          if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
        });
        const t0 = Date.now();
        await page.goto(`${app.url}?page=spatial&dataset=a`, { waitUntil: "networkidle" });
        await settled(page, 600);
        console.log(`  ${name}: the page was quiet after ${Date.now() - t0} ms (600 ms of it is the wait for quiet)`);
        let s = await state(page);
        assert.deepEqual(s.errors, []);
        // SP-03: the panels are the sections of the choice, each with its cells; no other section is read
        const sections = manifest.spatial.sections;
        for (const p of s.panels) {
          const m = sections.find((x) => x.id === p.section);
          assert.equal(p.nPoints, m.n, `${name} section ${p.section}`);
        }
        const read = new Set(s.requests.map((r) => /\/spatial\/(\d+)\//.exec(r.url)?.[1]).filter((x) => x !== undefined));
        for (const id of read) assert.ok(s.panels.some((p) => p.section === id), `section ${id} was read and has no panel`);
        console.log(`  ${name}: ${sections.length} sections, ${s.panels.length} panels, sections read: ${[...read].join(",")}`);

        for (const [k, r] of moran.entries()) {
          const secInfo = sections.find((x) => x.id === r.section);
          const before = deriveRequests((await state(page)).requests).length;
          const t1 = Date.now();
          await onlySection(page, manifest, r.section);
          s = await state(page);
          assert.equal(s.panels.length, 1);
          assert.equal(s.panels[0].section, r.section);
          if (k === 0) {
            await choose(page, "Display mode", "Gene expression");
            await page.locator("#cnx-gene-input").fill(gene);
            await page.locator("#cnx-gene-input").press("Enter");
          }
          // the colours first (no R in it), then the Moran's I from R
          await settled(page, 400);
          s = await state(page);
          const t2 = Date.now() - t1;
          assert.equal(s.panels[0].colorBy.kind, "gene");
          assert.deepEqual(s.panels[0].colorBy.genes, [gene]);
          const max = e.values[gene].max;
          assert.ok(Math.abs(s.panels[0].color.range[1] - max) <= 1e-4 * Math.max(1, max), `range ${s.panels[0].color.range} against max ${max}`);
          // the reference cells that lie in this section have their reference colour
          const rows = u32(path.join(dir, secInfo.rows.path));
          const here = new Set(rows);
          const mine = fixed.map((row, i) => [row, i]).filter(([row]) => here.has(row));
          if (mine.length > 0) {
            const got = await page.evaluate((x) => window.__cnxProbe.colorOf(0, x), mine.map(([row]) => row));
            mine.forEach(([row, i], j) => sameColour(got[j], viridis(e.values[gene].cells[i], 0, s.panels[0].color.range[1]), `${gene} at row ${row}`));
          }
          // SPT-C-07: the value in the corner
          for (let waited = 0; waited < 120_000 && (await state(page)).controls.moran === null; waited += 200) await sleep(200);
          s = await state(page);
          const want = `${r.value.toFixed(3)}${r.of > r.n ? ` (${r.n}-cell subsample)` : ""}`;
          assert.equal(s.controls.moran, want, `Moran's I of ${r.section_name}`);
          const asked = deriveRequests(s.requests);
          assert.equal(asked.length, before + 1, "one request to R for the section and gene");
          assert.ok(asked.every((d) => d.ok !== undefined || d.error === undefined));
          console.log(`  ${name} ${r.section_name} (${r.of} cells): ${gene} drawn and Moran's I ${s.controls.moran} after ${Date.now() - t1} ms (R request ${Math.round(asked[asked.length - 1].ms)} ms; ${mine.length} reference cells here, drawn after ${t2} ms)`);
        }
        // the first section again: the answer is kept, R is not asked again
        if (moran.length > 1) {
          const asked = deriveRequests((await state(page)).requests).length;
          await onlySection(page, manifest, moran[0].section);
          await sleep(500);
          s = await state(page);
          assert.equal(s.controls.moran, `${moran[0].value.toFixed(3)}${moran[0].of > moran[0].n ? ` (${moran[0].n}-cell subsample)` : ""}`);
          assert.equal(deriveRequests(s.requests).length, asked, "the same section and gene are not asked of R again");
        }
        // two sections: no Moran's I
        if (sections.length > 1) {
          const other = sections.find((x) => x.id !== moran[0].section);
          const box = page.locator(".cnx-multiselect label, .cnx-multiselect .cnx-option", { hasText: other.name }).locator("input").first();
          if (!(await box.isChecked())) await box.click();
          await settled(page, 600);
          s = await state(page);
          assert.equal(s.controls.moran, null, "a grid has no Moran's I");
          await onlySection(page, manifest, moran[0].section);
        }
        // three genes: the channels, each on its own maximum
        const three = present.slice(0, 3);
        await choose(page, "Display mode", "RGB co-expression");
        for (const [i, g] of three.entries()) {
          const input = page.locator(`input[aria-label="${["Red", "Green", "Blue"][i]} channel gene"]`);
          await input.fill(g);
          await input.press("Tab");
        }
        await settled(page, 500);
        s = await state(page);
        assert.deepEqual(s.panels[0].colorBy, { kind: "rgb", genes: three });
        assert.equal(s.controls.moran, null, "no Moran's I in the RGB mode");
        const rows = u32(path.join(dir, sections.find((x) => x.id === moran[0].section).rows.path));
        const here = new Set(rows);
        const mine = fixed.map((row, i) => [row, i]).filter(([row]) => here.has(row));
        const got = await page.evaluate((x) => window.__cnxProbe.colorOf(0, x), mine.map(([row]) => row));
        mine.forEach(([row, i], j) => {
          const want3 = three.map((g) => Math.round(Math.min(1, e.values[g].cells[i] / e.values[g].max) * 255));
          const c = channels(got[j]);
          for (let ch = 0; ch < 3; ch++) assert.ok(Math.abs(c[ch] - want3[ch]) <= 1, `RGB at row ${row}: ${got[j]} against [${want3}]`);
        });
        // back to the groups: the points have their group colours and the corner is empty
        await choose(page, "Display mode", "Groups");
        await settled(page, 500);
        s = await state(page);
        assert.equal(s.panels[0].colorBy.kind, "category");
        assert.deepEqual(s.errors, []);
        assert.deepEqual(page.problems, []);
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
