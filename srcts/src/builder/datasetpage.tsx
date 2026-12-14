// The page of the data set that is open (spec 6.11). B-04 lays out what every
// data set has: its name, where it comes from, its state, its problems and the
// tasks that run for it. The groups of settings are added to this page by the
// tasks that own them.
import type { VNode } from "preact";
import type { BldDataset, BldIssue, BldJob } from "@cnx/bridge";
import { AnalysesPanel } from "./analysespanel";
import { AppearancePanel } from "./appearancepanel";
import { ExpressionPanel } from "./expressionpanel";
import { TextField } from "./fields";
import { IssueList } from "./issuelist";
import { jobsOf, stepLabel } from "./jobs";
import { ProjectionPanel } from "./projectionpanel";
import type { Edit, RecipeDataset } from "./recipe";
import { sourceText } from "./recipe";
import { STATUS_LABEL, STATUS_MARK, STATUS_TONE } from "./statuses";

export interface DatasetPageProps {
  dataset: BldDataset | undefined;
  recipe: RecipeDataset | undefined;
  issues: readonly BldIssue[];
  jobs: readonly BldJob[];
  refusals: number;
  connected: boolean;
  /** The page of its metadata (`<MetaSection>`), where the values are written. */
  meta?: VNode | null;
  /** The preview of the data set (`<Preview>`), where there is one. */
  preview?: VNode | null;
  /** The groups of settings of the data set (what the source brought and what is attached to it). */
  panels?: VNode | null;
  /** What can be done about the source file (`<SourceActions>`), where anything can. */
  sourceActions?: VNode | null;
  onRename(id: string, name: string): void;
  /** Any change of the recipe: the panels of the page send theirs through this one. */
  onEdit(edit: Edit): void;
  onCancel(id: string): void;
  onRetry(id: string): void;
  onAcknowledge(issue: BldIssue): void;
  /** Ask for a step that failed or was stopped again, alone. */
  onRetryStep(id: string, step: string): void;
}

export function DatasetPage({ dataset, recipe, issues, jobs, refusals, connected, meta, preview, sourceActions, panels, onRename, onEdit, onCancel, onRetry, onAcknowledge, onRetryStep }: DatasetPageProps): VNode {
  if (dataset === undefined || recipe === undefined) {
    return (
      <main class="bld-page" id="bld-page" tabIndex={-1}>
        <p class="bld-empty">Nothing is open.</p>
      </main>
    );
  }
  const source = sourceText(recipe.source);
  // the analyses show their tasks in their own place
  const mine = jobsOf(jobs, dataset.id).filter((j) => j.state !== "done" && !j.step.startsWith("analysis:"));
  // what R is doing for this data set: the buttons follow the tasks and the state R reports, not a state of the page
  // the values of the metadata are still being written: the page offers what does not need them (the name, the lists of columns and projections) and says so for the rest
  const waitingValues = dataset.values === "pending" && dataset.columns !== null && (dataset.status === "configurable" || dataset.status === "ready");
  const working = dataset.status === "queued" || dataset.status === "probing" || waitingValues;
  const stopping = mine.some((j) => j.state === "cancelling");
  return (
    <main class="bld-page" id="bld-page" tabIndex={-1} aria-label={dataset.name}>
      <header class="bld-page-head">
        <TextField field="name" label="Name" value={dataset.name} refusals={refusals} disabled={!connected} onCommit={(name) => onRename(dataset.id, name)} />
        <p class={`bld-status bld-tone-${STATUS_TONE[dataset.status]}`} data-status={dataset.status}>
          <span class="bld-mark" aria-hidden="true">
            {STATUS_MARK[dataset.status]}
          </span>{" "}
          {STATUS_LABEL[dataset.status]}
          {dataset.detail !== null && <small> {dataset.detail}</small>}
        </p>
        {working && (
          <button type="button" data-action="cancel" disabled={!connected || stopping} onClick={() => onCancel(dataset.id)}>
            {stopping ? "Cancelling" : "Cancel"}
          </button>
        )}
        {dataset.status === "failed" && (
          <button type="button" data-action="retry" disabled={!connected} onClick={() => onRetry(dataset.id)}>
            Try again
          </button>
        )}
      </header>
      <p class="bld-source" data-field="source" tabIndex={-1}>
        <span>{source.kind}</span> <strong>{source.name}</strong>
        {source.path !== null && <small class="bld-path"> {source.path}</small>}
      </p>
      {sourceActions}
      {dataset.columns !== null && <Head dataset={dataset} columns={meta === undefined || meta === null} />}
      {waitingValues && (
        <p class="bld-values-pending" role="status" data-field="values.pending">
          The values of the metadata are being written. The colours, the preview and the defaults come when they are.
        </p>
      )}
      <IssueList id="bld-issues-page" title="To look at" issues={issues} onAcknowledge={onAcknowledge} />
      <ExpressionPanel dataset={dataset} recipe={recipe} connected={connected} onEdit={onEdit} />
      <ProjectionPanel dataset={dataset} recipe={recipe} connected={connected} onEdit={onEdit} />
      {meta}
      {preview}
      {dataset.values === "ready" && <AnalysesPanel recipe={recipe} issues={issues} jobs={jobsOf(jobs, dataset.id)} connected={connected} onEdit={onEdit} onRetry={(step) => onRetryStep(dataset.id, step)} />}
      {dataset.columns !== null && <AppearancePanel recipe={recipe} columns={dataset.columns} refusals={refusals} connected={connected} onEdit={onEdit} />}
      {panels}
      {dataset.preview_error !== null && (
        <p class="bld-error" role="alert" data-field="preview.error">
          The preview could not be made: {dataset.preview_error}
        </p>
      )}
      {mine.length > 0 && (
        <section class="bld-tasks" aria-label="Tasks">
          <h3>Tasks</h3>
          <ul>
            {mine.map((j) => (
              <li key={j.id} data-state={j.state}>
                <span>{stepLabel(j.step)}</span> <small>{j.state === "running" && j.progress !== null ? `${Math.round(j.progress * 100)}%` : j.state}</small>
                {j.error !== null && <small class="bld-error"> {j.error}</small>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/** What the file's head says, which is known before the values are: the columns with their types (the projections are on their own panel). Once the page of the metadata is there it lists the columns, so they are not listed twice. */
function Head({ dataset, columns: withColumns }: { dataset: BldDataset; columns: boolean }): VNode | null {
  if (!withColumns) return null;
  const columns = dataset.columns ?? [];
  return (
    <section class="bld-head" aria-label="Columns" data-field="head">
      <h3>
        Columns <small data-field="head.columns">{columns.length}</small>
      </h3>
      <ul data-list="columns">
        {columns.map((c) => (
          <li key={c.name} data-column={c.name}>
            <span>{c.name}</span> <small>{c.type}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
