// What the end-to-end tests of the Projection page stand on: an app folder with
// two data sets made from the committed sample, the R server running it, and a
// browser. Observations are made through `window.__cnxProbe` only (spec 11).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";

export const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
export const SAMPLE = path.join(ROOT, "tests", "protocol-samples", "tiny.cnx");
const require = createRequire(path.join(ROOT, "srcts", "package.json"));

/** The data set B: the sample with no author's choices and its cell types told apart by a suffix, so that a page showing A's levels while B is open is seen. */
function makeVariant(dir) {
  cpSync(SAMPLE, dir, { recursive: true });
  const file = path.join(dir, "manifest.json");
  const m = JSON.parse(readFileSync(file, "utf8"));
  m.defaults = null;
  const col = m.meta.find((c) => c.name === "cell_type");
  col.levels = col.levels.map((l) => `${l} (B)`);
  writeFileSync(file, JSON.stringify(m));
}

const fingerprintOf = (dir) => `cnx1-${createHash("md5").update(readFileSync(path.join(dir, "manifest.json"))).digest("hex")}`;

function freePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
}

/** Two data sets, `a` (the sample) and `b` (the variant), served by the Viewer. */
export async function startApp(extra = {}) {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-e2e-"));
  const a = path.join(tmp, "datasets", "a.cnx");
  const b = path.join(tmp, "datasets", "b.cnx");
  cpSync(SAMPLE, a, { recursive: true });
  makeVariant(b);
  return serve(tmp, a, b, extra);
}

/** One data set at `dir` (kept where it is), served as `a`. */
export async function startAppOn(dir, { published = null } = {}) {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-e2e-"));
  return serve(tmp, dir, null, { published });
}

async function serve(tmp, a, b, options = {}) {
  // `beforeStart(tmp)` runs after config.json is written and before the process starts (login files, environment)
  const { beforeStart, published = null, ...extra } = options;
  const config = {
    config: 1,
    package_version: "9.0.0",
    cnx_version: 1,
    name: "e2e",
    datasets: [
      { id: "a", name: "Alpha", path: a, fingerprint: fingerprintOf(a) },
      ...(b === null ? [] : [{ id: "b", name: "Beta", path: b, fingerprint: fingerprintOf(b) }]),
    ],
    initial_dataset: "a",
    initial_page: "projection",
    welcome: null,
    host: "127.0.0.1",
    port: null,
    upload_ui: false,
    max_upload_mb: null,
    login: false,
    ...extra,
  };
  writeFileSync(path.join(tmp, "config.json"), JSON.stringify(config));
  await beforeStart?.(tmp, config);
  const settings = published ? path.join(published, "config.json") : "config.json";
  const port = await freePort();
  const proc = spawn("Rscript", [path.join(import.meta.dirname, "serve.R"), ROOT, settings, String(port)], { cwd: tmp, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`the app did not start:\n${log}`)), 90_000);
    const look = setInterval(() => {
      if (/Listening on/.test(log)) {
        clearInterval(look);
        clearTimeout(t);
        resolve();
      }
    }, 100);
    proc.on("exit", () => reject(new Error(`the app stopped:\n${log}`)));
  });
  return {
    url: `http://127.0.0.1:${port}/`,
    /** What the R process has printed so far. */
    log: () => log,
    a: { dir: a, fingerprint: config.datasets[0].fingerprint, manifest: JSON.parse(readFileSync(path.join(a, "manifest.json"), "utf8")) },
    b: b === null ? null : { dir: b, fingerprint: config.datasets[1].fingerprint, manifest: JSON.parse(readFileSync(path.join(b, "manifest.json"), "utf8")) },
    async stop() {
      const gone = new Promise((r) => proc.once("exit", r));
      proc.kill();
      await gone;
      rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    },
  };
}

export async function startBrowser() {
  const { chromium, firefox, webkit } = require("playwright-core");
  const engine = process.env.CNX_E2E_BROWSER ?? "chromium";
  if (engine === "firefox") {
    return firefox.launch({ headless: true, firefoxUserPrefs: { "webgl.force-enabled": true } });
  }
  if (engine === "webkit") return webkit.launch({ headless: true });
  if (engine !== "chromium") throw new Error(`Unknown CNX_E2E_BROWSER: ${engine}`);
  return chromium.launch({
    channel: process.env.CNX_E2E_CHANNEL ?? "chrome",
    headless: true,
    args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  });
}

/** A page on the app, with the errors it raises written down. */
export async function openPage(browser, app) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 720 } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(app.url, { waitUntil: "networkidle" });
  await settled(page);
  return page;
}

const probeNow = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { page: p.page(), fingerprint: p.fingerprint(), panels: p.panels(), legend: p.legend(), selection: p.selection(), filters: p.filters(), statusLine: p.statusLine(), errors: p.errors(), requests: p.requests(), summary: p.summary() };
  });

/** The probe's answers as plain data. */
export const probe = probeNow;

/** Waits until the panel is ready and has not been drawn again for a while. */
export async function settled(page, quiet = 300) {
  const started = Date.now();
  let last = -1;
  let since = Date.now();
  for (;;) {
    const state = await page.evaluate(() => {
      const p = window.__cnxProbe;
      const panel = p?.panels()[0];
      return panel === undefined ? null : { state: panel.state, draws: panel.drawCount };
    });
    if (state !== null && state.state !== "loading") {
      if (state.draws !== last) {
        last = state.draws;
        since = Date.now();
      } else if (Date.now() - since >= quiet) return state;
    } else {
      since = Date.now();
    }
    if (Date.now() - started > 20_000) {
      const probe = await page.evaluate(() => ({
        page: window.__cnxProbe?.page(),
        errors: window.__cnxProbe?.errors(),
      }));
      throw new Error(`the page did not settle: ${JSON.stringify({ state, ...probe, problems: page.problems })}`);
    }
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** Picks an option of the drop-down with this label, by the mouse. */
export async function choose(page, label, option) {
  await page.locator(".cnx-select", { has: page.locator(".cnx-label", { hasText: label }) }).locator("button").click();
  await page.locator("[role=option]", { hasText: option }).first().click();
}

/** Opens the Settings drawer (nothing happens if it is open). */
export async function openSettings(page) {
  if ((await page.locator(".cnx-drawer[aria-label=Settings]").count()) === 0) await page.locator(".cnx-settings-button").click();
  await page.locator(".cnx-drawer[aria-label=Settings]").waitFor();
}

/** Closes it with Escape (nothing happens if it is closed). */
export async function closeSettings(page) {
  if ((await page.locator(".cnx-drawer[aria-label=Settings]").count()) > 0) await page.keyboard.press("Escape");
  await page.locator(".cnx-drawer[aria-label=Settings]").waitFor({ state: "detached" });
}

/** Sets a slider of the Settings drawer; the drawer is closed again if it was closed. */
export async function setSlider(page, label, value) {
  const was = (await page.locator(".cnx-drawer[aria-label=Settings]").count()) > 0;
  await openSettings(page);
  await page.locator(".cnx-slider", { has: page.locator("label", { hasText: label }) }).locator("input[type=range]").fill(String(value));
  if (!was) await closeSettings(page);
}

export async function canvasBox(page) {
  return page.$eval(".cnx-canvas-frame canvas", (c) => {
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
}

const TOOL_NAMES = { Lasso: "Lasso select", Box: "Box select", Pan: "Pan", Rotate: "Rotate" };
export async function useTool(page, name) {
  await page.locator(`.cnx-tools button[aria-label^="${TOOL_NAMES[name] ?? name}"]:visible`).first().click();
}

/** Drags the current tool from one point of the canvas to another, as fractions of its size. */
export async function drag(page, from, to, steps = 8) {
  const b = await canvasBox(page);
  const at = ([fx, fy]) => [b.x + b.w * fx, b.y + b.h * fy];
  await page.mouse.move(...at(from));
  await page.mouse.down();
  await page.mouse.move(...at(to), { steps });
  await page.mouse.up();
}

/** A lasso round a rectangle of the canvas. */
export async function lassoRect(page, [x0, y0], [x1, y1]) {
  const b = await canvasBox(page);
  const at = ([fx, fy]) => [b.x + b.w * fx, b.y + b.h * fy];
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0 + 0.001]];
  await page.mouse.move(...at(corners[0]));
  await page.mouse.down();
  for (const c of corners.slice(1)) await page.mouse.move(...at(c), { steps: 6 });
  await page.mouse.up();
}

export function f32(file) {
  const buf = readFileSync(file);
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}
export const u8 = (file) => new Uint8Array(readFileSync(file));

/** What the committed sample says, read from its files: levels, counts, the code of each cell and the coordinates. */
export function reference(dataset) {
  const columns = {};
  for (const c of dataset.manifest.meta) {
    if (c.kind !== "categorical" || c.dtype !== "u8") continue;
    columns[c.name] = { levels: c.levels, counts: c.counts, colors: c.colors, codes: u8(path.join(dataset.dir, c.res.path)) };
  }
  const proj = {};
  for (const p of dataset.manifest.projections) proj[p.name] = { id: p.id, dims: p.dims, xyz: f32(path.join(dataset.dir, p.res.path)) };
  return { n: dataset.manifest.n_cells, columns, proj };
}

/**
 * In-page driver for the drop-downs: opens the one with this label and presses the option, as the mouse does, with
 * `delays` of milliseconds in front of each step. Used where a contract fixes the time between two actions.
 */
export async function pick(page, steps) {
  return page.evaluate(async (list) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const waitFor = async (get) => {
      const t0 = performance.now();
      for (;;) {
        const v = get();
        if (v) return v;
        if (performance.now() - t0 > 10_000) throw new Error("the control did not appear");
        await sleep(5);
      }
    };
    const stamps = [];
    for (const { label, option, after = 0 } of list) {
      if (after > 0) await sleep(after);
      await frame();
      const box = await waitFor(() => [...document.querySelectorAll(".cnx-select")].find((s) => s.querySelector(".cnx-label")?.textContent === label));
      box.querySelector("button").click();
      const item = await waitFor(() => [...box.querySelectorAll("[role=option]")].find((o) => o.textContent?.trim().startsWith(option)));
      item.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      stamps.push(performance.now());
    }
    return stamps;
  }, steps);
}
