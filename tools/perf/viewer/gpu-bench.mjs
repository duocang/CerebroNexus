// One WebGL2 context, many panels, a million points each (gate A, item 3). Loads the real coordinates of a data set
// into the render module (`srcts/src/render`) in Chrome on the real GPU and draws N panels of them while the cameras pan.
//
//   node gpu-bench.mjs --checkout <checkout> --cnx <name>.cnx --panels 1,4,12 --out gpu.tsv [--playwright <package.json>]
//
// Reported per layout: the time of a frame including the wait for the GPU (a one-pixel read-back; median and 95th percentile of
// 120 frames), the frames per second a page really gets in a 3 s requestAnimationFrame loop, the bytes the module
// uploaded, and the GPU memory `nvidia-smi` reports before and after (MB, whole machine).
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) {
    if (fallback === undefined) throw new Error(`--${name} is required`);
    return fallback;
  }
  return process.argv[i + 1];
};
const checkout = path.resolve(opt("checkout"));
const dataset = path.resolve(opt("cnx"));
const layouts = opt("panels", "1,4,12").split(",").map(Number);
const out = path.resolve(opt("out"));
const req = createRequire(path.join(checkout, "srcts", "package.json"));
const { build } = req("esbuild");
const { chromium } = createRequire(opt("playwright", path.join(checkout, "srcts", "package.json")))("playwright-core");

const bundle = (
  await build({
    entryPoints: [path.join(checkout, "srcts", "test", "browser", "page-lib.ts")],
    bundle: true,
    write: false,
    format: "iife",
    globalName: "L",
    platform: "browser",
    target: "es2022",
    alias: { "@cnx": path.join(checkout, "srcts", "src") },
  })
).outputFiles[0].text;

const manifest = JSON.parse(readFileSync(path.join(dataset, "manifest.json"), "utf8"));
const proj = manifest.projections.find((p) => p.dims === 2);
const xy = readFileSync(path.join(dataset, proj.res.path));
const group = manifest.meta.find((c) => c.name === manifest.groups.main_group);
const codes = readFileSync(path.join(dataset, group.res.path));
const n = manifest.n_cells;

const gpuMB = () => {
  try {
    return Number(execFileSync("nvidia-smi", ["--query-gpu=memory.used", "--format=csv,noheader,nounits"]).toString().trim().split("\n")[0]);
  } catch {
    return NaN;
  }
};

const browser = await chromium.launch({ channel: "chrome", headless: true, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--disable-background-timer-throttling", "--disable-renderer-backgrounding"] });
if (!existsSync(out)) writeFileSync(out, "dataset\tn\tpanels\tframe_ms_median\tframe_ms_p95\traf_fps\tbuffer_MB\tgpu_MB_before\tgpu_MB_after\tgpu\n");
for (const panels of layouts) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.route("**/xy.bin", (r) => r.fulfill({ body: xy, contentType: "application/octet-stream", headers: { "access-control-allow-origin": "*" } }));
  await page.route("**/codes.bin", (r) => r.fulfill({ body: codes, contentType: "application/octet-stream", headers: { "access-control-allow-origin": "*" } }));
  await page.setContent("<!doctype html><html><body style='margin:0'></body></html>");
  await page.addScriptTag({ content: bundle });
  const before = gpuMB();
  const res = await page.evaluate(
    async ({ panels, n, bounds, levels }) => {
      const base = "http://bench.local/";
      const xyBuf = new Float32Array(await (await fetch(`${base}xy.bin`)).arrayBuffer());
      const codeBuf = new Uint8Array(await (await fetch(`${base}codes.bin`)).arrayBuffer());
      const rank = new Uint32Array(n);
      for (let i = 0; i < n; i++) rank[i] = i;
      let s = 12345;
      for (let i = n - 1; i > 0; i--) {
        s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
        const j = s % (i + 1);
        const t = rank[i];
        rank[i] = rank[j];
        rank[j] = t;
      }
      const W = 1600;
      const H = 1000;
      const r = L.mount(W, H);
      r.addSpace("s", { xy: xyBuf, rank, bounds, yDown: false });
      const cols = Math.ceil(Math.sqrt(panels));
      const rows = Math.ceil(panels / cols);
      const hex = (h) => {
        const f = (o) => {
          const k = (o + h / 30) % 12;
          return Math.round(255 * (0.5 - 0.35 * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
        };
        return `#${[0, 8, 4].map((o) => f(o).toString(16).padStart(2, "0")).join("")}`;
      };
      const colors = Array.from({ length: levels }, (_, i) => hex((i * 360) / levels));
      const specs = [];
      for (let k = 0; k < panels; k++) {
        const spec = {
          space: "s",
          rect: { x: (k % cols) * (W / cols), y: Math.floor(k / cols) * (H / rows), width: W / cols, height: H / rows },
          camera: { kind: "2d", cx: (bounds[0][0] + bounds[0][1]) / 2, cy: (bounds[1][0] + bounds[1][1]) / 2, zoom: 1 },
          coloring: { kind: "cat", codes: codeBuf, colors, hidden: [] },
          size: 2,
          opacity: 0.8,
          share: 1,
        };
        specs.push(spec);
        r.setPanel(`p${k}`, spec);
      }
      r.invalidate();
      r.flush();
      const gl = document.querySelector("canvas").getContext("webgl2");
      const spanX = bounds[0][1] - bounds[0][0];
      const pan = (frame) => {
        for (let k = 0; k < panels; k++) {
          const c = specs[k].camera;
          specs[k].camera = { ...c, cx: c.cx + (spanX / 400) * Math.sin(frame / 10), zoom: 1 + 0.5 * Math.abs(Math.sin(frame / 40)) };
          r.setPanel(`p${k}`, specs[k]);
        }
        r.invalidate();
      };
      // `gl.finish` does not wait for the GPU in Chrome; reading one pixel back does
      const sync = () => r.snapshot({ x: 0, y: 0, width: 1, height: 1 });
      for (let f = 0; f < 10; f++) {
        pan(f);
        r.flush();
        sync();
      }
      const times = [];
      for (let f = 0; f < 120; f++) {
        pan(f + 10);
        const t0 = performance.now();
        const drawn = r.flush();
        sync();
        if (drawn !== panels) throw new Error(`${drawn} panels drawn, ${panels} asked`);
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      const fps = await new Promise((resolve) => {
        let frames = 0;
        const start = performance.now();
        const loop = () => {
          pan(frames);
          frames++;
          if (performance.now() - start < 3000) requestAnimationFrame(loop);
          else resolve((frames * 1000) / (performance.now() - start));
        };
        requestAnimationFrame(loop);
      });
      const gpuName = (() => {
        const e = gl.getExtension("WEBGL_debug_renderer_info");
        return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "";
      })();
      return { med: times[60], p95: times[113], fps, bufferMB: r.stats.bufferBytes / 1048576, gpuName };
    },
    { panels, n, bounds: proj.bounds, levels: group.levels.length },
  );
  const after = gpuMB();
  const row = [path.basename(dataset), n, panels, res.med.toFixed(2), res.p95.toFixed(2), res.fps.toFixed(1), res.bufferMB.toFixed(1), before, after, res.gpuName].join("\t");
  appendFileSync(out, `${row}\n`);
  console.log(row);
  await page.close();
}
await browser.close();
