// B-03, B-04: the workspace in a real browser, against the real R server. The
// page is read through `window.__bldProbe` and the elements it draws.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { openBuilder, startBrowser, startBuilder } from "./harness.mjs";

const here = import.meta.dirname;
const setupOf = (name) => readFileSync(path.join(here, name), "utf8");
// the second `configurable` is the data set whose values are still written (`values_pending` in states.R)
const STATES = ["queued", "probing", "configurable", "configurable", "ready", "blocked", "failed", "changed", "relink"];

let browser;
before(async () => {
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
});

const ready = (page) => page.waitForSelector("#bld-app[data-ready=true]", { timeout: 30_000 });
const probe = (page, read) => page.evaluate(`(${read.toString()})(window.__bldProbe)`);
const settled = (page, version) =>
  page.waitForFunction((v) => window.__bldProbe.recipe.version >= v, version, { timeout: 15_000 });

describe("the states of a data set", () => {
  let app;
  let page;
  before(async () => {
    app = await startBuilder({ setup: setupOf("states.R") });
    page = await openBuilder(browser, app);
    await ready(page);
  });
  after(async () => {
    await page?.close();
    await app?.stop();
  });

  test("each is shown in the bar, with its label", async () => {
    assert.deepEqual(await probe(page, (p) => p.datasets.map((d) => d.status)), STATES);
    const shown = await page.$$eval(".bld-databar [role=option]", (os) => os.map((o) => o.getAttribute("data-status")));
    assert.deepEqual(shown, STATES);
    const text = await page.$$eval(".bld-dataset-status", (os) => os.map((o) => o.textContent.trim()));
    assert.equal(new Set(text).size, 9, `labels: ${text.join(" | ")}`);
    assert.ok(text[2].includes("30%"), `the ingest task is at 30%: ${text[2]}`);
  });

  test("the build is off, and the status bar says why", async () => {
    assert.deepEqual(await probe(page, (p) => ({ enabled: p.buildState.enabled, blocking: p.buildState.blocking, running: p.buildState.running })), { enabled: false, blocking: 3, running: false });
    assert.equal(await page.locator(".bld-build").isDisabled(), true);
    assert.equal(await page.locator(".bld-problems").textContent(), "3 items need attention");
  });

  test("the count goes to the first problem: its data set opens and its field has the focus", async () => {
    await page.locator(".bld-problems").click();
    await page.waitForFunction(() => window.__bldProbe.selected === "d06");
    await page.waitForFunction(() => document.activeElement?.getAttribute("data-field") === "source");
    assert.deepEqual(await probe(page, (p) => p.problems.filter((x) => x.level === "block").map((x) => x.code).sort()), ["BI-S02", "BI-S07", "BI-S11"]);
  });

  test("the background line names the running work", async () => {
    const text = await page.locator(".bld-background").textContent();
    assert.match(text, /Reading the file header|Reading the content|Writing the expression matrix/);
  });

  test("the keys move between the data sets", async () => {
    await page.locator('[data-dataset="d01"]').focus();
    await page.keyboard.press("ArrowDown");
    assert.equal(await probe(page, (p) => p.selected), "d02");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("data-dataset")), "d02");
    await page.keyboard.press("End");
    assert.equal(await probe(page, (p) => p.selected), "d09");
    await page.keyboard.press("Home");
    assert.equal(await probe(page, (p) => p.selected), "d01");
  });

  test("the page raised no error", () => {
    assert.deepEqual(page.problems, []);
  });
});

describe("a Builder with its data sets read", () => {
  let app;
  before(async () => {
    app = await startBuilder({ setup: setupOf("plain.R") });
  });
  after(async () => {
    await app?.stop();
  });

  test("the build can start, and R is asked when the button is pressed", async () => {
    const page = await openBuilder(browser, app);
    await ready(page);
    assert.deepEqual(await probe(page, (p) => ({ enabled: p.buildState.enabled, blocking: p.buildState.blocking, running: p.buildState.running })), { enabled: true, blocking: 0, running: false });
    await page.locator(".bld-build").click();
    await page.waitForFunction(() => window.__bldProbe.notice !== null);
    // this Builder has no engine: R refuses the build and the page says why
    assert.match(await probe(page, (p) => p.notice), /build/);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("a name typed is R's after Enter, and is there after a refresh", async () => {
    const page = await openBuilder(browser, app);
    await ready(page);
    const before = await probe(page, (p) => p.recipe.version);
    const name = page.locator('.bld-page input[data-field="name"]');
    await name.fill("PBMC 3k");
    await name.press("Enter");
    await settled(page, before + 1);
    assert.equal(await probe(page, (p) => p.datasets[0].name), "PBMC 3k");
    assert.equal(JSON.parse(await probe(page, (p) => p.recipe.json)).datasets[0].name, "PBMC 3k");
    await page.reload();
    await ready(page);
    assert.equal(await probe(page, (p) => p.datasets[0].name), "PBMC 3k");
    assert.equal(await page.locator('.bld-page input[data-field="name"]').inputValue(), "PBMC 3k");
    await page.close();
  });

  test("a name R refuses is put back, with the reason", async () => {
    const page = await openBuilder(browser, app);
    await ready(page);
    const held = await page.locator('.bld-page input[data-field="name"]').inputValue();
    const name = page.locator('.bld-page input[data-field="name"]');
    await name.fill("Brain");
    await name.press("Enter");
    await page.waitForFunction(() => window.__bldProbe.notice !== null);
    assert.equal(await name.inputValue(), held);
    assert.ok((await probe(page, (p) => p.notice)).length > 0);
    await page.close();
  });

  test("another page sees a change at once", async () => {
    const a = await openBuilder(browser, app);
    const b = await openBuilder(browser, app);
    await ready(a);
    await ready(b);
    const before = await probe(b, (p) => p.recipe.version);
    await a.locator('.bld-outputbar input[data-field="output.name"]').fill("shared");
    await a.keyboard.press("Enter");
    await settled(b, before + 1);
    assert.equal(await b.locator('.bld-outputbar input[data-field="output.name"]').inputValue(), "shared");
    await a.close();
    await b.close();
  });

  test("two changes made in one turn of the page both arrive", async () => {
    const page = await openBuilder(browser, app);
    await ready(page);
    const before = await probe(page, (p) => p.recipe.version);
    await page.evaluate(() => {
      const k = document.querySelector('.bld-outputbar select[data-field="output.kind"]');
      for (const value of ["datasets", "app", "datasets"]) {
        k.value = value;
        k.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await settled(page, before + 3);
    const recipe = JSON.parse(await probe(page, (p) => p.recipe.json));
    assert.equal(recipe.output.kind, "datasets");
    await page.close();
  });
});

describe("a data set whose values of the metadata are still being written", () => {
  let app;
  before(async () => {
    app = await startBuilder({ setup: setupOf("values.R") });
  });
  after(async () => {
    await app?.stop();
  });

  const buildOf = (page) => probe(page, (p) => ({ enabled: p.buildState.enabled, blocking: p.buildState.blocking, running: p.buildState.running }));

  test("says so, and the build waits though nothing blocks it", async () => {
    const page = await openBuilder(browser, app);
    await ready(page);
    assert.deepEqual(await probe(page, (p) => p.datasets.map((d) => ({ status: d.status, values: d.values }))), [{ status: "configurable", values: "pending" }]);
    assert.equal(await page.locator('[data-field="values.pending"]').count(), 1);
    assert.deepEqual(await buildOf(page), { enabled: false, blocking: 0, running: false });
    assert.equal(await page.locator(".bld-build").isDisabled(), true);
    assert.equal(await page.locator(".bld-problems").count(), 0);
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("the build is offered, without a reload, when the values are written", async () => {
    const page = await openBuilder(browser, app);
    await ready(page);
    assert.equal(await page.locator(".bld-build").isDisabled(), true);
    writeFileSync(path.join(app.tmp, "values.written"), "");
    await page.waitForFunction(() => window.__bldProbe.datasets[0].values === "ready", null, { timeout: 15_000 });
    assert.equal(await page.locator('[data-field="values.pending"]').count(), 0);
    assert.deepEqual(await buildOf(page), { enabled: true, blocking: 0, running: false });
    assert.equal(await page.locator(".bld-build").isEnabled(), true);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("a narrow window", () => {
  let app;
  before(async () => {
    app = await startBuilder({ setup: setupOf("states.R") });
  });
  after(async () => {
    await app?.stop();
  });

  test("has no sideways scroll, and the build button and the status bar are in view", async () => {
    const page = await openBuilder(browser, app, { viewport: { width: 390, height: 800 } });
    await ready(page);
    const fit = await page.evaluate(() => ({
      wide: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      build: document.querySelector(".bld-build").getBoundingClientRect().toJSON(),
      bar: document.querySelector(".bld-statusbar").getBoundingClientRect().toJSON(),
      height: window.innerHeight,
      width: window.innerWidth,
    }));
    assert.ok(fit.wide <= 0, `the page is ${fit.wide}px wider than the window`);
    assert.ok(fit.build.bottom <= fit.height && fit.build.top >= 0, `the build button is at ${fit.build.top}..${fit.build.bottom} of ${fit.height}`);
    assert.ok(fit.build.right <= fit.width && fit.build.left >= 0);
    assert.ok(fit.bar.bottom <= fit.height);
    // all nine data sets can be reached in the bar, the page below it
    assert.equal(await page.locator("[role=option]").count(), 9);
    await page.locator('[data-dataset="d09"]').scrollIntoViewIfNeeded();
    await page.locator('[data-dataset="d09"]').click();
    assert.equal(await probe(page, (p) => p.selected), "d09");
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("keeps the build button in view when the page is scrolled to the end", async () => {
    const page = await openBuilder(browser, app, { viewport: { width: 390, height: 600 } });
    await ready(page);
    const inView = async () => {
      const box = await page.locator(".bld-build").boundingBox();
      assert.ok(box !== null && box.y >= 0 && box.y + box.height <= 600, JSON.stringify(box));
    };
    await inView();
    await page.evaluate(() => document.querySelector(".bld-shell").scrollTo(0, 1e6));
    await inView();
    await page.close();
  });
});

describe("the keyboard alone", () => {
  let app;
  before(async () => {
    app = await startBuilder({ setup: setupOf("plain.R") });
  });
  after(async () => {
    await app?.stop();
  });

  test("goes from the data set bar to the build button in at most eleven Tab presses, and builds with Enter", async () => {
    const page = await openBuilder(browser, app);
    await ready(page);
    await page.locator('[data-dataset="d01"]').focus();
    const stops = [];
    for (let i = 0; i < 12; i++) {
      await page.keyboard.press("Tab");
      stops.push(await page.evaluate(() => document.activeElement?.getAttribute("data-field") ?? document.activeElement?.className ?? ""));
      if (stops.at(-1).includes("bld-build")) break;
    }
    assert.ok(stops.at(-1).includes("bld-build"), `the Tab stops were: ${stops.join(" > ")}`);
    // the output options (B-08) are on the way: name, kind, folder, opens-on, welcome, upload, login
    // plus the "Connection settings" disclosure (FP-08): one stop while it is closed
    assert.ok(stops.length <= 11, `${stops.length} stops: ${stops.join(" > ")}`);
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.__bldProbe.notice !== null);
    await page.close();
  });
});
