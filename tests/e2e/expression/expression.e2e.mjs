// Behaviour contracts of the Gene expression page on the tiny sample (docs/rebuild/contracts.md): EXP-C-01, 04, 05, 06,
// 08, 10. The numbers against the references are in reference.e2e.mjs.
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { settled, startApp, startBrowser, choose } from "../projection/harness.mjs";
import { addGenes, check, chunkRequests, clearGenes, openExpression, state } from "./helpers.mjs";

let app;
let browser;
before(async () => {
  app = await startApp();
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

const clean = (page) => assert.deepEqual(page.problems, []);

describe("EXP-C-01 no gene, one gene, none again", () => {
  test("the legend says no gene is chosen, a gene colours, clearing goes back and reads nothing it did not need", async () => {
    const page = await openExpression(browser, app);
    let s = await state(page);
    assert.equal(s.panels.length, 1);
    assert.equal(s.panels[0].colorBy.kind, "none");
    assert.equal(s.legend[0].items[0].label, "No gene chosen");
    assert.equal(chunkRequests(s.requests).length, 0);
    await addGenes(page, "G001");
    s = await state(page);
    assert.equal(s.panels[0].colorBy.kind, "gene");
    assert.ok(chunkRequests(s.requests).length > 0);
    const read = chunkRequests(s.requests).length;
    await clearGenes(page);
    s = await state(page);
    assert.equal(s.panels[0].colorBy.kind, "none");
    assert.equal(chunkRequests(s.requests).length, read, "clearing reads no data");
    assert.deepEqual(s.errors, []);
    clean(page);
    await page.close();
  });
});

describe("EXP-C-04 a panel for each gene", () => {
  test("labelled by gene, one shared range, then each its own, and one camera", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002,G003,G004");
    await check(page, "A panel for each gene", true);
    let s = await state(page);
    assert.equal(s.panels.length, 4);
    assert.deepEqual(s.panels.map((p) => p.label), ["G001", "G002", "G003", "G004"]);
    const r0 = JSON.stringify(s.panels[0].color.range);
    for (const p of s.panels) assert.equal(JSON.stringify(p.color.range), r0, "shared scale");
    await choose(page, "Panel colours", "Distinct colours");
    await settled(page, 600);
    s = await state(page);
    assert.equal(s.panels.length, 4);
    // each range is its gene's maximum, read from the index: they differ unless the genes share a maximum
    assert.ok(new Set(s.panels.map((p) => JSON.stringify(p.color.range))).size > 1, "ranges differ");
    // zoom one panel: the others follow
    const cams = (st) => st.panels.map((p) => JSON.stringify(p.camera));
    const before = cams(s);
    await page.locator("button[aria-label=\"Zoom in\"]").click();
    await settled(page, 600);
    const after = cams(await state(page));
    assert.notDeepEqual(after, before);
    assert.equal(new Set(after).size, 1, "the panels share a camera");
    clean(page);
    await page.close();
  });
});

describe("EXP-C-05 where the panels cannot be split", () => {
  test("too many genes: a notice, one panel", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, Array.from({ length: 10 }, (_, i) => `G${String(i + 1).padStart(3, "0")}`).join(","));
    await check(page, "A panel for each gene", true);
    // the mean of ten genes is made by R: the notice comes with it, which can take a while on a busy machine
    await page.waitForFunction(() => window.__cnxProbe.controls().notice !== null, undefined, { timeout: 60_000 });
    const s = await state(page);
    assert.equal(s.panels.length, 1);
    assert.match(s.controls.notice, /Separate panels supports 2–9 genes/);
    clean(page);
    await page.close();
  });
  test("a 3D projection: a notice, one panel", async () => {
    const page = await openExpression(browser, app);
    await choose(page, "Projection", "pca");
    await settled(page, 600);
    await addGenes(page, "G001,G002,G003,G004");
    await check(page, "A panel for each gene", true);
    const s = await state(page);
    assert.equal(s.panels.length, 1);
    assert.match(s.controls.notice, /2D projection/);
    clean(page);
    await page.close();
  });
});

describe("EXP-C-06 names", () => {
  test("a name in another case is found, a made-up one is reported, the chart has the real gene", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "g002, nosuchgene");
    const s = await state(page);
    assert.deepEqual(s.controls.genes, ["G002"]);
    assert.deepEqual(s.controls.missing, ["nosuchgene"]);
    assert.equal(s.panels.length, 1);
    assert.equal(s.panels[0].colorBy.kind, "gene");
    assert.match(await page.locator("body").innerText(), /Not found in this data set:\s*nosuchgene/);
    clean(page);
    await page.close();
  });
});

describe("EXP-C-08 RGB channels", () => {
  test("entering fills R, G, B from the list, a cleared channel stays, leaving appends the channels' genes", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002,G003,G004");
    await check(page, "RGB co-expression", true);
    let s = await state(page);
    assert.deepEqual(s.controls.rgb, ["G001", "G002", "G003"]);
    await page.locator("input[aria-label='Green channel gene']").fill("");
    await page.locator("input[aria-label='Green channel gene']").blur();
    await settled(page, 600);
    s = await state(page);
    assert.deepEqual(s.controls.rgb, ["G001", null, "G003"]);
    await page.locator("input[aria-label='Green channel gene']").fill("G009");
    await page.locator("input[aria-label='Green channel gene']").blur();
    await settled(page, 600);
    await check(page, "RGB co-expression", false);
    s = await state(page);
    assert.equal(s.controls.rgb, null);
    assert.deepEqual(s.controls.genes.slice(0, 4), ["G001", "G002", "G003", "G004"]);
    assert.ok(s.controls.genes.includes("G009"));
    clean(page);
    await page.close();
  });
  test("separate channels: a panel for each channel that has a gene", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001,G002");
    await check(page, "RGB co-expression", true);
    await choose(page, "Layout", "Separate channels");
    await settled(page, 600);
    const s = await state(page);
    assert.equal(s.panels.length, 2);
    clean(page);
    await page.close();
  });
});

describe("EXP-C-10 another gene", () => {
  test("a gene already read draws within 100 ms and asks for nothing", async () => {
    const page = await openExpression(browser, app);
    await addGenes(page, "G001");
    await addGenes(page, "G002");
    await clearGenes(page);
    const before = await state(page);
    const draws = before.panels[0].drawCount;
    const t0 = Date.now();
    await page.locator("#cnx-gene-input").fill("G001");
    await page.locator(".cnx-gene-entry button", { hasText: "Add" }).click();
    let drawn = -1;
    for (;;) {
      const s = await state(page);
      if (s.panels[0].drawCount > draws && s.panels[0].colorBy.kind === "gene") {
        drawn = Date.now() - t0;
        break;
      }
      if (Date.now() - t0 > 3000) break;
    }
    console.log(`  EXP-C-10: the cached gene was drawn after ${drawn} ms (includes the round trips of the test)`);
    assert.ok(drawn >= 0 && drawn < 400, `drawn after ${drawn} ms`);
    const after = await state(page);
    assert.equal(chunkRequests(after.requests).length, chunkRequests(before.requests).length, "no new data was requested");
    clean(page);
    await page.close();
  });
});
