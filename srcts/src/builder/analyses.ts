// The optional analyses of a data set (B-15, spec 6.6.5, 6.6.6, 6.11): what the
// recipe asks for, and how far each one is. The recipe is R's and so are the
// tasks; this reads both and says what the page shows for each analysis. A box
// that is ticked is an edit of the recipe, and R starts the analysis when the
// recipe has it, so nothing here starts or stops anything.
import type { BldIssue, BldJob } from "@cnx/bridge";
import type { Edit, RecipeDataset } from "./recipe";
import { datasetPath } from "./recipe";

export type AnalysisName = "percent_mt_ribo" | "most_expressed" | "markers" | "pathways";

/** What the page says of one analysis: `off` (not asked for), `waiting` (asked for, no task yet), then what the task says. `stopped` is a task that was stopped. */
export type AnalysisState = "off" | "waiting" | "queued" | "running" | "stopping" | "done" | "failed" | "stopped" | "imported";

export interface AnalysisRow {
  name: AnalysisName;
  label: string;
  /** What it makes, one line. */
  about: string;
  on: boolean;
  state: AnalysisState;
  /** 0 to 1 while it runs and says how far it is. */
  progress: number | null;
  /** What the task said when it failed. */
  error: string | null;
  /** Why it cannot start yet, or cannot be ticked: from the problems of the data set, or from the analysis it needs. */
  note: string | null;
  /** The box cannot be ticked now (it needs the marker genes first). */
  locked: boolean;
}

export const ANALYSES: ReadonlyArray<{ name: AnalysisName; label: string; about: string }> = [
  { name: "percent_mt_ribo", label: "Mitochondrial and ribosomal share", about: "The share of each cell's counts that come from mitochondrial and ribosomal genes (human or mouse)." },
  { name: "most_expressed", label: "Most expressed genes", about: "The genes that take the largest share of the expression in each group of the main grouping." },
  { name: "markers", label: "Marker genes", about: "The genes that tell each group from the others." },
  { name: "pathways", label: "Enriched pathways", about: "Enrichr's pathways for the marker genes of each group; needs a network connection." },
];

/** The analyses that cannot be had without the species. */
const NEEDS_SPECIES: ReadonlySet<AnalysisName> = new Set<AnalysisName>(["percent_mt_ribo", "pathways"]);

const STATE_OF_JOB = { queued: "queued", running: "running", cancelling: "stopping", done: "done", failed: "failed", cancelled: "stopped" } as const;

const stepOf = (name: AnalysisName): string => `analysis:${name}`;

function jobOf(jobs: readonly BldJob[], dataset: string, name: AnalysisName): BldJob | undefined {
  return jobs.filter((j) => j.dataset === dataset && j.step === stepOf(name)).at(-1);
}

/** The problem that says why an analysis waits: one of the analysis's own fields, or the species (not recognised, or not human or mouse). */
function noteOf(name: AnalysisName, dataset: string, issues: readonly BldIssue[]): string | null {
  const mine = issues.filter((i) => i.dataset === dataset && i.level === "blocking");
  const own = mine.find((i) => i.field === `analyses.${name}`);
  const species = NEEDS_SPECIES.has(name) ? mine.find((i) => i.field === "organism") : undefined;
  return (own ?? species)?.message ?? null;
}

export function analysesOf(dataset: RecipeDataset, jobs: readonly BldJob[], issues: readonly BldIssue[]): AnalysisRow[] {
  const id = dataset.id;
  const a = dataset.analyses ?? {};
  const mode = a.markers?.mode ?? "none";
  const rows = ANALYSES.map((spec): AnalysisRow => {
    const on = spec.name === "markers" ? mode !== "none" : a[spec.name] === true;
    const imported = spec.name === "markers" && mode === "import";
    const job = on && !imported ? jobOf(jobs, id, spec.name) : undefined;
    const state: AnalysisState = !on ? "off" : imported ? "imported" : job === undefined ? "waiting" : STATE_OF_JOB[job.state];
    const note = on ? noteOf(spec.name, id, issues) : null;
    return {
      ...spec,
      on,
      state,
      progress: state === "running" ? (job?.progress ?? null) : null,
      error: job?.error ?? null,
      note,
      locked: (spec.name === "pathways" && mode === "none" && !on) || imported,
    };
  });
  // the pathways need the marker genes: when those did not finish, say so instead of the engine's general words
  const markers = rows.find((r) => r.name === "markers");
  const pathways = rows.find((r) => r.name === "pathways");
  if (markers !== undefined && pathways !== undefined && pathways.state === "failed" && (markers.state === "failed" || markers.state === "stopped")) {
    pathways.error = "The marker genes did not finish, and the pathways are looked up from them.";
  }
  if (pathways !== undefined && pathways.locked && pathways.note === null) pathways.note = "Choose the marker genes first.";
  return rows;
}

/** Whether any analysis is asked for: the option that the build must wait for them is only of use then. */
export const anyAnalysis = (rows: readonly AnalysisRow[]): boolean => rows.some((r) => r.on);

/** Ticking an analysis is one edit; so is taking it away. The pathways go with the marker genes, in the same edit, so that the recipe is never one that asks for the pathways without them. */
export function tickAnalysis(dataset: RecipeDataset, name: AnalysisName, on: boolean): Edit {
  if (name === "markers") {
    if (on) return { path: datasetPath(dataset.id, "analyses", "markers"), value: { mode: "compute" } };
    const { markers: _markers, pathways: _pathways, ...rest } = dataset.analyses ?? {};
    return { path: datasetPath(dataset.id, "analyses"), value: Object.keys(rest).length === 0 ? null : rest };
  }
  return { path: datasetPath(dataset.id, "analyses", name), value: on ? true : null };
}

/** "Every analysis has to succeed": on keeps the key, off removes it so that the default (the build goes on) applies. */
export const mustSucceedEdit = (id: string, on: boolean): Edit => ({ path: datasetPath(id, "analyses", "must_succeed"), value: on ? true : null });
