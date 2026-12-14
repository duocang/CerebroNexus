// The tasks R is running or has queued (spec 6.9, 6.12): how they are named and
// how far a data set is. The queue is R's. The page is given the list in
// `bld_jobs` and shows it; it keeps no list of its own and decides nothing
// from it.
import type { BldBuild, BldJob } from "@cnx/bridge";

export type { BldJob, JobState } from "@cnx/bridge";

const STEP_LABEL: Readonly<Record<string, string>> = {
  probe: "Reading the file header",
  ingest: "Reading the content",
  attach: "Reading the attached files",
  expression: "Writing the expression matrix",
  assemble: "Assembling the data set",
  package: "Packaging the app",
};

/** A task's name for the page: `groupstats:cell_type` is "Statistics of cell_type". */
export function stepLabel(step: string): string {
  const known = STEP_LABEL[step];
  if (known !== undefined) return known;
  const at = step.indexOf(":");
  const kind = at < 0 ? step : step.slice(0, at);
  const what = at < 0 ? "" : step.slice(at + 1);
  if (kind === "groupstats") return `Statistics of ${what}`;
  if (kind === "analysis") return `Analysis: ${what.replace(/_/g, " ")}`;
  return step;
}

/** The tasks of one data set. */
export function jobsOf(jobs: readonly BldJob[], dataset: string): BldJob[] {
  return jobs.filter((j) => j.dataset === dataset);
}

export interface Progress {
  running: number;
  queued: number;
  failed: number;
  /** How far the running task is, 0 to 1, when it has said. */
  fraction: number | null;
  /** What the running task is doing. */
  text: string | null;
}

/** How far the tasks of a data set are: the first running one tells. */
export function progressOf(jobs: readonly BldJob[], dataset: string): Progress {
  const mine = jobsOf(jobs, dataset);
  const running = mine.filter((j) => j.state === "running");
  const first = running[0];
  return {
    running: running.length,
    queued: mine.filter((j) => j.state === "queued").length,
    failed: mine.filter((j) => j.state === "failed").length,
    fraction: first?.progress ?? null,
    text: first === undefined ? null : (first.phase ?? stepLabel(first.step)),
  };
}

/** The line of the status bar about the build, or `null` when none is on. */
export function buildText(build: BldBuild): string | null {
  switch (build.phase) {
    case "locating":
      return "Choose the folder for the result";
    case "waiting":
      return "Building: waiting for the steps before it";
    case "running":
      return "Building";
    case "publishing":
      return "Building: writing the result";
    case "done":
      return "Built";
    default:
      return null;
  }
}

/** The line of the status bar about the work in the background, or `null` when there is none. */
export function backgroundText(jobs: readonly BldJob[]): string | null {
  const running = jobs.filter((j) => j.state === "running");
  const queued = jobs.filter((j) => j.state === "queued").length;
  const first = running[0];
  if (first === undefined) return queued > 0 ? `${queued} waiting` : null;
  const share = first.progress === null ? "" : ` ${Math.round(first.progress * 100)}%`;
  const more = running.length + queued - 1;
  return `${stepLabel(first.step)}${share}${more > 0 ? ` (+${more} more)` : ""}`;
}
