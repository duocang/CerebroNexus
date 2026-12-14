// What the end-to-end tests of the Builder stand on: the R server running the
// app, a browser, and the page seen through `window.__bldProbe` only (spec 11).
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";

export const ROOT = path.resolve(import.meta.dirname, "..", "..", "..");
const require = createRequire(path.join(ROOT, "srcts", "package.json"));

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

/**
 * The Builder in another R process. `setup` is R code that returns the app (it sees `scratch` and `access_key`);
 * without it the Builder starts empty.
 */
export async function startBuilder({ setup = null, key = randomBytes(32).toString("hex") } = {}) {
  const tmp = mkdtempSync(path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), "bld-e2e-"));
  const port = await freePort();
  const args = [path.join(import.meta.dirname, "serve.R"), ROOT, String(port), key];
  if (setup !== null) {
    const file = path.join(tmp, "setup.R");
    writeFileSync(file, setup);
    args.push(file);
  }
  const t0 = performance.now();
  const proc = spawn("Rscript", args, { cwd: tmp, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, TMPDIR: tmp, TEMP: tmp, TMP: tmp } });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  let listening = 0;
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`the Builder did not start:\n${log}`)), 120_000);
    const look = setInterval(() => {
      if (/Listening on/.test(log)) {
        listening = performance.now() - t0;
        clearInterval(look);
        clearTimeout(t);
        resolve();
      }
    }, 20);
    proc.on("exit", () => reject(new Error(`the Builder stopped:\n${log}`)));
  });
  return {
    url: `http://127.0.0.1:${port}/`,
    port,
    pid: proc.pid,
    key,
    /** The address with the key, as the console prints it. */
    address: `http://127.0.0.1:${port}/?access_key=${key}`,
    tmp,
    /** Milliseconds from the start of the process to the first "Listening on". */
    listeningMs: listening,
    log: () => log,
    async stop() {
      const gone = new Promise((r) => proc.once("exit", r));
      proc.kill();
      await gone;
      rmSync(tmp, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
    },
  };
}

/** Chrome; `args` are its flags (a page that draws with WebGL needs the software renderer in a headless run). */
export async function startBrowser({ args = [] } = {}) {
  const { chromium } = require("playwright-core");
  return chromium.launch({
    channel: process.env.CNX_E2E_CHANNEL ?? "chrome",
    headless: true,
    args,
  });
}

/** A page on the Builder with the errors it raises written down. */
export async function openBuilder(browser, app, { viewport = { width: 1280, height: 800 }, query = "" } = {}) {
  const page = await browser.newPage({ viewport });
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(`${app.address}${query}`, { waitUntil: "load" });
  return page;
}

/**
 * Connects to Shiny's WebSocket as the page would, giving `search` as the address of the page, and says whether the
 * server keeps the connection open for `ms` milliseconds.
 */
export function socketStaysOpen(app, search, ms = 1500) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${app.port}/websocket/`);
    let open = false;
    const timer = setTimeout(() => {
      ws.close();
      resolve(open);
    }, ms);
    ws.onopen = () => {
      open = true;
      ws.send(
        JSON.stringify({
          method: "init",
          data: {
            ".clientdata_pixelratio": 1,
            ".clientdata_url_protocol": "http:",
            ".clientdata_url_hostname": "127.0.0.1",
            ".clientdata_url_port": String(app.port),
            ".clientdata_url_pathname": "/",
            ".clientdata_url_search": search,
            ".clientdata_url_hash_initial": "",
            ".clientdata_singletons": "",
            ".clientdata_allowDataUriScheme": true,
          },
        }),
      );
    };
    ws.onclose = () => {
      clearTimeout(timer);
      resolve(false);
    };
    ws.onerror = (e) => {
      clearTimeout(timer);
      reject(new Error(`the socket failed: ${e.message ?? e}`));
    };
  });
}
