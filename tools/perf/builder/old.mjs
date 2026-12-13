// The old Builder (inst/builder, the frozen baseline), driven through its page the way a person would, with
// every default: add one file (system dialog), Finish Checking, Continue to Review, Continue to Build, Build
// (system dialog for the folder). Then Save (system dialog for the project folder) and, in a second session,
// Open (system dialog for the project file).
//
// The page is read through what it shows: `.ds[data-load-state]` (reading, inspecting, validating, preparing,
// ready), `[data-workflow-stage]` (upload, configure, review, build) and the text of `#build-stage-status`.
// The Open App button is counted but not pressed: it opens a browser of the user's.
import path from "node:path";
import { sleep, now } from "./lib.mjs";

export const kind = "old";

/** How to start this Builder: the command and what it prints when it listens. */
export function launch({ lib, port }) {
  return {
    command: "Rscript",
    args: ["-e", `.libPaths(c('${lib.replace(/\\/g, "/")}', .libPaths())); CerebroNexus::launchCerebroBuilder(port=${port}L, launch_browser=FALSE)`],
    env: {},
    ready: /Open the Builder at (\S+)/,
    url: (m) => m[1],
  };
}

const state = (page) =>
  page.evaluate(() => {
    const status = document.querySelector("#build-stage-status");
    return {
      ds: [...document.querySelectorAll(".ds")].map((e) => e.dataset.loadState),
      stages: [...document.querySelectorAll("[data-workflow-stage]")].filter((e) => e.offsetParent).map((e) => e.dataset.workflowStage),
      has: (id) => !!document.getElementById(id),
      serverPath: !!document.getElementById("builder_project_server_folder"),
      continueToReview: !!document.getElementById("continue_to_review"),
      finish: !!document.getElementById("complete_dataset_check"),
      confirmReview: !!document.getElementById("confirm_review"),
      build: !!document.getElementById("build"),
      status: status ? status.innerText.replace(/\s+/g, " ") : "",
      body: document.body.innerText.replace(/\s+/g, " "),
    };
  });

/** Polls the page every `every` ms until `done(state)`; calls `seen(state, t)` on every poll. */
async function until(page, done, { timeout, every = 200, seen = () => {} }) {
  const t0 = now();
  for (;;) {
    const s = await state(page);
    seen(s, now());
    if (done(s)) return { s, t: now() };
    if (now() - t0 > timeout) throw new Error(`timeout after ${timeout} ms; stage ${s.stages}, datasets ${s.ds}, status ${s.status.slice(0, 200)}`);
    await sleep(every);
  }
}

/**
 * Session 1: from the empty Builder to a built app and a saved Project.
 * `ctx`: page, click(name, fn), mark(name, t?), timeouts.
 */
export async function build(ctx) {
  const { page, click, mark } = ctx;
  await page.waitForSelector(".builder-dataset-dropzone", { timeout: 60_000 });
  mark("page_ready");
  await click("add files", () => page.locator(".builder-dataset-dropzone").first().click());
  mark("click_add");
  // the row appears, then goes through its states; the page moves to Configure by itself when it is ready
  const seenState = new Set();
  const rowStates = (s, t) => {
    for (const x of s.ds) if (!seenState.has(x)) { seenState.add(x); mark(`row_${x}`, t); }
  };
  const ready = await until(page, (s) => s.stages.includes("configure") && s.ds.length > 0 && s.ds.every((x) => x === "ready") && s.finish, {
    timeout: ctx.timeouts.read,
    seen: rowStates,
  });
  mark("configurable", ready.t);

  await click("Finish Checking", () => page.locator("#complete_dataset_check").click());
  mark("click_finish_checking");
  let r = await until(page, (s) => s.continueToReview, { timeout: 5_000 }).catch(() => null);
  // A data set can have something that needs an answer before it can be checked. The eae file holds a Marker genes
  // result that "cannot be used yet" (the page says "Needs attention: Marker Genes"): the way on without recomputing
  // is "Exclude from CRB" on that result (or Acknowledge, where a result offers that). A person scrolls to it,
  // presses it, and presses Finish Checking again: each is a click, counted.
  for (let round = 0; !r && round < 6; round++) {
    let answer = page.locator(".builder-acknowledgement-action, .builder-content-disposition-action");
    if (!(await answer.count())) break;
    if (!(await answer.first().isVisible())) {
      // the result sits in the collapsed card "Analysis results"
      await click("open Analysis results", () => page.getByText("Analysis results", { exact: true }).first().click());
      await sleep(500);
    }
    const label = (await answer.first().innerText()).trim();
    await click(label, () => answer.first().click({ timeout: 10_000 }));
    mark(`answered_${round + 1}`);
    await sleep(500);
    await click("Finish Checking (again)", () => page.locator("#complete_dataset_check").click());
    mark(`click_finish_checking_${round + 2}`);
    r = await until(page, (s) => s.continueToReview, { timeout: 5_000 }).catch(() => null);
  }
  if (!r) r = await until(page, (s) => s.continueToReview, { timeout: 120_000 });
  mark("review_offered", r.t);
  await click("Continue to Review", () => page.locator("#continue_to_review").click());
  mark("click_continue_to_review");
  const c = await until(page, (s) => s.confirmReview, { timeout: 300_000 });
  mark("build_offered_in_review", c.t);
  await click("Continue to Build", () => page.locator("#confirm_review").click());
  mark("click_continue_to_build");
  const b = await until(page, (s) => s.stages.includes("build") && s.build, { timeout: 120_000 });
  mark("build_stage", b.t);

  await click("Build", () => page.locator("#build").click());
  mark("click_build");
  const steps = new Set();
  const stepOf = (s, t) => {
    const m = s.status.match(/Step (\d)\/7/);
    if (m && !steps.has(m[1])) { steps.add(m[1]); mark(`build_step_${m[1]}`, t); }
  };
  const done = await until(page, (s) => /Build complete/.test(s.status) || /Build failed|Build stopped/.test(s.status), {
    timeout: ctx.timeouts.build,
    every: 250,
    seen: stepOf,
  });
  if (!/Build complete/.test(done.s.status)) throw new Error(`the build did not complete: ${done.s.status.slice(0, 300)}`);
  mark("build_done", done.t);
  // Open App would be the next click; not pressed (it opens a browser)
  ctx.wouldClick("Open App");

  // a person reads the result before pressing Save; clicking in the same instant as the build ends is refused
  await page.waitForFunction(() => !document.documentElement.classList.contains("shiny-busy"), null, { timeout: 60_000 });
  await sleep(2000);
  await click("Save", () => page.locator("#save_builder_project").click());
  mark("click_save");
  const saved = await until(page, (s) => /Saved · Safe to close/.test(s.body) || s.serverPath, { timeout: 600_000 });
  if (!/Saved · Safe to close/.test(saved.s.body)) throw new Error("Save was not accepted: the page asks for the project folder by hand");
  mark("save_done", saved.t);
}

/** Session 2: a new Builder opens the saved Project. `project` is for the stand-in dialog (set by the caller). */
export async function open(ctx) {
  const { page, click, mark } = ctx;
  await page.waitForSelector("#open_builder_project", { timeout: 60_000 });
  mark("page_ready");
  await click("Open (project)", () => page.locator("#open_builder_project").click());
  mark("click_open");
  const modal = await until(page, (s) => /Choose Datasets to Open/.test(s.body), { timeout: 120_000 });
  mark("open_choice_shown", modal.t);
  await click("Open Project", () => page.locator("#confirm_builder_project_open").click());
  mark("click_open_project");
  // a reopened Project is already checked, so there is no Finish Checking: editable = the Configure page with every row ready
  const seenState = new Set();
  const ready = await until(page, (s) => s.stages.includes("configure") && s.ds.length > 0 && s.ds.every((x) => x === "ready"), {
    timeout: ctx.timeouts.read,
    seen: (s, t) => {
      for (const x of s.ds) if (!seenState.has(x)) { seenState.add(x); mark(`row_${x}`, t); }
    },
  });
  mark("editable", ready.t);
}
