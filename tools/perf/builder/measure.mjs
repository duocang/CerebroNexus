// Drive a Builder through "one data set, every default" and measure it (S-20, E-26).
//
//   node tools/perf/builder/measure.mjs --entry old|new --lib <library> --data <large-examples>
//        --out <folder> --dataset visium-prostate [--label X] [--run 1] [--standin <folder with powershell.exe>]
//        [--python python] [--no-open] [--keep] [--read-min 30] [--build-min 110] [--delay-ms 500]
//
// `--entry` is the adapter module (`old.mjs`, `new.mjs`): how the Builder is started and where its buttons
// are. Everything else is the same for both: the Builder's R process runs inside the monitor
// `tools/perf/build/iomon.py` (bytes read and written by it and all its children, the memory of all of
// them), the system dialogs are answered by a stand-in `powershell.exe` (build-standin.sh) in front of PATH
// that logs when it was asked and when it answered, and the page is driven with Playwright and the
// installed Chrome (headless).
//
// Two Builder sessions per run: 1. build (add the file, finish checking, review, build, save the Project);
// 2. a new Builder opens that Project (time to editable). Both are measured on their own.
// Run with the working folder `srcts` (so that `playwright-core` is found) or set NODE_PATH.
import { createRequire } from "node:module";
import { appendFileSync, existsSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { Clicks, freePort, freshDir, readDialogs, readSeries, slice, sleep, startMonitored, writeJson, HERE, now } from "./lib.mjs";

const argv = process.argv.slice(2);
const opt = (name, d) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? d : argv[i + 1];
};
const flag = (name) => argv.includes(`--${name}`);
const need = (name) => {
  const v = opt(name);
  if (v === undefined) throw new Error(`missing --${name}`);
  return v;
};

const entry = need("entry");
const lib = path.resolve(need("lib"));
const data = path.resolve(need("data"));
const outRoot = path.resolve(need("out"));
const dataset = need("dataset");
const label = opt("label", entry);
const run = Number(opt("run", "1"));
const standin = path.resolve(opt("standin", "C:/Users/wangx/Projects/catch/rebuild/perf/standin"));
const python = opt("python", "python");
const delayMs = opt("delay-ms", "500");
const timeouts = { read: Number(opt("read-min", "30")) * 60_000, build: Number(opt("build-min", "110")) * 60_000 };

const FILES = {
  "visium-prostate": "visium-prostate/builder/prostate_seurat.rds",
  "xenium-prime": "xenium-prime/builder/xenium_prime_seurat.rds",
  "1m": "1m/builder/mouse_brain_1m.h5ad",
  eae: "eae/builder/EAE_rev_ingest_only_new_v4_with_images_tmap.h5ad",
};
if (!FILES[dataset]) throw new Error(`unknown data set ${dataset}`);
const source = path.join(data, FILES[dataset]);
if (!existsSync(source)) throw new Error(`no ${source}`);

const requirePw = createRequire(path.resolve(HERE, "..", "..", "..", "srcts", "package.json"));
const { chromium } = requirePw("playwright-core");
const adapter = await import(`./${entry}.mjs`);

const dirOf = (p) => {
  let bytes = 0;
  let files = 0;
  if (!existsSync(p)) return { bytes, files };
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f);
      else {
        bytes += statSync(f).size;
        files += 1;
      }
    }
  };
  walk(p);
  return { bytes, files };
};

const dir = freshDir(path.join(outRoot, label, `${dataset}-${String(run).padStart(2, "0")}`));
const product = freshDir(path.join(dir, "product"));
// the system dialog returns a folder that exists (a person makes it in the dialog), so it is made empty here
const project = freshDir(path.join(dir, "project"));
const forward = (p) => p.replace(/\\/g, "/");

/** One Builder session: start it, run `script(ctx)`, stop it. Returns what was measured. */
async function session(name, script, picks) {
  const root = freshDir(path.join(dir, name));
  const port = await freePort();
  const spec = adapter.launch({ lib, port });
  const dialogsLog = path.join(root, "dialogs.log");
  const series = path.join(root, "series.tsv");
  const summary = path.join(root, "summary.json");
  const tmp = freshDir(path.join(root, "tmp"));
  const m = startMonitored({
    command: spec.command,
    args: spec.args,
    cwd: root,
    env: {
      ...spec.env,
      PATH: `${standin};${process.env.PATH}`,
      CNX_PICK_LOG: dialogsLog,
      CNX_PICK_DELAY_MS: delayMs,
      CNX_PICK_ROOTS: [data, outRoot].map(forward).join("|"),
      ...picks,
      TMPDIR: tmp,
      TEMP: tmp,
      TMP: tmp,
    },
    series,
    summary,
    ready: spec.ready,
    python,
  });
  const marks = {};
  const clicks = new Clicks();
  const wouldClick = [];
  let error = null;
  let startedAt = 0;
  let browser;
  try {
    const url = spec.url(await m.match);
    startedAt = now();
    browser = await chromium.launch({ channel: "chrome", headless: true });
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const pageErrors = [];
    page.on("pageerror", (e) => pageErrors.push(e.message));
    await page.goto(url, { waitUntil: "load" });
    const ctx = {
      page,
      timeouts,
      click: (what, fn) => clicks.click(what, fn),
      mark: (k, t = now()) => {
        marks[k] = t;
      },
      wouldClick: (what) => wouldClick.push(what),
    };
    try {
      await script(ctx);
    } catch (e) {
      error = String(e && e.stack ? e.stack : e);
      await page.screenshot({ path: path.join(root, "error.png") }).catch(() => {});
      await page.content().then((h) => writeFileSync(path.join(root, "error.html"), h)).catch(() => {});
    }
    if (pageErrors.length) marks.page_errors = pageErrors.length;
  } catch (e) {
    error = String(e && e.stack ? e.stack : e);
  }
  if (browser) await browser.close().catch(() => {});
  const endedAt = now();
  const stopped = await m.stop();
  const rows = existsSync(series) ? readSeries(series) : [];
  // the monitor is ended by killing it (the Builder never ends by itself), so it writes no summary: the series has it all
  const last = rows[rows.length - 1];
  const stats = rows.length
    ? {
        read_bytes: last.read_bytes,
        write_bytes: last.write_bytes,
        peak_rss_sum: Math.max(...rows.map((r) => r.rss_sum)),
        peak_private_sum: Math.max(...rows.map((r) => r.private_sum)),
        peak_processes: Math.max(...rows.map((r) => r.n_proc)),
      }
    : null;
  return { name, root, marks, stats, clicks: clicks.log, wouldClick, error, startedAt, endedAt, summary: stats, rows, dialogs: readDialogs(dialogsLog), log: m.log() };
}

const answered = (s, kind) => s.dialogs.filter((d) => d.what === "answer" && d.kind === kind).map((d) => d.t);
const sec = (a, b) => (a != null && b != null ? (b - a) / 1000 : null);
const mb = (x) => (x == null ? null : x / 1e6);

// ---- session 1: build and save
const s1 = await session("build", (ctx) => adapter.build(ctx), {
  CNX_PICK_DATASET: forward(source),
  CNX_PICK_OUTPUT: forward(product),
  CNX_PICK_PROJECT_DIR: forward(project),
});
const m1 = s1.marks;
const chosen = answered(s1, "dataset_files")[0] ?? m1.click_add;
const sourceBytes = statSync(source).size;
const productStats = dirOf(product);
const projectStats = dirOf(project);

const phase = (from, to) => (s1.rows.length && from != null && to != null ? slice(s1.rows, from, to) : null);
const load = phase(chosen, m1.configurable);
const review = phase(m1.click_finish_checking, m1.click_build);
const built = phase(m1.click_build, m1.build_done);
const saved = phase(m1.click_save, m1.save_done);
const baseline = phase(s1.startedAt, m1.click_add);
const whole = phase(chosen, m1.save_done ?? m1.build_done ?? s1.endedAt);

const stepTimes = {};
for (let i = 1; i <= 7; i++) {
  const a = m1[`build_step_${i}`];
  const b = m1[`build_step_${i + 1}`] ?? m1.build_done;
  if (a != null) stepTimes[i] = sec(a, b);
}

const dialogsAsked = s1.dialogs.filter((d) => d.what === "ask").length;

// ---- session 2: open the saved Project in a new Builder
let s2 = null;
if (!flag("no-open") && adapter.open && !s1.error && existsSync(path.join(project, "builder-project.json"))) {
  s2 = await session("open", (ctx) => adapter.open(ctx), {
    CNX_PICK_PROJECT_FILE: forward(path.join(project, "builder-project.json")),
    CNX_PICK_DATASET: forward(source),
    CNX_PICK_OUTPUT: forward(product),
  });
}
const m2 = s2?.marks ?? {};
const openPhase = s2 && m2.click_open != null && m2.editable != null ? slice(s2.rows, m2.click_open, m2.editable) : null;
const openAsked = s2 ? s2.dialogs.filter((d) => d.what === "ask").length : null;
const openAnswered = s2 ? answered(s2, "project_manifest")[0] : null;

const result = {
  entry,
  label,
  dataset,
  run,
  started: new Date(s1.startedAt).toISOString(),
  source_bytes: sourceBytes,
  product_bytes: productStats.bytes,
  product_files: productStats.files,
  project_bytes: projectStats.bytes,
  project_files: projectStats.files,
  error: s1.error,
  open_error: s2?.error ?? null,
  clicks: s1.clicks.length,
  click_list: s1.clicks.map((c) => c.what),
  would_click_not_pressed: s1.wouldClick,
  dialogs: dialogsAsked,
  dialog_delay_ms: Number(delayMs),
  s_file_to_configurable: sec(chosen, m1.configurable),
  s_row_states: Object.fromEntries(Object.entries(m1).filter(([k]) => k.startsWith("row_")).map(([k, v]) => [k, sec(chosen, v)])),
  s_finish_checking_to_review: sec(m1.click_finish_checking, m1.review_offered),
  s_review_to_build_offered: sec(m1.click_continue_to_review, m1.build_offered_in_review),
  s_build_total: sec(m1.click_build, m1.build_done),
  s_build_steps: stepTimes,
  s_total_file_to_built: sec(chosen, m1.build_done),
  s_save: sec(m1.click_save, m1.save_done),
  load_read_bytes: load?.read,
  load_write_bytes: load?.write,
  load_peak_rss: load?.peak_rss,
  build_read_bytes: built?.read,
  build_write_bytes: built?.write,
  build_peak_rss: built?.peak_rss,
  save_read_bytes: saved?.read,
  save_write_bytes: saved?.write,
  baseline_read_bytes: baseline?.read,
  whole_read_bytes: whole?.read,
  whole_write_bytes: whole?.write,
  read_x_source: whole ? whole.read / sourceBytes : null,
  write_x_product: whole && productStats.bytes ? whole.write / productStats.bytes : null,
  build_read_x_source: built ? built.read / sourceBytes : null,
  build_write_x_product: built && productStats.bytes ? built.write / productStats.bytes : null,
  session1: s1.summary,
  open: s2
    ? {
        clicks: s2.clicks.length,
        dialogs: openAsked,
        s_open_to_editable: sec(m2.click_open, m2.editable),
        s_dialog_to_editable: sec(openAnswered, m2.editable),
        s_choice_shown: sec(m2.click_open, m2.open_choice_shown),
        read_bytes: openPhase?.read,
        write_bytes: openPhase?.write,
        peak_rss: openPhase?.peak_rss,
        summary: s2.summary,
      }
    : null,
  marks1: m1,
  marks2: m2,
};
writeJson(path.join(dir, "result.json"), result);

const head = [
  "label", "entry", "dataset", "run", "started", "error", "clicks", "dialogs", "file_to_configurable_s", "build_s", "total_file_to_built_s",
  "save_s", "open_to_editable_s", "read_x_source", "write_x_product", "build_read_x_source", "build_write_x_product", "source_bytes",
  "product_bytes", "product_files", "project_bytes", "peak_rss_sum", "peak_private_sum", "open_peak_rss",
];
const row = [
  label, entry, dataset, run, result.started, s1.error ? "yes" : "no", result.clicks, result.dialogs, result.s_file_to_configurable, result.s_build_total,
  result.s_total_file_to_built, result.s_save, result.open?.s_open_to_editable ?? "", result.read_x_source, result.write_x_product,
  result.build_read_x_source, result.build_write_x_product, sourceBytes, productStats.bytes, productStats.files, projectStats.bytes,
  s1.summary?.peak_rss_sum, s1.summary?.peak_private_sum, s2?.summary?.peak_rss_sum ?? "",
].map((v) => (typeof v === "number" ? Number(v.toFixed(3)) : v ?? ""));
const table = path.join(outRoot, label, "results.tsv");
if (!existsSync(table)) appendFileSync(table, head.join("\t") + "\n");
appendFileSync(table, row.join("\t") + "\n");

if (!flag("keep")) {
  rmSync(product, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  rmSync(project, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  for (const s of [s1, s2]) if (s) rmSync(path.join(s.root, "tmp"), { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
}
console.log(JSON.stringify({ ...result, session1: undefined, open: result.open && { ...result.open, summary: undefined } }, null, 1));
if (s1.error) {
  console.error("ERROR (build):", s1.error);
  process.exitCode = 1;
}
if (s2?.error) console.error("ERROR (open):", s2.error);
