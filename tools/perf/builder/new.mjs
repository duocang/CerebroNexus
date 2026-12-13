// The new Builder (the rebuild), driven the way a person would with every default: Add files (system dialog),
// Build (system dialog for the folder, asked once), Open App (a link; the app is a stand-in that
// answers "ok"). Same shape as old.mjs: `launch`, `build`; there is no
// Project to save or open in the new Builder yet, so there is no `open` (measure.mjs then skips it).
import { randomBytes } from "node:crypto";
import path from "node:path";
import { HERE, now, sleep } from "./lib.mjs";

export const kind = "new";
const ROOT = path.resolve(HERE, "..", "..", "..");

export function launch({ lib, port }) {
  const key = randomBytes(32).toString("hex");
  return {
    command: "Rscript",
    args: [path.join(ROOT, "tests", "e2e", "builder", "serve.R"), ROOT, String(port), key, path.join(HERE, "new-setup.R")],
    env: { CNX_E2E_LIB: lib, R_LIBS: lib },
    ready: /Listening on (\S+)/,
    url: () => `http://127.0.0.1:${port}/?access_key=${key}`,
  };
}

const probe = (page) =>
  page.evaluate(() => {
    const p = window.__bldProbe;
    return {
      ds: p.datasets.map((d) => d.status),
      values: p.datasets.map((d) => d.values),
      phase: p.buildState.phase,
      ended: p.buildState.phases.filter((x) => x === "done" || x === "failed").length,
      notice: document.querySelector(".bld-notice")?.textContent ?? "",
    };
  });

async function until(page, done, { timeout, every = 200, seen = () => {} }) {
  const t0 = now();
  for (;;) {
    const s = await probe(page);
    seen(s, now());
    if (done(s)) return { s, t: now() };
    if (now() - t0 > timeout) throw new Error(`timeout after ${timeout} ms; datasets ${s.ds}, phase ${s.phase}, ${s.notice.slice(0, 200)}`);
    await sleep(every);
  }
}

export async function build(ctx) {
  const { page, click, mark } = ctx;
  await page.waitForSelector("#bld-app[data-ready=true]", { timeout: 60_000 });
  mark("page_ready");
  await click("add files", () => page.locator("[data-action=add-files]").click());
  mark("click_add");
  const seenRow = new Set();
  const ready = await until(page, (s) => s.ds.length > 0 && s.ds.every((x) => x === "configurable" || x === "ready"), {
    timeout: ctx.timeouts.read,
    seen: (s, t) => {
      for (const x of s.ds) if (!seenRow.has(x)) { seenRow.add(x); mark(`row_${x}`, t); }
    },
  });
  mark("configurable", ready.t);
  // the build button is off until the values of the metadata of every data set are written (spec 6.11):
  // wait for that before pressing it, so `click_build` is the moment the user could press it, not the moment
  // Playwright's click gave up waiting; the time between the two marks is the wait the user has
  const written = await until(page, (s) => s.values.every((v) => v === "ready"), { timeout: ctx.timeouts.read });
  mark("values_ready", written.t);
  // CNX_STOP_AT=values_ready: only the time to "can configure" is wanted (GB-06 takes it three times on 1m),
  // so the Builder is stopped here and nothing is built
  if (process.env.CNX_STOP_AT === "values_ready") return;

  const before = written.s.ended;
  await click("Build", () => page.locator(".bld-build").click());
  mark("click_build");
  const seenPhase = new Set();
  const done = await until(page, (s) => s.ended > before, {
    timeout: ctx.timeouts.build,
    every: 250,
    seen: (s, t) => {
      if (!seenPhase.has(s.phase)) { seenPhase.add(s.phase); mark(`build_phase_${s.phase}`, t); }
    },
  });
  if (done.s.phase !== "done") throw new Error(`the build did not complete: ${done.s.notice.slice(0, 300)}`);
  mark("build_done", done.t);
  // Open App is a link to the app, which the stand-in launcher (new-setup.R) answers with "ok": the click is
  // made, the page it opens is looked at and closed
  await page.waitForSelector("[data-action=open-app]", { timeout: 120_000 });
  const [popup] = await Promise.all([
    page.context().waitForEvent("page"),
    click("Open App", () => page.locator("[data-action=open-app]").click()),
  ]);
  await popup.waitForLoadState("load");
  const body = (await popup.locator("body").textContent()).trim();
  mark("app_opened");
  await popup.close();
  if (body !== "ok") throw new Error(`the app answered ${JSON.stringify(body)}`);
}
