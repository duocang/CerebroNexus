// VIV-1110. Use the four existing CNX exports. No downloads or data writes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { chipBox } from "../spatial/chips.mjs";
import { settled, startAppOn, startBrowser } from "../projection/harness.mjs";

const root = process.env.CNX_E2E_CNX;
for (const [name, count] of Object.entries({ allen: 59, eae: 52, ms: 6, cosmx: 8 })) {
  test(`VIV-1110 ${name} opens the grid and reaches the last section`, { skip: !root && "set CNX_E2E_CNX" }, async t => {
    const dir = path.join(root, name + ".cnx");
    const { spatial: { sections } } = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
    assert.equal(sections.length, count);
    const app = await startAppOn(dir);
    t.after(() => app.stop());
    const browser = await startBrowser();
    t.after(() => browser.close());
    const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    const problems = [];
    page.on("pageerror", e => problems.push(e.message));
    await page.goto(app.url + "?page=spatial&dataset=a", { waitUntil: "networkidle" });
    const state = async () => {
      await settled(page, 600);
      const s = await page.evaluate(() => {
        const p = window.__cnxProbe;
        return { panels: p.panels(), ids: p.controls().sections, errors: p.errors(),
          read: p.requests().map(r => /\/spatial\/(\d+)\//.exec(r.url)?.[1]).filter(Boolean) };
      });
      assert.deepEqual(s.errors, []);
      assert.ok(s.panels.length > 0);
      for (const panel of s.panels) assert.equal(panel.nPoints, sections.find(x => x.id === panel.section).n);
      return s;
    };
    const first = await state();
    assert.ok(first.read.length > 0 && first.ids.length < count);
    for (const id of first.read) assert.ok(first.ids.includes(id));
    const last = sections.at(-1);
    if (!first.ids.includes(last.id)) {
      const field = await chipBox(page, new RegExp("^\\s*" + last.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$"));
      await field.click();
    }
    const after = await state();
    assert.ok(after.ids.includes(last.id));
    assert.ok(after.read.includes(last.id));

    for (const id of after.read) assert.ok(first.ids.includes(id) || id === last.id);
    assert.ok(after.panels.some(p => p.section === last.id));
    const other = sections.at(-2);
    const hover = await chipBox(page, new RegExp("^\\s*" + other.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*$"));
    await hover.hover();
    await page.getByAltText("Cells of " + other.name, { exact: true }).waitFor();
    assert.deepEqual(problems, []);
    console.log(name, count, "sections,", first.panels.length, "initial panels,", new Set(first.read).size, "initial sections read");
  });
}
