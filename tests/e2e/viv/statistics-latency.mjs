// Opt-in VIV-11. Two independent browser contexts on one local Shiny process.
// Time navigation through the first painted marker table, excluding setup.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { ROOT, startApp, startBrowser } from "../projection/harness.mjs";
import { openStats } from "../stats/helpers.mjs";

const app = await startApp({
  beforeStart(tmp, config) {
    execFileSync("Rscript", [path.join(ROOT, "tests/e2e/viv/lib/make-rtiff.R"), ROOT, tmp, "spatial"]);
    const dir = path.join(tmp, "rtiff.cnx");
    const md5 = createHash("md5").update(readFileSync(path.join(dir, "manifest.json"))).digest("hex");
    config.datasets.push({ id: "c", name: "Image", path: dir, fingerprint: "cnx1-" + md5 });
    writeFileSync(path.join(tmp, "config.json"), JSON.stringify(config));
  },
});
let browser;
try {
  if (process.env.CNX_PERF_ANGLE === "d3d11") {
    const { chromium } = createRequire(path.join(ROOT, "srcts/package.json"))("playwright-core");
    browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
  } else browser = await startBrowser();
  const image = await browser.newPage();
  console.log("Renderer", await image.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
  }));
  const urls = new Set();
  image.on("response", r => {
    if (r.ok() && r.url().includes("/tile/")) urls.add(r.url());
  });
  await image.goto(app.url + "?page=spatial&dataset=c", { waitUntil: "networkidle" });
  await image.waitForFunction(() => window.__cnxProbe?.panels()?.length > 0);
  for (let i = 0; i < 100 && !urls.size; i++) await image.waitForTimeout(100);
  if (!urls.size) throw new Error("No image tiles");
  const page = await openStats(browser, app, "marker_genes");
  async function visit() {
    await page.locator('#cnx-sidebar [data-page="data_info"]').click();
    await page.waitForFunction(() => !window.__cnxProbe.stats()?.table);
    return page.evaluate(async () => {
      const start = performance.now();
      document.querySelector('#cnx-sidebar [data-page="marker_genes"]').click();
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      for (;;) {
        await frame();
        const s = window.__cnxProbe.stats();
        if (s?.ready && s.table?.total > 0) break;
        if (s?.error || performance.now() - start > 10000) throw new Error("Marker table unavailable");
      }
      await frame();
      return performance.now() - start;
    });
  }
  await visit();
  const results = { idle: [], busy: [] };
  for (const mode of ["idle", "busy", "busy", "idle"]) {
    if (mode === "busy") {
      await image.evaluate(list => {
        window.streaming = true;
        window.tiles = 0;
        window.work = Promise.all(Array.from({ length: 6 }, async (_, i) => {
          while (window.streaming) {
            const response = await fetch(list[i++ % list.length], { cache: "no-store" });
            if (!response.ok) throw new Error("Tile request failed");
            await response.arrayBuffer();
            window.tiles++;
          }
        }));
      }, [...urls]);
      await image.waitForFunction(() => window.tiles >= 12);
    }
    for (let i = 0; i < 30; i++) results[mode].push(await visit());
    if (mode === "busy") console.log("Tiles", await image.evaluate(async () => {
      window.streaming = false;
      await window.work;
      return window.tiles;
    }));
  }
  const median = xs => {
    const sorted = [...xs].sort((a,b) => a-b);
    return (sorted[29] + sorted[30]) / 2;
  };
  if (page.problems.length) throw new Error("Browser reported errors");
  console.log(JSON.stringify(results));
  const idle = median(results.idle), busy = median(results.busy);
  console.log({ idle, busy, ratio: busy / idle });
  if (busy > idle * 1.10) throw new Error("Statistics latency exceeded the 10% budget");
} finally {
  await browser?.close();
  await app.stop();
}
