// SPT-019 (B-13c): the author's presets of a section and of a ROI in the browser, on the data set `presets.cnx` the
// writer made (tests/protocol-samples/make-presets.R): three sections opening as a grid, "tuned" (turned 30 degrees and
// flipped on y, points of 8 at 0.4, and ROIs of its own), "plain" (no preset) and "partial" (points of 2.5).
import assert from "node:assert/strict";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { chipBox } from "./chips.mjs";
import { closeSettings, openSettings, ROOT, settled, setSlider, startAppOn, startBrowser } from "../projection/harness.mjs";

let app;
let browser;
before(async () => {
  app = await startAppOn(path.join(ROOT, "tests", "protocol-samples", "presets.cnx"));
  browser = await startBrowser();
});
after(async () => {
  await browser?.close();
  await app?.stop();
});

// the browser here has no graphics hardware, so the page shows two panels unless it is told to show all; the
// viewport is tall enough for every panel to be in view
async function open() {
  const page = await browser.newPage({ viewport: { width: 1200, height: 2400 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.url}?page=spatial&dataset=a`, { waitUntil: "networkidle" });
  await settled(page, 600);
  await showAll(page);
  return page;
}

async function showAll(page) {
  await openSettings(page);
  const box = page.locator(".cnx-drawer[aria-label=Settings] label", { hasText: "Show all panels" }).locator("input");
  if (!(await box.isChecked())) await box.click();
  await closeSettings(page);
  await settled(page, 600);
}

const controls = (page) => page.evaluate(() => window.__cnxProbe.controls());
const sliderValue = async (page, label) => {
  await openSettings(page);
  const v = await page.locator(".cnx-slider", { has: page.locator("label", { hasText: label }) }).locator("input[type=range]").inputValue();
  await closeSettings(page);
  return Number(v);
};
async function chooseSections(page, names) {
  for (const [name, on] of names) {
    const box = await chipBox(page, name);
    if ((await box.isChecked()) !== on) await box.click();
  }
  await settled(page, 600);
}

describe("SPT-019 the presets of a section", () => {
  test("each section opens with its own turn, point size and opacity, and a section with none as before", async () => {
    const page = await open();
    const c = await controls(page);
    assert.deepEqual(c.sections, ["000", "001", "002"]);
    assert.deepEqual(c.looks["000"], { turn: 30, flipX: false, flipY: true, pixels: 8, opacity: 0.4 });
    assert.deepEqual(c.looks["001"], { turn: 0, flipX: false, flipY: false, pixels: 4, opacity: 0.8 });
    assert.deepEqual(c.looks["002"], { turn: 0, flipX: false, flipY: false, pixels: 2.5, opacity: 0.8 });
    assert.deepEqual(page.problems, []);
    await page.close();
  });

  test("the opacity control shows the preset of the panel it acts on, and the reader's value is drawn on all of them", async () => {
    const page = await open();
    assert.equal(await sliderValue(page, "Point opacity"), 0.4);
    await setSlider(page, "Point opacity", 0.6);
    let c = await controls(page);
    assert.deepEqual(Object.values(c.looks).map((l) => l.opacity), [0.6, 0.6, 0.6]);
    // back at the data set's own opacity the presets are drawn again
    await setSlider(page, "Point opacity", 0.8);
    c = await controls(page);
    assert.deepEqual(Object.values(c.looks).map((l) => l.opacity), [0.4, 0.8, 0.8]);
    // the size control is a factor of each panel's own size
    await setSlider(page, "Point size", 2);
    await openSettings(page);
    const field = page.locator(".cnx-slider", { hasText: "Point size" });
    const auto = field.getByRole("switch", { name: "Auto", exact: true });
    const slider = field.getByRole("slider");
    await auto.check();
    await page.waitForFunction(() => document.querySelector(".cnx-slider input[type=range]:disabled"));
    assert.equal(await slider.isDisabled(), true);
    if (process.env.CNX_E2E_SHOTS) {
      await field.screenshot({ path: path.join(process.env.CNX_E2E_SHOTS, "point-auto.png") });
    }
    await auto.uncheck();
    await slider.waitFor();
    assert.equal(await slider.isEnabled(), true);
    assert.equal(await slider.inputValue(), "2");
    await closeSettings(page);
    c = await controls(page);
    assert.deepEqual(Object.values(c.looks).map((l) => l.pixels), [16, 8, 5]);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});

describe("SPT-019 the presets of a ROI", () => {
  test("a panel for each ROI has the ROI's turn, size and opacity, and the section's for what it leaves out", async () => {
    const page = await open();
    await chooseSections(page, [
      ["plain", false],
      ["partial", false],
    ]);
    const c = await controls(page);
    assert.deepEqual(c.sections, ["000"]);
    assert.deepEqual(c.rois, ["R1", "R2", "R10"]);
    assert.deepEqual(Object.values(c.looks), [
      { turn: -45, flipX: false, flipY: true, pixels: 3, opacity: 0.4 },
      { turn: 30, flipX: false, flipY: true, pixels: 8, opacity: 0.9 },
      { turn: 30, flipX: false, flipY: true, pixels: 12, opacity: 0.2 },
    ]);
    assert.deepEqual(page.problems, []);
    await page.close();
  });
});
