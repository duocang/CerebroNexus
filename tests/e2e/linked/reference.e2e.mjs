// The Linked views page on the real spatial data sets (L-01, L-02, L-03): a projection and a section side by side, one
// selection in both, the colour range with the ends cut off against the quantiles of the column read from its file
// (tests/reference has min, max and sum of the columns but no quantiles, so they are worked out here from the raw
// values), and a saved view loaded in a new session.
//
//   CNX_E2E_CNX=<folder with <name>.cnx> [CNX_E2E_NAMES=a,b] npm run e2e:linked:reference
//
// Times are written to $CNX_E2E_TIMES (a JSON lines file) when it is set.
import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { canvasBox, openSettings, closeSettings, settled, startAppOn, startBrowser } from "../projection/harness.mjs";

const folder = process.env.CNX_E2E_CNX;
if (folder === undefined) throw new Error("set CNX_E2E_CNX to the folder with the .cnx data sets");
const names = (process.env.CNX_E2E_NAMES ?? "visium-breast,xenium-prime,cosmx,ms,eae,allen").split(",").filter((n) => existsSync(path.join(folder, `${n}.cnx`)));
const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/l";
mkdirSync(SHOTS, { recursive: true });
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
const column = (dir, c) => {
  const b = readFileSync(path.join(dir, c.res.path));
  return c.res.dtype === "i32" ? new Int32Array(b.buffer, b.byteOffset, b.byteLength / 4) : new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4);
};
const quantile7 = (sorted, p) => {
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[Math.min(sorted.length - 1, lo + 1)] ?? sorted[lo]) - sorted[lo]);
};
const state = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { panels: p.panels(), controls: p.controls(), selection: p.selection(), requests: p.requests(), errors: p.errors(), legend: p.legend(), summary: p.summary(), exported: p.lastExport() };
  });
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const time = (record) => {
  if (process.env.CNX_E2E_TIMES !== undefined) appendFileSync(process.env.CNX_E2E_TIMES, `${JSON.stringify(record)}\n`);
  console.log(JSON.stringify(record));
};

for (const name of names) {
  describe(name, () => {
    test("a projection and a section: one selection, the clipped colour range, and the saved view back", async () => {
      const dir = path.join(folder, `${name}.cnx`);
      const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
      const app = await startAppOn(dir);
      try {
        const page = await browser.newPage({ viewport: { width: 1300, height: 900 } });
        page.problems = [];
        page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
        const t0 = Date.now();
        await page.goto(`${app.url}?page=linked_views`, { waitUntil: "networkidle" });
        await settled(page, 600);
        const opened = Date.now() - t0 - 600;
        let s = await state(page);
        const sec = manifest.spatial.sections[0];
        assert.deepEqual(s.panels.map((p) => p.space), ["projection:000", `section:${sec.id}`]);
        assert.deepEqual(s.panels.map((p) => p.nPoints), [manifest.n_cells, sec.n]);
        assert.deepEqual(s.errors, []);

        // the colour range against the quantiles of a numeric column
        const num = manifest.meta.find((c) => c.kind === "numeric" && c.res.dtype !== "f64" && column(dir, c).length === manifest.n_cells);
        const raw = column(dir, num);
        const finite = Float64Array.from(raw.filter((v) => Number.isFinite(v) && !(raw instanceof Int32Array && v === -2147483648))).sort();
        await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Colour by" }) }).locator("button").click();
        await page.locator("[role=option]", { hasText: new RegExp(`^\\s*${esc(num.name)}(\\s|$)`) }).first().click();
        const c0 = Date.now();
        await settled(page, 400);
        const colourMs = Date.now() - c0 - 400;
        s = await state(page);
        const asked = s.requests.length;
        await openSettings(page);
        const clipTimes = {};
        for (const [label, clip] of [["1-99%", 0.01], ["2-98%", 0.02], ["5-95%", 0.05], ["Full range", 0]]) {
          const t = Date.now();
          await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Colour range" }) }).locator("button").click();
          await page.locator("[role=option]", { hasText: label }).first().click();
          await settled(page, 300);
          clipTimes[label] = Date.now() - t - 300;
          s = await state(page);
          const want = clip === 0 ? [finite[0], finite[finite.length - 1]] : [quantile7(finite, clip), quantile7(finite, 1 - clip)];
          for (const p of s.panels) {
            assert.equal(p.color.clip, clip);
            assert.ok(Math.abs(p.color.range[0] - want[0]) <= 1e-5 * Math.max(1, Math.abs(want[0])), `${name} ${label}: ${p.color.range[0]} against ${want[0]}`);
            assert.ok(Math.abs(p.color.range[1] - want[1]) <= 1e-5 * Math.max(1, Math.abs(want[1])), `${name} ${label}: ${p.color.range[1]} against ${want[1]}`);
          }
          assert.equal(s.legend[0].bar.clipped, clip !== 0 && want[1] > want[0]);
        }
        assert.equal(s.requests.length, asked, "the range asks for nothing");
        await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: "Colour range" }) }).locator("button").click();
        await page.locator("[role=option]", { hasText: "1-99%" }).first().click();
        await settled(page, 400);

        await closeSettings(page);
        // one selection in the projection, both panels agree at the first frame that has it
        await page.evaluate(() => {
          window.__first = null;
          window.__t = performance.now();
          const tick = () => {
            const n = window.__cnxProbe.selection().n;
            if (n > 0 && window.__first === null) window.__first = { at: performance.now(), counts: window.__cnxProbe.panels().map((q) => q.nSelected) };
            window.__raf = requestAnimationFrame(tick);
          };
          tick();
        });
        const b = await canvasBox(page);
        const r = s.controls.rects[0];
        const [x0, y0, x1, y1] = [b.x + r.x + r.width * 0.25, b.y + r.y + r.height * 0.25, b.x + r.x + r.width * 0.75, b.y + r.y + r.height * 0.7];
        await page.mouse.move(x0, y0);
        await page.mouse.down();
        for (const [x, y] of [[x1, y0], [x1, y1], [x0, y1], [x0, y0 + 1]]) await page.mouse.move(x, y, { steps: 6 });
        await page.evaluate(() => (window.__up = performance.now()));
        await page.mouse.up();
        await page.waitForFunction(() => window.__first !== null, null, { timeout: 60_000 });
        const first = await page.evaluate(() => {
          cancelAnimationFrame(window.__raf);
          return { ...window.__first, up: window.__up };
        });
        s = await state(page);
        const rows = new Set(s.selection.rows);
        const secRows = u32(path.join(dir, "spatial", sec.id, "rows.u32"));
        const inSection = secRows.filter((r2) => rows.has(r2)).length;
        assert.ok(rows.size > 0);
        assert.deepEqual(s.panels.map((p) => p.nSelected), [rows.size, inSection]);
        assert.deepEqual(first.counts, [rows.size, inSection], "the first frame that has the selection has the counts of both panels");
        assert.deepEqual(s.summary.coverage, [rows.size, inSection]);
        // the barcodes of the selected cells, a static file, for "Save view" (CT-11); nothing else
        const extra = s.requests.slice(asked);
        assert.ok(extra.every((q) => q.kind === "text" && q.url.endsWith("cells/names.txt.gz")), `a selection asks for nothing else: ${JSON.stringify(extra.map((q) => [q.kind, q.url]))}`);
        assert.ok(!s.requests.some((q) => q.kind === "derive"));
        await page.screenshot({ path: path.join(SHOTS, `ref-${name}.png`) });

        // saved, and loaded in a new session
        await page.locator(".cnx-share-button").click();
        const wait = page.waitForEvent("download");
        await page.locator("dialog button", { hasText: "Download JSON" }).click({ timeout: 60_000 });
        const file = path.join(process.env.CNX_E2E_TMP ?? ".", `ref-view-${name}-${Date.now()}.json`);
        await (await wait).saveAs(file);
        const fresh = await browser.newPage({ viewport: { width: 1300, height: 900 } });
        await fresh.goto(`${app.url}?page=linked_views`, { waitUntil: "networkidle" });
        await settled(fresh, 600);
        const l0 = Date.now();
        await fresh.locator("input[aria-label='View file']").setInputFiles(file);
        await fresh.waitForFunction(() => window.__cnxProbe.controls().viewNote !== null, null, { timeout: 60_000 });
        await settled(fresh, 400);
        const loadMs = Date.now() - l0 - 400;
        const t = await state(fresh);
        assert.deepEqual(t.errors, []);
        assert.deepEqual(t.selection.rows, s.selection.rows);
        assert.deepEqual(t.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected, p.color, p.camera]), s.panels.map((p) => [p.space, p.nPoints, p.nVisible, p.nSelected, p.color, p.camera]));
        time({ dataset: name, cells: manifest.n_cells, sectionCells: sec.n, column: num.name, openMs: opened, colourMs, clipMs: clipTimes, selectionToBothPanelsMs: Math.round(first.at - first.up), selected: rows.size, inSection, loadViewMs: loadMs });
        assert.deepEqual(page.problems, []);
        await fresh.close();
        await page.close();
      } finally {
        await app.stop();
      }
    });
  });
}
