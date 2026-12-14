// The optional analyses on the page of a data set (B-15, spec 6.11): a box for
// each, and under it how far it is. Ticking is an edit of the recipe and R
// starts the analysis at once; what is shown is the recipe and the tasks R
// sent, nothing the page decides. A failed analysis says why and can be asked
// for again; the build goes on without it unless the box at the end is ticked.
import type { VNode } from "preact";
import type { BldIssue, BldJob } from "@cnx/bridge";
import type { AnalysisRow } from "./analyses";
import { analysesOf, anyAnalysis, mustSucceedEdit, tickAnalysis } from "./analyses";
import { CheckField } from "./fields";
import type { Edit, RecipeDataset } from "./recipe";

export interface AnalysesPanelProps {
  recipe: RecipeDataset;
  issues: readonly BldIssue[];
  jobs: readonly BldJob[];
  connected: boolean;
  onEdit(edit: Edit): void;
  onRetry(step: string): void;
}

const STATE_TEXT: Readonly<Record<AnalysisRow["state"], string>> = {
  off: "",
  waiting: "Waiting for the expression matrix",
  queued: "Waiting",
  running: "Running",
  stopping: "Stopping",
  done: "Done",
  failed: "Failed",
  stopped: "Stopped",
  imported: "Imported from files",
};

/** A short mark in front of the state, so that it does not depend on colour. */
const STATE_MARK: Readonly<Record<AnalysisRow["state"], string>> = {
  off: "",
  waiting: "○",
  queued: "○",
  running: "◔",
  stopping: "◔",
  done: "●",
  failed: "×",
  stopped: "!",
  imported: "●",
};

function Row({ row, connected, onTick, onRetry }: { row: AnalysisRow; connected: boolean; onTick(on: boolean): void; onRetry(): void }): VNode {
  const asked = row.state === "failed" || row.state === "stopped";
  return (
    <li data-analysis={row.name} data-state={row.state}>
      <CheckField field={`analyses.${row.name}`} label={row.label} checked={row.on} disabled={!connected || row.locked} onCommit={onTick} />
      <small class="bld-analysis-about">{row.about}</small>
      {row.on && (
        <p class="bld-analysis-state" data-field={`analyses.${row.name}.state`} role="status">
          <span class="bld-mark" aria-hidden="true">
            {STATE_MARK[row.state]}
          </span>{" "}
          {STATE_TEXT[row.state]}
          {row.progress !== null && ` ${Math.round(row.progress * 100)}%`}
          {row.note !== null && <small> {row.note}</small>}
        </p>
      )}
      {!row.on && row.note !== null && <small class="bld-hint">{row.note}</small>}
      {asked && (
        <p class="bld-analysis-failure">
          {row.error !== null && row.state === "failed" && (
            <span class="bld-error" data-field={`analyses.${row.name}.error`}>
              {row.error}
            </span>
          )}{" "}
          <button type="button" data-action="retry-analysis" disabled={!connected} onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
    </li>
  );
}

export function AnalysesPanel({ recipe, issues, jobs, connected, onEdit, onRetry }: AnalysesPanelProps): VNode {
  const rows = analysesOf(recipe, jobs, issues);
  return (
    <section class="bld-analyses" aria-label="Analyses" data-section="analyses">
      <h3>Analyses</h3>
      <p class="bld-hint">They start as soon as they are ticked and go on in the background while you configure.</p>
      <ul>
        {rows.map((row) => (
          <Row key={row.name} row={row} connected={connected} onTick={(on) => onEdit(tickAnalysis(recipe, row.name, on))} onRetry={() => onRetry(`analysis:${row.name}`)} />
        ))}
      </ul>
      {anyAnalysis(rows) && (
        <CheckField field="analyses.must_succeed" label="Do not build if an analysis fails" checked={recipe.analyses?.must_succeed === true} disabled={!connected} onCommit={(on) => onEdit(mustSucceedEdit(recipe.id, on))} />
      )}
    </section>
  );
}
