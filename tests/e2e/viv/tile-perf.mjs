// VIV-13j: the timing runs of the tile renderer, in the same page as the pixel tests and the same fake tile service
// (and, with CNX_VIV_R=1, the R route). Not a test: it measures and writes a JSON file and a table; nothing in it can fail
// except a run that does not finish. The numbers belong to the backend it ran in and are only comparable with runs of
// the same backend on the same machine with nothing else busy. Run, in the srcts folder, with
//
//   CNX_VIV_BACKEND=gpu CNX_E2E_TMP=C:/Users/wangx/Projects/catch/rebuild/e2e npm run e2e:viv13:perf
//
//   CNX_VIV_BACKEND   swiftshader (default) | gpu (Direct3D 11, the machine's GPU) | flat (Canvas 2D: no frame rate is read)
//   CNX_VIV_SECONDS   length of the pan and zoom tour (20); CNX_VIV_QUICK=1 shortens everything to check that it runs
//   CNX_VIV_REPEAT    repeats of the first-tile and first-view timings (7)
//   CNX_VIV_R=1       also time the R route's first tile (starts an R Viewer)
//   CNX_VIV_OUT       the JSON file (default: <CNX_E2E_TMP>/viv13-<backend>-<time>.json)
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { BACKEND, build, ROOT, startBrowser, startService, tmpDir } from "./lib/harness.mjs";
import { start } from "./lib/ctx.mjs";

const QUICK = process.env.CNX_VIV_QUICK === "1";
const SECONDS = Number(process.env.CNX_VIV_SECONDS ?? (QUICK ? 3 : 20));
const REPEAT = Number(process.env.CNX_VIV_REPEAT ?? (QUICK ? 2 : 7));
const WITH_R = process.env.CNX_VIV_R === "1";
const DPRS = (process.env.CNX_VIV_DPRS ?? "1").split(",").map(Number);

const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length === 0 ? 0 : s[Math.floor(s.length / 2)];
};
const pct = (a, p) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length === 0 ? 0 : s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
const fixed = (v, n = 1) => (typeof v === "number" ? v.toFixed(n) : String(v));

const files = await build();
const lib = files.lib;
const service = await startService(files, lib);
const browser = await startBrowser();
const results = { backend: BACKEND, quick: QUICK, when: new Date().toISOString(), host: { cpus: os.cpus().length, cpu: os.cpus()[0]?.model, platform: os.platform() }, seconds: SECONDS, repeat: REPEAT };
const open = (served, o = {}) => start({ browser, service, lib, served, ...o });
const PANEL = { x: 0, y: 0, width: 1280, height: 720 };
const canvas = { width: 1280, height: 720 };
const size = { width: 1300, height: 740 };
const log = (...a) => console.log(...a);

try {
  // ---- 1. the tour: pan and zoom over a large picture ------------------------------------------------------------
  const big = lib.servedBig(16384, 12288, 4, 7);
  results.tour = [];
  // the Canvas 2D fallback has no frame-rate budget (spec 10.5): it is compared by pixels, not timed on a tour
  for (const dpr of BACKEND === "flat" ? [] : DPRS) {
    for (const [name, latency] of [["no latency", 0], ["20 ms latency", 20]]) {
      for (const batch of [true, false]) {
        service.config.delayMs = latency;
        service.config.jitterMs = latency / 2;
        const c = await open(big, { dpr, canvas, size, panels: [{ id: "p", rect: PANEL, view: { scale: 0.07, center: [8192, 6144] } }], batch });
        await c.settle();
        const free = await c.page.evaluate(([s]) => window.viv.tour(s, false, "p"), [SECONDS]);
        const sync = await c.page.evaluate(([s]) => window.viv.tour(s, true, "p"), [Math.max(2, SECONDS / 2)]);
        const k = await c.counters();
        const row = { dpr, latency: name, batch, free, sync, putMsMedianPerTile: k.putTiles ? k.putMsTotal / k.putTiles : 0, tiles: k.putTiles, gatePeak: k.gate.peak, storeBytes: k.store.bytes, evictions: k.tileStats.evictions, errors: (await c.page.evaluate(() => window.viv.errors())).length };
        results.tour.push(row);
        log(`tour dpr ${dpr}, ${name}, ${batch ? "batched" : "per channel"}: ${fixed(free.fps)} fps free-running (frame ${fixed(free.dt.median)} / ${fixed(free.dt.p95)} / ${fixed(free.dt.max)} ms median / p95 / max), ${fixed(sync.fps)} fps with a read-back per frame (cpu ${fixed(sync.cpu.median, 2)} ms median), ${free.incomplete}/${free.frames} frames incomplete, ${free.requests} requests, ${free.uploads} uploads, peak ${fixed(free.peakBytes / 1048576)} MB, complete ${fixed(free.completeAfterMs, 0)} ms after the end, putTile ${fixed(row.putMsMedianPerTile, 2)} ms per tile`);
        await c.close();
      }
    }
  }
  service.config.delayMs = 0;
  service.config.jitterMs = 0;

  // ---- 2. the first tile and the whole first view: batch against one request per channel (gap 10) -----------------
  const medium = lib.servedBig(8192, 6144, 4, 6);
  results.firstView = [];
  for (const [name, latency] of [["no latency", 0], ["20 ms latency", 20], ["60 ms latency", 60]]) {
    for (const batch of [true, false]) {
      service.config.delayMs = latency;
      service.config.jitterMs = latency / 4;
      const first = [];
      const complete = [];
      let requests = 0;
      for (let i = 0; i < REPEAT; i++) {
        const c = await open(medium, { canvas, size, panels: [{ id: "p", rect: PANEL, view: { scale: 1, center: [4096, 3072] } }], batch, deferred: true });
        const r = await c.page.evaluate(() => window.viv.firstView("p", { scale: 1, center: [4096.3 , 3072.2] }));
        first.push(r.firstMs);
        complete.push(r.completeMs);
        requests = r.requests;
        await c.close();
      }
      results.firstView.push({ latency: name, batch, requests, firstMs: median(first), completeMs: median(complete), firstAll: first, completeAll: complete });
      log(`first view at 1:1 (${name}, ${batch ? "batched" : "per channel"}): first tile ${fixed(median(first), 0)} ms, view complete ${fixed(median(complete), 0)} ms (median of ${REPEAT}), ${requests} requests`);
    }
  }
  service.config.delayMs = 0;
  service.config.jitterMs = 0;

  // ---- 3. one edit to the channels' settings, to the pixel read back (the budget says one frame) ----------------------
  {
    const c = await open(medium, { canvas, size, panels: [{ id: "p", rect: PANEL, view: { scale: 1, center: [4096.3, 3072.2] } }] });
    await c.settle();
    const colormaps = ["viridis", "magma", "inferno", "plasma", "hot", "jet", "bone", "copper", "greys"];
    const edits = [];
    const n = QUICK ? 20 : 120;
    for (let i = 0; i < n; i++) {
      const k = i % 4;
      if (i % 4 === 0) edits.push({ channels: [{ index: i % 4, color: ["#ff8800", "#00ffcc", "#aa00ff", "#ffffff"][i % 4] }] });
      else if (i % 4 === 1) edits.push({ channels: [{ index: k, min: 1000 * (i % 10), max: 40000 + 1000 * (i % 7) }] });
      else if (i % 4 === 2) edits.push({ channels: [{ index: k, colormap: colormaps[i % 9] }] });
      else edits.push({ channels: [{ index: k, visible: (i >> 2) % 2 === 0 }] });
    }
    const r = await c.page.evaluate((e) => window.viv.editBench(e, "p"), edits);
    results.edit = { n, medianMs: median(r.ms), p95Ms: pct(r.ms, 0.95), maxMs: Math.max(...r.ms), requests: r.requests, uploads: r.uploads };
    log(`channel-settings edits (1280 x 720, 4 channels): ${fixed(results.edit.medianMs, 2)} ms median, ${fixed(results.edit.p95Ms, 2)} ms p95, ${fixed(results.edit.maxMs, 2)} ms max over ${n} edits; ${r.requests} requests, ${r.uploads} tile uploads`);
    await c.close();
  }

  // ---- 4. what a draw costs by area and channels (gap 13: software rendering) ---------------------------------------
  results.draw = [];
  const eight = lib.servedBig(8192, 6144, 8, 6, "eight");
  // (the Canvas 2D renderer composes when the camera has been still: what a draw costs there is the edit and first-view lines)
  for (const [w, h] of BACKEND === "flat" ? [] : QUICK ? [[256, 192], [1280, 720]] : [[256, 192], [640, 480], [1280, 720], [1920, 1080]]) {
    for (const dpr of DPRS) {
      const c = await open(eight, { dpr, canvas: { width: w, height: h }, size: { width: w + 20, height: h + 20 }, panels: [{ id: "p", rect: { x: 0, y: 0, width: w, height: h }, view: { scale: 1, center: [4096.3, 3072.2] } }] });
      await c.settle();
      for (const n of [1, 2, 4, 8]) {
        await c.edit({ all: false });
        await c.edit({ channels: Array.from({ length: n }, (_, i) => ({ index: i, visible: true })) });
        await c.settle();
        const ms = await c.page.evaluate(([f]) => window.viv.drawBench(f, "p"), [QUICK ? 10 : 30]);
        const row = { width: w, height: h, dpr, channels: n, medianMs: median(ms.slice(2)), p95Ms: pct(ms.slice(2), 0.95) };
        results.draw.push(row);
        log(`draw ${w} x ${h} dpr ${dpr}, ${n} channels: ${fixed(row.medianMs, 2)} ms median, ${fixed(row.p95Ms, 2)} ms p95 (draw and a 1-pixel read)`);
      }
      await c.close();
    }
  }

  // ---- 5. the R route: the first tile of a real Viewer ----------------------------------------------------------------
  if (WITH_R) {
    const { startAppOn } = await import("../projection/harness.mjs");
    const dir = tmpDir("cnx-viv-perf-r");
    const made = spawnSync("Rscript", [path.join(import.meta.dirname, "lib", "make-rtiff.R"), ROOT, dir], { encoding: "utf8", timeout: 180_000 });
    if (made.status !== 0) throw new Error(`make-rtiff.R failed:\n${made.stdout}\n${made.stderr}`);
    const app = await startAppOn(path.join(dir, "rtiff.cnx"));
    const u = new URL(app.url);
    const proxy = await startService(files, lib, { upstream: { host: u.hostname, port: Number(u.port) } });
    const picture = app.a.manifest.spatial.sections[0].images[0];
    const served = { fixture: lib.servedRTiff(picture.width, picture.height, picture.channels.length, picture.levels.length, 256).fixture, picture, compression: 1 };
    results.r = [];
    for (const batch of [true, false]) {
      const first = [];
      const complete = [];
      let requests = 0;
      for (let i = 0; i < REPEAT + 1; i++) {
        const c = await start({ browser, service: proxy, lib, served, fp: app.a.fingerprint, section: app.a.manifest.spatial.sections[0].id, canvas: { width: 512, height: 384 }, size: { width: 540, height: 400 }, panels: [{ id: "p", rect: { x: 0, y: 0, width: 512, height: 384 }, view: { scale: 1, center: [768.3, 512.2] } }], batch, deferred: true });
        const r = await c.page.evaluate(() => window.viv.firstView("p", { scale: 1, center: [768.3, 512.2] }));
        // the first run warms the R process (its first tile of a file reads the directory chain)
        if (i > 0) {
          first.push(r.firstMs);
          complete.push(r.completeMs);
        }
        requests = r.requests;
        await c.close();
      }
      results.r.push({ batch, requests, firstMs: median(first), completeMs: median(complete), firstAll: first, completeAll: complete });
      log(`R route, first view at 1:1 (${batch ? "batched" : "per channel"}): first tile ${fixed(median(first), 0)} ms, view complete ${fixed(median(complete), 0)} ms (median of ${REPEAT}, after one warm-up), ${requests} requests`);
    }
    await proxy.close();
    await app.stop();
  }

  const out = process.env.CNX_VIV_OUT ?? path.join(process.env.CNX_E2E_TMP ?? os.tmpdir(), `viv13-${BACKEND}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(results, null, 1));
  log(`written ${out}`);
} finally {
  await browser.close();
  await service.close();
  files.clean();
}
