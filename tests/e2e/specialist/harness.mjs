// What the end-to-end tests of the specialist pages (Trajectory, Immune repertoire, HLA motifs, Trekker) stand on:
// the harness of the Projection page, and an app that serves any number of data sets, so that a test can put a
// data set with a content next to one without. Observations are made through `window.__cnxProbe` only (spec 11).
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

export { canvasBox, drag, lassoRect, openSettings, closeSettings, setSlider, settled, startBrowser, useTool, choose, f32, u8 } from "../projection/harness.mjs";
export const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
export const TINY = path.join(ROOT, "tests", "protocol-samples", "tiny.cnx");
export const FIXTURES = path.join(ROOT, "tests", "specialist-fixtures");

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

/** A copy of a data set in the app's temporary folder whose manifest `edit` has changed. */
export function variant(tmp, source, name, edit) {
  const dir = path.join(tmp, "datasets", `${name}.cnx`);
  cpSync(source, dir, { recursive: true });
  const file = path.join(dir, "manifest.json");
  const m = JSON.parse(readFileSync(file, "utf8"));
  edit(m);
  writeFileSync(file, JSON.stringify(m));
  return dir;
}

/**
 * The Viewer on these data sets (`make(tmp)` returns `[{ id, name, dir, trekker_image? }]`, the first is the one it opens; `trekker_image` is the entry of config.json, its `file` relative to the app folder `tmp`), served by R.
 * `app.tmp` is the folder the copies live in.
 */
export async function startMany(make, page = "projection") {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "cnx-e2e-"));
  const list = make(tmp);
  const config = {
    config: 1,
    package_version: "9.0.0",
    cnx_version: 1,
    name: "e2e",
    datasets: list.map((d) => ({ id: d.id, name: d.name, path: d.dir, fingerprint: fingerprintOf(d.dir), ...(d.trekker_image === undefined ? {} : { trekker_image: d.trekker_image }) })),
    initial_dataset: list[0].id,
    initial_page: page,
    welcome: null,
    host: "127.0.0.1",
    port: null,
    upload_ui: false,
    max_upload_mb: null,
    login: false,
  };
  writeFileSync(path.join(tmp, "config.json"), JSON.stringify(config));
  const port = await freePort();
  const proc = spawn("Rscript", [path.join(ROOT, "tests", "e2e", "projection", "serve.R"), process.env.CNX_E2E_CHECKOUT ?? ROOT, "config.json", String(port)], { cwd: tmp, stdio: ["ignore", "pipe", "pipe"] });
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
    tmp,
    log: () => log,
    datasets: list.map((d) => ({ ...d, fingerprint: fingerprintOf(d.dir), manifest: JSON.parse(readFileSync(path.join(d.dir, "manifest.json"), "utf8")) })),
    async stop() {
      const gone = new Promise((r) => proc.once("exit", r));
      proc.kill();
      await gone;
      rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    },
  };
}

/** A page on the app at `?page=<page>&dataset=<id>`, with the errors it raises written down. */
export async function openOn(browser, app, query, { width = 1200, height = 900 } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.url}?${query}`, { waitUntil: "networkidle" });
  return page;
}

/** The probe's answers as plain data. */
export const snapshot = (page) =>
  page.evaluate(() => {
    const p = window.__cnxProbe;
    return { page: p.page(), panels: p.panels(), controls: p.controls(), selection: p.selection(), requests: p.requests(), errors: p.errors(), legend: p.legend(), table: p.table(), stats: p.stats(), filters: p.filters(), summary: p.summary() };
  });

/** The URLs the data set was asked for since the page opened, as paths below the data set. */
export const paths = (s) => s.requests.map((r) => r.url.replace(/^.*\/cnx-data\/[^/]+\//, ""));

/** Keep the panel tools visible beside the settings drawer in the comparison. */
export async function frameShot(page, path) {
  const size = page.viewportSize();
  await page.setViewportSize({ width: 1840, height: 1080 });
  const button = page.locator(".cnx-selection-bar button", { hasText: "Focus" });
  await button.waitFor();
  await page.locator(".cnx-settings-button").click();
  const handle = page.locator(".cnx-drawer-handle");
  for (let i = 0; i < 16; i++) await handle.press("ArrowLeft");
  await page.screenshot({ path });
  await handle.press("End");
  await page.locator(".cnx-drawer-close").click();
  if (size) await page.setViewportSize(size);
}
