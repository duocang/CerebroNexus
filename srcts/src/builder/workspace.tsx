// The workspace of the Builder (spec 6.11): the data set bar, the page of the
// data set that is open, the output bar and the status bar. Everything on it is
// drawn from what R last said (`model.state`); a control sends a change or an
// action and the page shows what R answers.
import type { VNode } from "preact";
import type { BldIssue } from "@cnx/bridge";
import { DatasetBar } from "./datasetbar";
import { DatasetPage } from "./datasetpage";
import { firstBlocking, fieldSelector, issuesOf } from "./issues";
import { backgroundText } from "./jobs";
import type { BuilderModel } from "./model";
import { OutputBar } from "./outputbar";
import { acknowledge, datasetOf, editDatasetName, editOutput } from "./recipe";
import { StatusBar } from "./statusbar";

export interface WorkspaceProps {
  model: BuilderModel;
  title: string;
}

/** Bring the user to the place of a problem: open its data set, then put the focus on its field, or on the list of problems when the field has no control. */
function goTo(model: BuilderModel, issue: BldIssue, doc: Document): void {
  if (issue.dataset !== null) model.choose(issue.dataset);
  // the page of that data set is drawn before the focus moves
  setTimeout(() => {
    const target = doc.querySelector<HTMLElement>(fieldSelector(issue));
    const list = doc.getElementById(issue.dataset === null ? "bld-issues-output" : "bld-issues-page");
    (target ?? list ?? doc.getElementById("bld-page"))?.focus();
  }, 0);
}

export function Workspace({ model, title }: WorkspaceProps): VNode {
  const state = model.state.value;
  if (state === null) return <p class="bld-connection">Waiting for R</p>;
  const connected = model.connected.value;
  const current = model.current.value;
  const ids = state.datasets.map((d) => d.id);
  const doc = typeof document === "undefined" ? null : document;
  const ack = (issue: BldIssue): void => {
    const set = issue.dataset === null ? undefined : datasetOf(state.recipe, issue.dataset);
    if (issue.dataset === null || set === undefined) return;
    model.edit(acknowledge(set, issue));
  };
  return (
    <div class="bld-shell">
      <h1 class="bld-title">{title}</h1>
      <DatasetBar datasets={state.datasets} jobs={model.jobs.value} current={current} onChoose={(id) => model.choose(id)} />
      <DatasetPage
        dataset={state.datasets.find((d) => d.id === current)}
        recipe={current === null ? undefined : datasetOf(state.recipe, current)}
        issues={current === null ? [] : issuesOf(state.issues, current)}
        jobs={model.jobs.value}
        refusals={model.refusals.value}
        connected={connected}
        onRename={(id, name) => model.edit(editDatasetName(id, name))}
        onAcknowledge={ack}
      />
      <OutputBar
        recipe={state.recipe}
        issues={issuesOf(state.issues, null)}
        refusals={model.refusals.value}
        connected={connected}
        onSet={(key, value) => model.edit(editOutput(key, value))}
      />
      <StatusBar
        build={state.build}
        background={backgroundText(model.jobs.value)}
        notice={model.notice.value}
        connected={connected}
        onGoToProblem={() => {
          const first = firstBlocking(state.issues, ids);
          if (first !== null && doc !== null) goTo(model, first, doc);
        }}
        onBuild={() => model.action("build")}
      />
    </div>
  );
}
