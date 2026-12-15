// Times what a person sees when using the Projection page, for the old Viewer (the frozen baseline) and the new one,
// with the same method: Chrome on the real GPU, a fresh profile and a fresh server per session, the picture taken from
// the screen (frames.mjs), the median over the sessions of one tier.
//
//   node measure.mjs --kind old|new --tier small|mid|large --runs 5 --out file.tsv
//        --data <large-examples>       the old CRB files (viewer/h5/*.crb) and the sources
//        --cnx <folder of .cnx>        new only: <name>.cnx made by tools/reexport_all.R
//        --checkout <folder>           old: the baseline checkout; new: the checkout to measure
//        --tmp <folder>                profiles and app folders (default: the system temp folder)
//
// One session: first_frame (nothing kept by the browser), colour_by, switch_dataset (to the second data set and
// to its projection), switch_back, page_return (away from the Projection page and back), reopen (a new tab with what
// the browser kept). Times run from the action to the picture: see frames.mjs.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmdirSync, rmSync, symlinkSync, writeFileSync, appendFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { measureFrames, recordFrames, waitQuiet } from "./frames.mjs";

const here = import.meta.dirname;
const opt = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  if (i < 0) {
    if (fallback === undefined) throw new Error(`--${name} is required`);
    return fallback;
  }
  return process.argv[i + 1];
};
const kind = opt("kind");
const tier = opt("tier");
const runs = Number(opt("runs", "5"));
const firstRun = Number(opt("first-run", "1"));
const out = path.resolve(opt("out"));
const dataDir = path.resolve(opt("data"));
const cnxDir = kind === "new" ? path.resolve(opt("cnx")) : null;
const checkout = path.resolve(opt("checkout"));
const tmpRoot = path.resolve(opt("tmp", os.tmpdir()));
const shots = opt("shots", "");
if (shots !== "") mkdirSync(shots, { recursive: true });
const only = opt("ops", "").split(",").filter(Boolean);
const require = createRequire(path.join(checkout, "srcts", "package.json"));
const playwrightFrom = opt("playwright", path.join(checkout, "srcts", "package.json"));
const { chromium } = createRequire(playwrightFrom)("playwright-core");

const TIERS = {
  // [folder, old CRB name, a second group column for the new Viewer (see `withSecondGroup`)]
  small: { main: ["visium-prostate", "cerebro_prostate_seurat", "tissue"], other: ["visium-breast", "cerebro_breast_spe"] },
  mid: { main: ["xenium-prime", "cerebro_xenium_prime_seurat", "segmentation_method"], other: ["visium-prostate", "cerebro_prostate_seurat"] },
  large: { main: ["1m", "cerebro_mouse_brain_1m", "sample"], other: ["visium-prostate", "cerebro_prostate_seurat"] },
};
const T = TIERS[tier];
if (T === undefined) throw new Error(`no such tier: ${tier}`);
const crb = ([dir, name]) => path.join(dataDir, dir, "viewer", "h5", `${name}.crb`);
const cnx = ([dir]) => path.join(cnxDir, `${dir}.cnx`);

/**
 * The new Viewer colours by the data set's group columns, and the exported sample sets have one each, so "colour
 * by" would have nothing to change to. The measured copy lists one more categorical column as a group: same files
 * (junctions), a manifest that differs in `groups.columns` only. The recolouring it measures is the real one.
 */
function withSecondGroup(dir, column, work) {
  const target = path.join(work, path.basename(dir));
  mkdirSync(target);
  for (const f of readdirSync(dir, { withFileTypes: true })) {
    if (f.name === "manifest.json") continue;
    if (f.isDirectory()) symlinkSync(path.join(dir, f.name), path.join(target, f.name), "junction");
    else cpSync(path.join(dir, f.name), path.join(target, f.name));
  }
  const m = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
  if (!m.meta.some((c) => c.name === column && c.kind === "categorical")) throw new Error(`${column} is not a categorical column`);
  if (!m.groups.columns.includes(column)) m.groups.columns.push(column);
  writeFileSync(path.join(target, "manifest.json"), JSON.stringify(m));
  return target;
}

/** Removes the junctions of `withSecondGroup` first, so that deleting the work folder never reaches the data they point to. */
function removeWorkDir(work) {
  for (const v of readdirSync(work, { withFileTypes: true })) {
    if (!v.isDirectory() || v.name === "profile") continue;
    const dir = path.join(work, v.name);
    for (const f of readdirSync(dir, { withFileTypes: true })) {
      if (f.isSymbolicLink()) rmdirSync(path.join(dir, f.name));
    }
  }
  rmSync(work, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = net.createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
    s.on("error", reject);
  });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Starts the server of one session; resolves with `{url, stop}`. */
async function startServer(workDir) {
  const port = await freePort();
  let args;
  if (kind === "old") {
    args = [path.join(here, "serve-old.R"), checkout, String(port), crb(T.main), crb(T.other)];
  } else {
    const mk = (id, name, p) => ({ id, name, path: p, fingerprint: `cnx1-${createHash("md5").update(readFileSync(path.join(p, "manifest.json"))).digest("hex")}` });
    const mainDir = T.main[2] === undefined ? cnx(T.main) : withSecondGroup(cnx(T.main), T.main[2], workDir);
    const config = {
      config: 1,
      package_version: "9.0.0",
      cnx_version: 1,
      name: "perf",
      datasets: [mk("main", "Main", mainDir), mk("other", "Other", cnx(T.other))],
      initial_dataset: "main",
      initial_page: "projection",
      welcome: null,
      host: "127.0.0.1",
      port: null,
      upload_ui: false,
      max_upload_mb: null,
      login: false,
    };
    writeFileSync(path.join(workDir, "config.json"), JSON.stringify(config));
    args = [path.join(here, "serve-new.R"), checkout, path.join(workDir, "config.json"), String(port)];
  }
  const proc = spawn("Rscript", args, { cwd: workDir, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  proc.stdout.on("data", (d) => (log += d));
  proc.stderr.on("data", (d) => (log += d));
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`the server did not start:\n${log}`)), 300_000);
    const look = setInterval(() => {
      if (/Listening on/.test(log)) {
        clearInterval(look);
        clearTimeout(t);
        resolve();
      }
    }, 100);
    proc.on("exit", () => reject(new Error(`the server stopped:\n${log}`)));
  });
  return {
    url: `http://127.0.0.1:${port}/`,
    pid: proc.pid,
    async stop() {
      const gone = new Promise((r) => proc.once("exit", r));
      proc.kill();
      await gone;
    },
  };
}

// ---- what a person does, per Viewer (in the page) ----

const NEW = {
  url: (base) => `${base}?page=projection&dataset=main`,
  region: () => {
    const c = document.querySelector(".cnx-canvas-frame canvas");
    if (c === null) return null;
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
  },
  // the drop-down with this label: choose the option by `which` ("next": the first one that is not chosen; or a text)
  choose: async ({ label, which }) => {
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const box = [...document.querySelectorAll(".cnx-select")].find((s) => s.querySelector(".cnx-label")?.textContent === label);
    if (!box) throw new Error(`no control ${label}`);
    box.querySelector("button").click();
    let items = [];
    for (let i = 0; i < 100 && items.length === 0; i++) {
      items = [...box.querySelectorAll("[role=option]")];
      if (items.length === 0) await sleep(5);
    }
    const item = which === "next" ? items.find((o) => o.getAttribute("aria-selected") !== "true") : items.find((o) => o.textContent.trim().startsWith(which));
    if (!item) throw new Error(`no option ${which} among ${items.length}: ${items.map((o) => o.getAttribute("aria-selected")).join()}`);
    item.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
  },
  page: ({ id }) => document.querySelector(`button[data-page="${id}"]`).click(),
};

const OLD = {
  url: (base) => base,
  region: () => {
    const pane = document.getElementById("shiny-tab-overview");
    const cs = [...(pane ?? document).querySelectorAll("canvas")].filter((c) => c.getClientRects().length > 0);
    cs.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
    const c = cs[0];
    if (c === undefined) return null;
    const r = c.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight };
  },
  select: ({ id, which }) => {
    const s = document.getElementById(id)?.selectize;
    if (!s) throw new Error(`no control ${id}`);
    const cur = s.getValue();
    const keys = Object.keys(s.options);
    const target = which === "next" ? keys.find((k) => k !== cur && k !== "") : keys.find((k) => (s.options[k].label ?? s.options[k].text ?? k).startsWith(which) || k === which);
    if (target === undefined) throw new Error(`no option ${which}`);
    s.setValue(target);
  },
  page: ({ id }) => {
    const a = document.querySelector(`ul.sidebar-menu a[data-value="${id}"]`);
    if (!a) throw new Error(`no page ${id}`);
    a.click();
  },
};

const OLD_AUTO_OVERVIEW = () => {
  // as the earlier harness did: open the Projection page as soon as the sidebar offers it, and again if the app
  // takes the visitor back to the Load data page while it starts
  let last = 0;
  const tick = () => {
    const pane = document.getElementById("shiny-tab-overview");
    const a = document.querySelector('ul.sidebar-menu a[data-value="overview"]');
    const shown = pane?.classList.contains("active") && [...pane.querySelectorAll("canvas")].some((c) => c.clientWidth > 100);
    if (!shown && a && a.offsetParent !== null && pane && performance.now() - last > 150) {
      last = performance.now();
      a.click();
    }
    if (!shown || performance.now() - last < 3000) setTimeout(tick, 5);
  };
  document.addEventListener("DOMContentLoaded", tick);
};

async function session(run) {
  const work = mkdtempSync(path.join(tmpRoot, `perf-${kind}-${tier}-`));
  const server = await startServer(work);
  const profile = path.join(work, "profile");
  mkdirSync(profile);
  const ctx = await chromium.launchPersistentContext(profile, {
    channel: "chrome",
    headless: true,
    viewport: { width: 1280, height: 800 },
    args: ["--use-angle=d3d11", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows"],
  });
  const helper = await ctx.newPage();
  await helper.goto("about:blank");
  const rows = [];
  const V = kind === "new" ? NEW : OLD;
  let gpu = "";
  try {
    let page = await ctx.newPage();
    if (kind === "old") await page.addInitScript(OLD_AUTO_OVERVIEW);
    await page.bringToFront();

    /** Runs `act(t0)` with the frames recorded, and takes the numbers of the area `V.region` finds at the end. */
    const step = async (op, act, { quiet = true } = {}) => {
      const rec = await recordFrames(page);
      await sleep(400);
      const asked = kind === "new" ? await page.evaluate(() => window.__cnxProbe?.requests().length ?? 0).catch(() => 0) : 0;
      const t0 = Date.now() / 1000;
      try {
        await act();
      } catch (e) {
        if (!/no option/.test(String(e))) throw e;
        await rec.stop();
        rows.push({ kind, tier, run, op, frames: 0, first_ms: null, visual_ms: null, changed: -1, requests: "NA" });
        console.log(`${op}: not measured (${String(e).split("\n")[0]})`);
        return null;
      }
      // the area of the projection has to exist before the picture can be called finished
      for (let i = 0; i < 2400 && (await page.evaluate(V.region).catch(() => null)) === null; i++) await sleep(50);
      await waitQuiet(rec, t0);
      const region = await page.evaluate(V.region);
      if (shots !== "") await page.screenshot({ path: path.join(shots, `${kind}-${tier}-${run}-${op}.png`) });
      await rec.stop();
      const r = region === null ? { frames: rec.frames.length, first_ms: null, visual_ms: null, changed: 0 } : await measureFrames(helper, rec.frames, t0, region);
      const requests = kind === "new" ? (await page.evaluate(() => window.__cnxProbe?.requests().length ?? 0).catch(() => 0)) - asked : "NA";
      if (quiet) rows.push({ kind, tier, run, op, ...r, requests });
      return r;
    };
    const settle = async () => {
      const rec = await recordFrames(page);
      await waitQuiet(rec, Date.now() / 1000, { minMs: 800 });
      await rec.stop();
    };

    await step("first_frame", async () => {
      await page.goto(V.url(server.url), { waitUntil: "commit" });
    });
    if (process.argv.includes("--debug")) {
      console.log(await page.evaluate(() => JSON.stringify({ active: document.querySelector(".tab-pane.active")?.id, sel: (() => { const z = document.getElementById("crb_file_selector")?.selectize; return z ? { v: z.getValue(), o: Object.entries(z.options).map(([k, o]) => [k, o.label ?? o.text]) } : null; })(), canvases: [...document.querySelectorAll("canvas")].map((c) => [c.id, c.clientWidth, c.clientHeight, c.closest(".tab-pane")?.id]) })));
    }
    gpu = await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const e = gl?.getExtension("WEBGL_debug_renderer_info");
      return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "no webgl2";
    });

    // the controls come a little after the picture
    const controls =
      kind === "new"
        ? () => [...document.querySelectorAll(".cnx-select .cnx-label")].some((l) => l.textContent === "Colour by")
        : () => document.getElementById("overview_projection_point_color")?.selectize !== undefined && document.getElementById("crb_file_selector")?.selectize !== undefined;
    await page.waitForFunction(controls, null, { timeout: 120_000, polling: 50 });
    if (kind === "new" && process.argv.includes("--projection-switch")) {
      // VP-03: isolate navigation from the colour and visibility controls.
      for (const [op, which] of [["switch_dataset", "Other"], ["switch_back", "Main"]]) {
        await step(op, () => page.evaluate(NEW.choose, { label: "Dataset", which }));
        const selected = await page.evaluate(() => [...document.querySelectorAll(".cnx-select")].find((s) => s.querySelector(".cnx-label")?.textContent === "Dataset")?.querySelector("button")?.textContent);
        if (!selected?.includes(which)) throw new Error("Dataset switch did not reach " + which);
      }
      return { rows, gpu };
    }
    if (kind === "new") {
      await step("colour_by", () => page.evaluate(NEW.choose, { label: "Colour by", which: "next" }));
      // hide one level of the legend (the first), show it again, and set the share of the cells shown to 50 % and back
      await step("hide_level", () => page.evaluate(() => document.querySelector(".cnx-legend button").click()));
      await step("show_level", () => page.evaluate(() => document.querySelector(".cnx-legend button").click()));
      // Opening the drawer can resize the canvas. Keep that redraw out of
      // both the sampling measurement and the next data set switch.
      const drawer = page.locator(".cnx-drawer[aria-label=Settings]");
      await page.locator(".cnx-settings-button").click();
      await drawer.waitFor();
      const slider = drawer.locator(".cnx-slider", { has: page.locator("label", { hasText: "Show % of cells" }) }).locator("input[type=range]");
      await slider.waitFor();
      await settle();
      const visible = () => page.evaluate(() => window.__cnxProbe.panels()[0].nVisible);
      const full = await visible();
      if (full < 1 || (await slider.inputValue()) !== "100") throw new Error("Expected an unsampled projection");
      for (const pct of [50, 100]) {
        await step(`share_${pct}`, () => slider.evaluate((input, value) => {
          input.value = String(value);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }, pct));
        const count = await visible();
        const tolerance = pct === 100 ? 0 : full / 100 + 1;
        if (Math.abs(count - (full * pct) / 100) > tolerance) throw new Error(`${pct}% of ${full} showed ${count} cells`);
        console.log(`share_${pct}: ${count} of ${full} cells`);
      }
      await drawer.getByRole("button", { name: "Close", exact: true }).click();
      await drawer.waitFor({ state: "detached" });
      await settle();
      await step("switch_dataset", () => page.evaluate(NEW.choose, { label: "Dataset", which: "Other" }));
      await step("switch_back", () => page.evaluate(NEW.choose, { label: "Dataset", which: "Main" }));
      await page.evaluate(NEW.page, { id: "data_info" });
      await settle();
      if (process.argv.includes("--profile")) {
        // diagnostic: where the time of the return goes (self time per function, top 25)
        const cdp = await ctx.newCDPSession(page);
        await cdp.send("Profiler.enable");
        await cdp.send("Profiler.setSamplingInterval", { interval: 100 });
        await cdp.send("Profiler.start");
        await page.evaluate(NEW.page, { id: "projection" });
        await sleep(1500);
        const { profile } = await cdp.send("Profiler.stop");
        const self = new Map();
        const dt = profile.timeDeltas;
        const byId = new Map(profile.nodes.map((n) => [n.id, n]));
        profile.samples.forEach((id, i) => {
          const n = byId.get(id);
          const key = `${n.callFrame.functionName || "(anon)"} ${n.callFrame.url.split("/").pop()}:${n.callFrame.lineNumber}`;
          self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
        });
        console.log([...self].filter(([k]) => !k.startsWith("(idle)")).sort((x, y) => y[1] - x[1]).slice(0, 25).map(([k, v]) => `${v.toFixed(1)} ms  ${k}`).join("\n"));
        await cdp.detach();
        return { rows, gpu };
      }
      await step("page_return", () => page.evaluate(NEW.page, { id: "projection" }));
    } else {
      await step("colour_by", () => page.evaluate(OLD.select, { id: "overview_projection_point_color", which: "next" }));
      await page.evaluate(OLD.page, { id: "loadData" });
      await settle();
      await step("switch_dataset", async () => {
        await page.evaluate(OLD.select, { id: "crb_file_selector", which: "Other" });
        await page.evaluate(OLD.page, { id: "overview" });
      });
      await page.evaluate(OLD.page, { id: "loadData" });
      await settle();
      await step("switch_back", async () => {
        await page.evaluate(OLD.select, { id: "crb_file_selector", which: "Main" });
        await page.evaluate(OLD.page, { id: "overview" });
      });
      await page.evaluate(OLD.page, { id: "loadData" });
      await settle();
      await step("page_return", () => page.evaluate(OLD.page, { id: "overview" }));
    }

    await page.close();
    page = await ctx.newPage();
    if (kind === "old") await page.addInitScript(OLD_AUTO_OVERVIEW);
    await page.bringToFront();
    await step("reopen", async () => {
      await page.goto(V.url(server.url), { waitUntil: "commit" });
    });
  } finally {
    await ctx.close().catch(() => {});
    await server.stop().catch(() => {});
    removeWorkDir(work);
  }
  return { rows, gpu };
}

const header = "kind\ttier\trun\top\tfirst_ms\tvisual_ms\tchanged\tframes\trequests\n";
if (!existsSync(out)) writeFileSync(out, header);
for (let run = firstRun; run < firstRun + runs; run++) {
  const { rows, gpu } = await session(run);
  for (const r of rows.filter((x) => only.length === 0 || only.includes(x.op))) {
    appendFileSync(out, [r.kind, r.tier, r.run, r.op, r.first_ms === null ? "NA" : r.first_ms.toFixed(0), r.visual_ms === null ? "NA" : r.visual_ms.toFixed(0), r.changed, r.frames, r.requests].join("\t") + "\n");
  }
  console.log(`run ${run}: ${rows.map((r) => `${r.op} ${r.visual_ms === null ? "NA" : r.visual_ms.toFixed(0)}`).join(", ")}  [${gpu}]`);
}
