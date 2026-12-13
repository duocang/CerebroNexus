// The problems R found in the recipe (spec 6.5.3, 6.11): which belong where,
// in what order they are shown, and where "go to the problem" goes. R works
// them out again after every change; the page only shows them. How many block
// the build is `bld_state.build.blocking`, not something counted here.
import type { BldIssue } from "@cnx/bridge";

/** The problems of one data set, or of the output (`dataset` `null`). */
export function issuesOf(issues: readonly BldIssue[], dataset: string | null): BldIssue[] {
  return issues.filter((i) => i.dataset === dataset);
}

/** Blocking before warnings; then the problems of the output, then those of the data sets in the order of the bar; then by code. */
export function orderIssues(issues: readonly BldIssue[], datasetIds: readonly string[]): BldIssue[] {
  const place = (i: BldIssue) => (i.dataset === null ? -1 : datasetIds.indexOf(i.dataset));
  return [...issues].sort((a, b) => {
    const level = Number(b.level === "blocking") - Number(a.level === "blocking");
    if (level !== 0) return level;
    const where = place(a) - place(b);
    return where !== 0 ? where : a.code.localeCompare(b.code) || a.field.localeCompare(b.field);
  });
}

/** The problem "N need attention" points to: the first that blocks the build. */
export function firstBlocking(issues: readonly BldIssue[], datasetIds: readonly string[]): BldIssue | null {
  return orderIssues(issues, datasetIds).find((i) => i.level === "blocking") ?? null;
}

/** The note "N notes" points to: the first warning the user has not acknowledged. */
export function firstNote(issues: readonly BldIssue[], datasetIds: readonly string[]): BldIssue | null {
  return orderIssues(issues, datasetIds).find((i) => i.level === "warning" && !i.acknowledged) ?? null;
}

/** `meta.main_group` as words: "Meta, main group". */
export function fieldLabel(field: string): string {
  if (field === "") return "";
  const words = field.replace(/\[\d+\]/g, "").split(".").map((part) => part.replace(/_/g, " "));
  const text = words.join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** The element that holds the field of a problem on the page: `data-field` carries the field path. */
export function fieldSelector(issue: BldIssue): string {
  const key = issue.field.replace(/["\\]/g, "");
  return `[data-field="${key}"]`;
}
