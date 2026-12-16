import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { ROOT, startBrowser, startBuilder } from "./harness.mjs";

test("set preview columns and individual region presets", async (t) => {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "section-looks-"));
  const answer = path.join(tmp, "pick.txt");
  process.env.CNX_E2E_PICS = tmp;
  process.env.CNX_E2E_PICK_IMAGE_FILE = answer;
  process.env.CNX_E2E_PICK = path.join(ROOT, "inst/extdata/examples/small_spatialdata.zip");
  writeFileSync(answer, path.join(tmp, "ok.png"));
  const browser = await startBrowser();
  t.after(() => browser.close());
  const app = await startBuilder({ setup: readFileSync(path.join(import.meta.dirname, "pictures.R"), "utf8") });
  t.after(() => app.stop());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(e.stack));
  let edits = 0,
    sent = 0,
    reply = 0;
  page.on("websocket", (ws) => {
    ws.on("framesent", ({ payload }) => {
      if (String(payload).includes("bld_edit")) {
        edits++;
        sent = Date.now();
      }
    });
    ws.on("framereceived", ({ payload }) => {
      if (String(payload).includes("bld_state")) reply = Date.now();
    });
  });
  await page.goto(app.address);
  const wait = (fn) => page.waitForFunction(fn, null, { timeout: 120000 });
  await page.waitForSelector("#bld-app[data-ready=true]");
  await page.locator("[data-action=add-files]").click();
  await page.locator("[data-action=preview-view-spatial]").click({ timeout: 240000 });
  const sample = page.getByLabel("Sample column", { exact: true });
  const roi = page.getByLabel("ROI column", { exact: true });
  await page.getByText(/^Spatial sections \(/).click();
  console.log("sample choices", await sample.locator("option").allTextContents());
  const report = async (label) =>
    console.log(
      label,
      await page.evaluate(() => [
        window.__bldProbe.preview?.placements,
        JSON.parse(window.__bldProbe.recipe.json).datasets[0].spatial,
        document.querySelector(".bld-preview")?.innerText,
      ]),
      page.problems,
    );
  // BI-P15: a stored column name can go stale after a source is replaced.
  // The select only offers valid choices, so send the old name through the recipe editor.
  await page.evaluate(() => window.Shiny.setInputValue("bld_edit", JSON.stringify({
    rid: 9871, path: ["datasets", "d01", "spatial", "sample_column"], value: "former_sample",
  }), { priority: "event" }));
  await wait(() => window.__bldProbe.problems.some(p => p.code === "BI-P15"));
  assert.equal(await page.locator(".bld-build").isDisabled(), true);
  await sample.selectOption({ label: "cell_type" });
  await wait(() => !window.__bldProbe.problems.some(p => p.code === "BI-P15"));
  await page.getByLabel("Preview sample", { exact: true }).waitFor();
  await sample.selectOption("");
  await page.getByLabel("Preview sample", { exact: true }).waitFor({ state: "detached" });
  await roi.selectOption({ label: "cell_type" });
  await page.getByLabel("Preview regions").selectOption("separate");
  const showAll = page.getByLabel("Show all panels", { exact: true });
  if (await showAll.count()) await showAll.check();
  try {
    await page.waitForFunction(() => window.__bldProbe.preview?.placements?.length === 3, null, { timeout: 10000 });
  } catch (e) {
    await report("separate");
    throw e;
  }
  const jobs = await page.evaluate(() => window.__bldProbe.jobs.length);
  const workers = () => {
    const rows = execFileSync("ps", ["-eo", "pid=,ppid=,comm="], { encoding: "utf8" })
      .trim()
      .split("\n")
      .map((line) => line.trim().split(/\s+/));
    const tree = new Set([String(app.pid)]);
    for (let count = 0; count !== tree.size;) {
      count = tree.size;
      for (const [pid, parent] of rows) if (tree.has(parent)) tree.add(pid);
    }
    return rows.filter(([pid, , name]) => tree.has(pid) && name === "R").map(([pid]) => pid);
  };
  const processes = workers();
  assert.ok(processes.includes(String(app.pid)));
  const observed = new Set(processes);
  const monitor = setInterval(() => workers().forEach((p) => observed.add(p)), 50);
  t.after(() => clearInterval(monitor));
  const baseline = edits;
  await page.getByText(/^Point appearance and orientation/).click();
  const field = page.getByLabel("Apply settings to");
  for (const [region, size, opacity, rotation] of [
    ["A", 6, 0.3, 25],
    ["B", 12, 0.6, 50],
    ["C", 18, 0.9, 75],
  ]) {
    await field.selectOption(region);
    for (const [title, key, number] of [
      ["Point size", "size", size],
      ["Point opacity", "opacity", opacity],
      ["View rotation", "rotation", rotation],
    ]) {
      const input = page.getByLabel(title, { exact: true }).last();
      await input.fill(String(number));
      await input.press("Tab");
      try {
        await page.waitForFunction(
          ([region, key, n]) => window.__bldProbe.preview?.placements?.some((p) => p.region === region && p[key] === n),
          [region, key, number],
          { timeout: 10000 },
        );
      } catch (error) {
        console.log(title, region, await page.evaluate(() => window.__bldProbe.preview?.placements), page.problems);
        throw error;
      }
    }
  }
  clearInterval(monitor);
  assert.deepEqual([...observed], processes);
  assert.equal(edits - baseline, 9);
  assert.equal(await page.evaluate(() => window.__bldProbe.jobs.length), jobs);
  const rows = await page.evaluate(() => window.__bldProbe.preview.placements);
  assert.deepEqual(
    rows.map((p) => [p.region, p.size, p.opacity, p.rotation]),
    [
      ["A", 6, 0.3, 25],
      ["B", 12, 0.6, 50],
      ["C", 18, 0.9, 75],
    ],
  );
  console.log("regions", rows, "jobs", jobs);
  assert.deepEqual(page.problems, []);
});
