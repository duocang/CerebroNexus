// The workspace of the Builder (spec 6.11): the data set bar, the page of the
// data set that is open, the output bar and the status bar. Everything on it is
// drawn from what R last said (`model.state`); a control sends a change or an
// action and the page shows what R answers.
import { useState } from "preact/hooks";
import type { VNode } from "preact";
import type { BldDataset, BldIssue, BldProject } from "@cnx/bridge";
import type { DatasetEntry } from "@cnx/protocol";
import type { Store } from "@cnx/store";
import { AddMenu } from "./addmenu";
import { AttachPanels } from "./attachpanels";
import { ContentPanels } from "./contentpanels";
import { DatasetBar } from "./datasetbar";
import { DatasetPage } from "./datasetpage";
import { firstBlocking, firstNote, fieldSelector, issuesOf } from "./issues";
import { MetaSection } from "./metapanel";
import { choiceOf, previewColors } from "./metaview";
import { backgroundText, buildText } from "./jobs";
import type { BuilderModel } from "./model";
import { OutputBar } from "./outputbar";
import { Preview } from "./preview";
import type { PreviewChoice } from "./preview";
import { Pictures } from "./spatial/pictures";
import { SpatialPreview } from "./spatialpreview";
import { ProjectBar } from "./projectbar";
import { SourceActions } from "./sourceactions";
import type { Edit, RecipeDataset } from "./recipe";
import { acknowledge, datasetOf, editDatasetName, editOutput } from "./recipe";
import { FaultNote, StatusBar } from "./statusbar";

export interface WorkspaceProps {
  model: BuilderModel;
  title: string;
  /** What the preview reads through; without it there is no preview. */
  store?: Store;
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

/** The two views of a data set that has sections: the projection, and the sections themselves. */
function PreviewPane({ model, store, entry, choice, sections, spatial }: { spatial: RecipeDataset["spatial"]; model: BuilderModel; store: Store; entry: DatasetEntry; choice: PreviewChoice; sections: number }): VNode {
  const [view, setView] = useState<"projection" | "spatial">("projection");
  const draft = model.spatialDraft.value;
  const settings = draft?.id === entry.key && draft.fingerprint === entry.fingerprint ? draft.value : spatial;
  return (
    <div class="bld-preview-pane">
      {sections > 0 && (
        <div class="bld-preview-views" role="group" aria-label="View of the preview">
          {(["projection", "spatial"] as const).map((v) => (
            <button key={v} type="button" data-action={`preview-view-${v}`} aria-pressed={view === v} onClick={() => setView(v)}>
              {v === "projection" ? "Projection" : "Sections"}
            </button>
          ))}
        </div>
      )}
      {view === "spatial" && sections > 0 ? (
        <SpatialPreview key={JSON.stringify([entry.fingerprint, spatial?.images?.map(p=>[p.channels, p.region]), spatial?.sample_column, spatial?.roi_column, spatial?.sections, model.state.value?.datasets.find(d=>d.id===entry.key)?.pictures.filter(p=>p.microscopy).map(p=>[p.section,p.label,p.microscopy?.picture,p.microscopy?.affine])])} model={model} saved={spatial} spatial={settings} store={store} entry={entry} choice={choice} onSession={(s) => (model.previewingSpatial.value = s)} />
      ) : (
        <Preview store={store} entry={entry} choice={choice} onSession={(s) => (model.previewing.value = s)} />
      )}
    </div>
  );
}

/** The panels of the content and of the attached files of the open data set. */
function panelsOf(store: Store | undefined, doc: Document | null, model: BuilderModel, dataset: BldDataset | undefined, recipe: RecipeDataset | undefined): VNode | null {
  if (dataset === undefined || recipe === undefined) return null;
  const props = { dataset, recipe, jobs: model.jobs.value, connected: model.connected.value, refusals: model.refusals.value, onEdit: (edit: Edit) => model.edit(edit), onAction: (name: string, params: Record<string, unknown>) => model.action(name, params) };
  return (
    <div key={dataset.id}>
      <ContentPanels {...props} />
      <AttachPanels {...props} />
      {store && doc && (dataset.preview?.sections || dataset.pictures.length) ? <Pictures model={model} dataset={dataset} recipe={recipe} store={store} base={doc.baseURI} /> : null}
    </div>
  );
}

/** The preview of the open data set: where R says it can be read, drawn with the recipe's choices. */
function previewOf(model: BuilderModel, store: Store | undefined, dataset: BldDataset | undefined, recipe: RecipeDataset | undefined, doc: Document | null): VNode | null {
  if (store === undefined || dataset === undefined || recipe === undefined || dataset.preview === null || doc === null) return null;
  // the choices of the recipe on top of what R says is there, so the preview shows what the data set will have
  const load = model.metas.value[dataset.id];
  const view = load?.status === "ready" && load.fingerprint === dataset.meta?.fingerprint ? load.view : null;
  const mine = view === null ? null : choiceOf(recipe, view);
  const column = mine === null ? (recipe.meta?.main_group ?? null) : mine.main;
  const colors = column === null ? null : view === null || mine === null ? (recipe.meta?.colors?.[column] ?? null) : previewColors(view, mine, column);
  const entry = { key: dataset.id, label: dataset.name, fingerprint: dataset.preview.fingerprint, base_url: new URL(dataset.preview.base_url, doc.baseURI).href };
  const choice = { projection: recipe.projections?.default ?? null, column, colors };
  return <PreviewPane spatial={recipe.spatial} key={dataset.id} model={model} store={store} entry={entry} choice={choice} sections={dataset.preview.sections} />;
}

/** What can be done about the open data set's source file. */
function sourceActionsOf(model: BuilderModel, project: BldProject | null, dataset: BldDataset | undefined, recipe: RecipeDataset | undefined, connected: boolean): VNode | null {
  if (dataset === undefined || recipe === undefined) return null;
  return <SourceActions dataset={dataset} recipe={recipe} project={project} connected={connected} onAction={(name, params) => model.action(name, params)} />;
}

/** The metadata page of the open data set. */
function metaOf(model: BuilderModel, store: Store | undefined, dataset: BldDataset | undefined, recipe: RecipeDataset | undefined, connected: boolean, doc: Document | null): VNode | null {
  if (dataset === undefined || recipe === undefined || doc === null || dataset.values !== "ready" || store === undefined) return null;
  return <MetaSection key={dataset.id} model={model} store={store} base={doc.baseURI} dataset={dataset} recipe={recipe} connected={connected} refusals={model.refusals.value} />;
}

export function Workspace({ model, title, store }: WorkspaceProps): VNode {
  const state = model.state.value;
  if (state === null) {
    const fault = model.fault.value;
    return (
      <div>
        <p class="bld-connection">Waiting for R</p>
        {fault !== null && <FaultNote fault={fault} />}
      </div>
    );
  }
  const demo = state.demo !== null;
  const closed = state.demo?.closed ?? null;
  // a session that was closed for being idle has nothing to talk to any more
  const connected = model.connected.value && closed === null;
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
      {closed !== null && (
        <p class="bld-demo-closed" role="alert" data-field="demo.closed">
          {closed}
        </p>
      )}
      <ProjectBar project={state.project} unsaved={state.project?.path === null && state.datasets.length > 0} connected={connected} onAction={(name, params) => model.action(name, params)} />
      <DatasetBar
        datasets={state.datasets}
        jobs={model.jobs.value}
        current={current}
        header={
          <AddMenu
            connected={connected}
            demo={demo}
            examples={state.examples}
            onExample={(id) => model.addExample(id)}
            canUpload={state.upload !== null}
            sending={model.sending.value}
            onPick={(kind) => model.action("pick", { kind })}
            onPaths={(paths) => model.addPaths(paths)}
            onUpload={(files) => void model.upload(files)}
          />
        }
        onChoose={(id) => model.choose(id)}
      />
      <DatasetPage
        dataset={state.datasets.find((d) => d.id === current)}
        recipe={current === null ? undefined : datasetOf(state.recipe, current)}
        issues={current === null ? [] : issuesOf(state.issues, current)}
        jobs={model.jobs.value}
        refusals={model.refusals.value}
        connected={connected}
        meta={metaOf(model, store, state.datasets.find((d) => d.id === current), current === null ? undefined : datasetOf(state.recipe, current), connected, doc)}
        preview={previewOf(model, store, state.datasets.find((d) => d.id === current), current === null ? undefined : datasetOf(state.recipe, current), doc)}
        sourceActions={sourceActionsOf(model, state.project, state.datasets.find((d) => d.id === current), current === null ? undefined : datasetOf(state.recipe, current), connected)}
        panels={panelsOf(store, doc, model, state.datasets.find((d) => d.id === current), current === null ? undefined : datasetOf(state.recipe, current))}
        onRename={(id, name) => model.edit(editDatasetName(id, name))}
        onEdit={(edit) => model.edit(edit)}
        onCancel={(id) => model.action("cancel", { dataset: id })}
        onRetry={(id) => model.action("retry", { dataset: id })}
        onAcknowledge={ack}
        onRetryStep={(id, step) => model.action("retry", { dataset: id, step })}
      />
      <OutputBar
        recipe={state.recipe}
        datasets={state.datasets}
        build={state.build}
        issues={issuesOf(state.issues, null)}
        refusals={model.refusals.value}
        connected={connected}
        onSet={(key, value) => model.edit(editOutput(key, value))}
        onPickFolder={() => model.action("pick", { kind: "output_folder" })}
        onAddAccount={(username, password) => model.action("add_account", { username, password })}
        onRemoveAccount={(username) => model.action("remove_account", { username })}
        onReveal={() => model.action("reveal")}
        onCopyPath={(path) => void model.copyPath(path)}
        onCopyReport={() => model.copyReport()}
        onViewReport={() => model.viewReport()}
        copied={model.copied.value}
        report={model.report.value}
        demo={demo}
        download={state.download}
      />
      <StatusBar
        build={state.build}
        background={buildText(state.build) ?? backgroundText(model.jobs.value)}
        notice={model.notice.value ?? state.build.error}
        fault={model.fault.value}
        connected={connected}
        working={model.jobs.value.some((j) => j.state === "queued" || j.state === "running")}
        onCancel={() => model.action("cancel")}
        onGoToNote={() => {
          const first = firstNote(state.issues, ids);
          if (first !== null && doc !== null) goTo(model, first, doc);
        }}
        onGoToProblem={() => {
          const first = firstBlocking(state.issues, ids);
          if (first !== null && doc !== null) goTo(model, first, doc);
        }}
        onBuild={() => model.action("build")}
      />
    </div>
  );
}
