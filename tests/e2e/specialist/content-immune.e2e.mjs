// FP-04 / FP-09: the Immune repertoire page on the content data sets (cnx-content), against the numbers of the old
// Viewer for the same data (tests/reference/content/pages/<name>.immune.json, made by
// tools/reference/pages/capture_immune_old.mjs and condense_immune.mjs). Skipped when the data sets are not on this
// machine. Run with
//
//   CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e node --test --test-timeout=600000 ../tests/e2e/specialist/content-immune.e2e.mjs
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { choose, openOn, ROOT, startBrowser, startMany } from "./harness.mjs";
import { stats } from "../stats/helpers.mjs";

const CONTENT = process.env.CNX_CONTENT_CNX ?? "C:/Users/wangx/Projects/data/large-examples/cnx-content";
const SHOTS = process.env.CNX_E2E_SHOTS ?? "C:/Users/wangx/Projects/catch/rebuild/fps/shots";
const SETS = [
  ["p", "pbmc-tcr-bcr"],
  ["h", "hla-dextramer"],
].filter(([, name]) => existsSync(path.join(CONTENT, `${name}.cnx`)) && existsSync(path.join(ROOT, "tests", "reference", "content", "pages", `${name}.immune.json`)));
const ref = (name) => JSON.parse(readFileSync(path.join(ROOT, "tests", "reference", "content", "pages", `${name}.immune.json`), "utf8"));
const P = "immune_repertoire";
const TABS = ["Clonal UMAP", "Abundance", "Diversity", "Homeostasis", "Isotype", "Paired Scatter", "Clone Sharing", "Compare", "SizeDist"];

let browser;
let app;
before(async () => {
  if (SETS.length === 0) return;
  mkdirSync(SHOTS, { recursive: true });
  browser = await startBrowser();
  app = await startMany(
    (tmp) => SETS.map(([id, name]) => ({ id, name, dir: path.join(CONTENT, `${name}.cnx`) })),
    P,
  );
});
after(async () => {
  await app?.stop();
  await browser?.close();
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tab = (page, name) => page.locator(`[data-tab="${name}"]`).click();
const pick = (page, id, value) => page.locator(`[id="${P}-${id}"]`).selectOption(value);
/** The traces of the figure on show (the first visible plotly graph), as plain data. */
const traces = (page) =>
  page.evaluate(() => {
    const g = [...document.querySelectorAll(".js-plotly-plot")].find((e) => e.offsetParent !== null);
    return g?.data ? g.data.map((t) => ({ type: t.type, name: t.name, x: t.x, y: t.y, orientation: t.orientation })) : null;
  });
/** Reads the figure until `check` has nothing to say about it (it returns ""), or says what differed after the time is up. */
async function until(page, check, timeout = 90_000) {
  const t0 = Date.now();
  let why = "no figure";
  for (;;) {
    const t = await traces(page);
    if (t !== null) {
      why = check(t);
      if (why === "") return t;
    }
    if (Date.now() - t0 > timeout) assert.fail(why);
    await sleep(500);
  }
}
const close = (a, b, tol = 1e-5) => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a));
const sameNumbers = (a, b, tol) => a.length === b.length && a.every((v, i) => close(v, b[i], tol));

/** Abundance: one line per sample, the points as the old page has them. */
const abundanceCheck = (want) => (t) => {
  if (t.length !== want.series.length) return `${t.length} traces, want ${want.series.length}`;
  for (const [i, s] of want.series.entries()) {
    const m = t.find((u) => u.name === s);
    if (m === undefined) return `no trace ${s}`;
    if (!sameNumbers(want.x[i], m.x) || !sameNumbers(want.y[i], m.y)) return `${s}: x ${JSON.stringify(m.x)} y ${JSON.stringify(m.y)}, want ${JSON.stringify(want.x[i])} ${JSON.stringify(want.y[i])}`;
  }
  return "";
};
/** Stacked bars (Homeostasis, Isotype): a trace per series, a value per category. */
const barsCheck = (want) => (t) => {
  for (const [i, s] of want.series.entries()) {
    const m = t.find((u) => u.name === s);
    if (m === undefined) return `no trace ${s}`;
    if (JSON.stringify(m.x) !== JSON.stringify(want.categories) || !sameNumbers(want.values[i], m.y, 1e-4)) return `${s}: ${JSON.stringify(m.y)}, want ${JSON.stringify(want.values[i])}`;
  }
  return t.length === want.series.length ? "" : `${t.length} traces, want ${want.series.length}`;
};

for (const [id, name] of SETS) {
  const R = ref(name);
  describe(`${name}: the immune repertoire tabs against the old Viewer`, () => {
    const open = async () => {
      const page = await openOn(browser, app, `page=${P}&dataset=${id}`, { width: 1440, height: 900 });
      await page.locator(`[data-tab="Abundance"]`).waitFor();
      return page;
    };

    test("the tabs are the old page's, and the statistics have no Receptor control (all receptors counted together)", async () => {
      const page = await open();
      const names = await page.locator("[data-tab]").evaluateAll((e) => e.map((x) => x.getAttribute("data-tab")));
      assert.ok(TABS.every((t) => names.includes(t) || t === "Isotype" || t === "Compare"), names.join(","));
      await tab(page, "Abundance");
      await until(page, () => "");
      const s = await stats(page);
      assert.equal(s.controls.receptor, undefined);
      assert.deepEqual(s.controls.chain.choices, R.chains);
      assert.deepEqual(page.problems, []);
      await page.close();
    });

    test("Abundance: the four clone definitions and each chain draw the old lines", async () => {
      const page = await open();
      await tab(page, "Abundance");
      for (const d of ["gene", "nt", "aa", "strict"]) {
        await pick(page, "definition", d);
        await until(page, abundanceCheck(R.abundance[`${d}/both`]));
      }
      await pick(page, "definition", "aa");
      for (const c of R.chains.filter((c) => c !== "both")) {
        if (R.abundance[`aa/${c}`] === undefined) continue;
        await pick(page, "chain", c);
        await until(page, abundanceCheck(R.abundance[`aa/${c}`]));
      }
      await page.screenshot({ path: path.join(SHOTS, `content-immune-${name}-abundance.png`) });
      assert.deepEqual(page.problems, []);
      await page.close();
    });

    test("Homeostasis and Isotype draw the old bars", async () => {
      const page = await open();
      await tab(page, "Homeostasis");
      await pick(page, "definition", "aa");
      await until(page, barsCheck(R.bars["homeostasis/aa"]));
      await pick(page, "definition", "gene");
      await until(page, barsCheck(R.bars["homeostasis/gene"]));
      if ((await page.locator(`[data-tab="Isotype"]`).count()) > 0) {
        await tab(page, "Isotype");
        const want = R.bars.isotype;
        if (want.empty === undefined) await until(page, barsCheck(want));
        else await until(page, (t) => (t.some((u) => (u.x ?? []).length > 0) ? "isotype drawn for a repertoire without BCR" : ""));
      }
      assert.deepEqual(page.problems, []);
      await page.close();
    });

    test("Diversity (gene clones): the groups on the x axis, 20 bootstrap points each with the old mean", async () => {
      const page = await open();
      // the clone definition stays "gene", as in the old page's capture
      await tab(page, "Diversity");
      await until(page, (t) => {
        const pts = t.filter((u) => u.type === "scatter");
        const want = Object.entries(R.diversity.groups);
        if (pts.length !== want.length) return `${pts.length} point traces, want ${want.length}`;
        for (const [g, w] of want) {
          const m = pts.find((u) => u.name === g);
          if (m === undefined) return `no group ${g}`;
          const mean = m.y.reduce((a, b) => a + b, 0) / m.y.length;
          if (m.y.length !== w.n || Math.abs(mean - w.mean) > 0.05) return `${g}: n ${m.y.length} mean ${mean}, want ${w.n} ${w.mean}`;
        }
        const box = t.find((u) => u.type === "box");
        // precomputed quartiles with no y data: without the orientation plotly lays the boxes down along x
        if (box?.orientation !== "v") return `box orientation ${box?.orientation}`;
        return JSON.stringify(box?.x) === JSON.stringify(R.diversity.boxX) ? "" : `box x ${JSON.stringify(box?.x)}`;
      });
      await page.screenshot({ path: path.join(SHOTS, `content-immune-${name}-diversity.png`) });
      await page.close();
    });

    test("Clone Sharing, Paired Scatter, Compare and SizeDist have the old counts", async () => {
      const page = await open();
      await tab(page, "Clone Sharing");
      await until(page, (t) => {
        const bar = t.find((u) => u.type === "bar");
        const want = Object.values(R.sharing);
        return bar !== undefined && JSON.stringify(bar.y) === JSON.stringify(want) ? "" : `bar ${JSON.stringify(bar?.y)}, want ${JSON.stringify(want)}`;
      });
      await tab(page, "Paired Scatter");
      await until(page, (t) => {
        const got = Object.fromEntries(t.map((u) => [u.name, (u.x ?? []).length]));
        return JSON.stringify(got) === JSON.stringify(R.scatter) ? "" : `${JSON.stringify(got)}, want ${JSON.stringify(R.scatter)}`;
      });
      if (R.compare !== null && (await page.locator(`[data-tab="Compare"]`).count()) > 0) {
        await tab(page, "Compare");
        await until(page, (t) => {
          const legend = t.filter((u) => /\(\d/.test(u.name ?? "")).map((u) => u.name);
          return JSON.stringify(legend) === JSON.stringify(R.compare.legend) ? "" : `${JSON.stringify(legend)}, want ${JSON.stringify(R.compare.legend)}`;
        });
        await page.screenshot({ path: path.join(SHOTS, `content-immune-${name}-compare.png`) });
      }
      await tab(page, "SizeDist");
      await until(page, (t) => (JSON.stringify(t.map((u) => (u.x ?? []).length)) === JSON.stringify(R.sizedist) ? "" : `${JSON.stringify(t.map((u) => (u.x ?? []).length))}, want ${JSON.stringify(R.sizedist)}`));
      assert.deepEqual(page.problems, []);
      await page.close();
    });

    test("the Clonal UMAP legend counts the cells of each expansion level, for each receptor", async () => {
      if (R.clonal === undefined) return;
      const page = await open();
      await tab(page, "Clonal UMAP");
      await sleep(3000);
      for (const [receptor, want] of Object.entries(R.clonal)) {
        if (Object.keys(R.clonal).length > 1) await choose(page, "Receptor", receptor);
        const t0 = Date.now();
        let got = {};
        for (;;) {
          const items = (await page.evaluate(() => window.__cnxProbe.legend()))?.[0]?.items ?? [];
          got = Object.fromEntries(items.map((i) => [i.label, i.count]));
          if (JSON.stringify(got) === JSON.stringify(want) || Date.now() - t0 > 30_000) break;
          await sleep(300);
        }
        // the order of the legend is not the old page's: compare as sets
        assert.deepEqual(Object.entries(got).sort(), Object.entries(want).sort(), `${name} ${receptor}`);
      }
      await page.close();
    });
  });
}
