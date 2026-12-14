// What the tile tests (VIV-13j) stand on: the page bundle, the store worker and the node-side fixtures built with esbuild,
// a fake tile service that answers by docs/rebuild/tile-service.md (and counts, delays and fails on request), the same
// server proxying to a real Viewer app for the R tile route, and a Chrome in one of three backends:
//
//   CNX_VIV_BACKEND=swiftshader   software WebGL2 (the default)
//   CNX_VIV_BACKEND=gpu           the machine's GPU through Direct3D 11 (Windows)
//   CNX_VIV_BACKEND=flat          no WebGL at all: the Canvas 2D renderer draws
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const ROOT = path.resolve(import.meta.dirname, "..", "..", "..", "..");
const require = createRequire(path.join(ROOT, "srcts", "package.json"));
const LIB = import.meta.dirname;

export const BACKEND = process.env.CNX_VIV_BACKEND ?? "swiftshader";
const ARGS = {
  swiftshader: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
  gpu: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
  flat: ["--disable-3d-apis"],
};

/** Where the bundles and the results of a run go. */
export function tmpDir(name) {
  const base = process.env.CNX_E2E_TMP ?? os.tmpdir();
  mkdirSync(base, { recursive: true });
  return mkdtempSync(path.join(base, `${name}-`));
}

/** Builds the page, the store worker and the node library; returns the folder, the file names and the node library's exports. */
export async function build() {
  const { build: esbuild } = require("esbuild");
  const out = tmpDir("cnx-viv");
  const alias = { "@cnx": path.join(ROOT, "srcts", "src") };
  const common = { define: { "import.meta.url": JSON.stringify("http://localhost/") }, bundle: true, target: "es2022", alias, logLevel: "warning", absWorkingDir: ROOT, nodePaths: [path.join(ROOT, "srcts", "node_modules")] };
  await esbuild({ ...common, entryPoints: [path.join(LIB, "page.ts")], outfile: path.join(out, "page.js"), format: "iife", platform: "browser" });
  await esbuild({ ...common, entryPoints: [path.join(ROOT, "srcts", "src", "store", "worker.ts")], outfile: path.join(out, "store-worker.js"), format: "esm", platform: "browser" });
  await esbuild({ ...common, entryPoints: [path.join(LIB, "node.ts")], outfile: path.join(out, "node.mjs"), format: "esm", platform: "node" });
  const lib = await import(pathToFileURL(path.join(out, "node.mjs")).href);
  return { dir: out, lib, clean: () => rmSync(out, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) };
}

const HTML = "<!doctype html><html><head><meta charset=utf-8></head><body style='margin:0;background:#202020'><script src='/page.js'></script></body></html>";

/**
 * The server of the page and of the tile route. `add(fp, served)` registers a picture under a fingerprint; a request for
 * `/cnx-data/tile/<fp>/<sid>/<iid>` is answered from it. Everything else under `/cnx-data/` goes to `upstream` when given
 * (a real Viewer app: its tile route answers, the page and the route are one origin).
 */
export async function startService(files, lib, { upstream = null } = {}) {
  const fs = await import("node:fs");
  const pictures = new Map();
  /** Every tile request, in the order it came. */
  const log = [];
  const t0 = performance.now();
  const config = { delayMs: 0, jitterMs: 0 };
  /** `fail(n, status)`: the next n requests answer with `status`. */
  let faults = { left: 0, status: 500 };
  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (url.pathname === "/favicon.ico") return send(res, 204, "image/x-icon", "");
    if (url.pathname === "/") return send(res, 200, "text/html; charset=utf-8", HTML);
    if (url.pathname === "/page.js" || url.pathname === "/store-worker.js") return send(res, 200, "text/javascript", fs.readFileSync(path.join(files.dir, url.pathname)));
    const m = /^\/cnx-data\/tile\/([^/]+)\/([^/]+)\/([^/]+)$/.exec(url.pathname);
    if (upstream !== null && url.pathname.startsWith("/cnx-data/")) return proxy(req, res, upstream, m !== null ? log : null, t0, m?.[1]);
    if (m === null) return send(res, 404, "text/plain", "not found");
    return tile(req, res, url, m);
  });
  const send = (res, status, type, body) => {
    res.writeHead(status, { "Content-Type": type, "Content-Length": Buffer.byteLength(body), "Cache-Control": status === 200 ? "public, max-age=31536000, immutable" : "no-store" });
    res.end(body);
  };
  const tile = (req, res, url, m) => {
    const entry = { at: performance.now() - t0, fp: m[1], q: url.search.slice(1), status: 0, bytes: 0, aborted: false, ms: 0 };
    log.push(entry);
    let finished = false;
    res.on("close", () => {
      if (!finished) entry.aborted = true;
    });
    const done = (status, type, body) => {
      if (entry.aborted) return;
      finished = true;
      entry.status = status;
      entry.bytes = body.length;
      entry.ms = performance.now() - t0 - entry.at;
      send(res, status, type, body);
    };
    const bad = (status, why) => done(status, "text/plain; charset=utf-8", why);
    const served = pictures.get(m[1]);
    if (served === undefined || m[2] !== (served.section ?? "s001") || m[3] !== served.picture.id) return bad(404, "no such picture");
    const q = {};
    for (const k of ["l", "x", "y"]) {
      const v = url.searchParams.get(k);
      if (v === null || !/^\d{1,9}$/.test(v)) return bad(400, `${k} is not a non-negative integer`);
      q[k] = Number(v);
    }
    const cs = (url.searchParams.get("c") ?? "0").split(",");
    if (cs.length > 64 || !cs.every((c) => /^\d{1,9}$/.test(c)) || new Set(cs).size !== cs.length) return bad(400, "bad channel list");
    const z = Number(url.searchParams.get("z") ?? 0);
    const t = Number(url.searchParams.get("t") ?? 0);
    if (!Number.isInteger(z) || !Number.isInteger(t) || z < 0 || t < 0) return bad(400, "bad plane");
    const p = served.picture;
    const level = p.levels[q.l];
    const channels = cs.map(Number);
    entry.l = q.l;
    entry.x = q.x;
    entry.y = q.y;
    entry.c = channels;
    entry.z = z;
    entry.t = t;
    if (level === undefined || q.x >= Math.ceil(level.width / level.tile_w) || q.y >= Math.ceil(level.height / level.tile_h) || channels.some((c) => c >= (p.rgb ? 1 : p.channels.length)) || z >= p.size_z || t >= p.size_t) return bad(404, "out of range");
    const wait = config.delayMs + Math.random() * config.jitterMs;
    const answer = () => {
      if (entry.aborted) return;
      if (faults.left > 0) {
        faults.left--;
        return bad(faults.status, "injected fault");
      }
      done(200, "application/octet-stream", Buffer.from(lib.bodyOf(served, { level: q.l, x: q.x, y: q.y, z, t, channels })));
    };
    if (wait > 0) setTimeout(answer, wait);
    else answer();
  };
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    url: `http://127.0.0.1:${port}/`,
    origin: `http://127.0.0.1:${port}`,
    log,
    config,
    add: (fp, served) => pictures.set(fp, served),
    /** The next `n` tile requests answer with `status`. */
    fail: (n, status = 500) => (faults = { left: n, status }),
    /** Forget the log (the counts of a test start from here). */
    mark: () => log.length,
    since: (n) => log.slice(n),
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

function proxy(req, res, upstream, log, t0, fp) {
  const entry = log === null ? null : { at: performance.now() - t0, fp, q: (req.url ?? "").split("?")[1] ?? "", status: 0, bytes: 0, aborted: false, ms: 0 };
  if (entry !== null) log.push(entry);
  const out = http.request({ host: upstream.host, port: upstream.port, path: req.url, method: req.method, headers: { ...req.headers, host: `${upstream.host}:${upstream.port}` } }, (r) => {
    res.writeHead(r.statusCode ?? 502, r.headers);
    let n = 0;
    r.on("data", (d) => (n += d.length));
    r.pipe(res);
    r.on("end", () => {
      if (entry !== null) {
        entry.status = r.statusCode ?? 0;
        entry.bytes = n;
        entry.ms = performance.now() - t0 - entry.at;
      }
    });
  });
  out.on("error", () => {
    if (entry !== null) entry.status = 502;
    res.destroy();
  });
  res.on("close", () => {
    if (!res.writableFinished) {
      if (entry !== null) entry.aborted = true;
      out.destroy();
    }
  });
  req.pipe(out);
}

export async function startBrowser(backend = BACKEND) {
  const { chromium } = require("playwright-core");
  const args = ARGS[backend];
  if (args === undefined) throw new Error(`CNX_VIV_BACKEND is ${backend}: swiftshader, gpu or flat`);
  return chromium.launch({ channel: process.env.CNX_E2E_CHANNEL ?? "chrome", headless: true, args });
}

/** A page of `service` in a browser context of device pixel ratio `dpr`; errors the page raises are collected in `page.problems`. */
export async function openPage(browser, service, { dpr = 1, width = 1000, height = 700 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  page.problems = [];
  page.on("pageerror", (e) => page.problems.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") page.problems.push(`console: ${m.text()}`);
  });
  await page.goto(service.url);
  await page.waitForFunction(() => window.viv !== undefined);
  page.closeAll = () => context.close();
  return page;
}

/** RGBA bytes of a `{ width, height, b64 }` the page gave. */
export const bytesOf = (r) => ({ width: r.width, height: r.height, data: new Uint8Array(Buffer.from(r.b64, "base64")) });
