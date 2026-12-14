// What the source brought of the special content, and what the user attaches to
// it: trajectories, the immune repertoire, HLA typing and Trekker (spec 6.11).
// Every choice is a change of the recipe (`content`, `trajectories`,
// `attachments`); what the source holds is what R read of it and sent in
// `content`. What `ingest` or `attach` could not read is said under the panel it
// belongs to, in the words of the engine.
import type { VNode } from "preact";
import type { BldDataset, BldJob } from "@cnx/bridge";
import { AttachAdd } from "./attachadd";
import { editHla, editHlaSource, editImmuneSource, editInclude, editRemoveAttachment, editTrajectory, fileName, hlaChoice, immuneChoice, isLeftOut, isTrajectoryLeftOut } from "./attachedit";
import type { AttachListKind } from "./attachedit";
import { ChoiceField, CheckField, TextField } from "./fields";
import type { Edit, RecipeDataset } from "./recipe";

export interface PanelProps {
  dataset: BldDataset;
  recipe: RecipeDataset;
  jobs: readonly BldJob[];
  connected: boolean;
  refusals: number;
  onEdit(edit: Edit): void;
  onAction(name: string, params: Record<string, unknown>): void;
}

const notesOf = (notes: readonly string[], prefix: RegExp): string[] => notes.filter((n) => prefix.test(n));

/** Why `attach` failed for this data set, in the engine's words; `null` when it did not. */
export function attachError(jobs: readonly BldJob[], dataset: string): string | null {
  const failed = jobs.find((j) => j.dataset === dataset && j.step === "attach" && j.state === "failed");
  // the queue words the failure as "step attach failed: <reason> Caused by error: <reason>"; the page says the reason once
  return failed?.error == null ? null : failed.error.replace(/^step \S+ failed:\s*/, "").split(/\s+Caused by error/)[0] ?? null;
}

export type ErrorKind = "tables" | "markers" | "immune" | "hla";

/** The files the recipe attaches to a data set, by what they are attached as. */
export function attachNames(d: RecipeDataset): Record<ErrorKind, string[]> {
  const m = d.analyses?.markers;
  return {
    tables: (d.attachments?.tables ?? []).map((e) => fileName(e.file.path)),
    markers: m !== undefined && m.mode === "import" ? m.sources.map((s) => fileName(s.file.path)) : [],
    immune: (d.attachments?.immune ?? []).map((e) => fileName(e.file.path)),
    hla: (d.attachments?.hla ?? []).map((e) => fileName(e.file.path)),
  };
}

/** The error of `attach` belongs to the kind of file it names (the engine starts the message with the file's name); one that names none goes to the first kind that has files. */
export function errorKind(error: string | null, names: Record<ErrorKind, string[]>): ErrorKind | null {
  if (error === null) return null;
  const kinds: ErrorKind[] = ["tables", "markers", "immune", "hla"];
  return kinds.find((k) => names[k].some((n) => error.includes(n))) ?? kinds.find((k) => names[k].length > 0) ?? null;
}

export function Notes({ lines, field }: { lines: readonly string[]; field: string }): VNode | null {
  if (lines.length === 0) return null;
  return (
    <ul class="bld-notes" data-field={field}>
      {lines.map((l) => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  );
}

/** The attached files of one kind, each with a button that takes it out. */
export function AttachedList({ recipe, kind, props, error }: { recipe: RecipeDataset; kind: AttachListKind; props: PanelProps; error: string | null }): VNode | null {
  const list = (recipe.attachments?.[kind] ?? []) as Array<{ file: { path: string } }>;
  if (list.length === 0) return null;
  return (
    <div class="bld-attached" data-attached={kind}>
      <ul>
        {list.map((e, i) => (
          <li key={`${e.file.path}:${i}`}>
            <span class="bld-file" title={e.file.path}>
              {fileName(e.file.path)}
            </span>{" "}
            <button type="button" data-action={`attach-remove-${kind}`} aria-label={`Remove ${fileName(e.file.path)}`} disabled={!props.connected} onClick={() => props.onEdit(editRemoveAttachment(recipe, kind, i))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      {error !== null && (
        <p class="bld-error" role="alert" data-field={`attach.${kind}.error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function TrajectoryPanel(props: PanelProps): VNode | null {
  const { dataset, recipe, connected, onEdit } = props;
  const content = dataset.content;
  if (content === null || (content.trajectories.length === 0 && notesOf(content.left_out, /^Trajector/i).length === 0)) return null;
  const on = !isLeftOut(recipe, "trajectory");
  return (
    <section class="bld-panel" aria-label="Trajectories" data-panel="trajectories">
      <h3>Trajectories</h3>
      <CheckField field="content.exclude.trajectory" label="Include the trajectories" checked={on} disabled={!connected} onCommit={(v) => onEdit(editInclude(recipe, "trajectory", v))} />
      <ul class="bld-choices">
        {content.trajectories.map((t) => (
          <li key={`${t.method}/${t.name}`}>
            <CheckField
              field={`trajectories.exclude.${t.method}/${t.name}`}
              label={`${t.name} (${t.method})${t.supported ? "" : ", the app does not draw this method"}`}
              checked={on && !isTrajectoryLeftOut(recipe, t)}
              disabled={!connected || !on}
              onCommit={(v) => onEdit(editTrajectory(recipe, t, v))}
            />
          </li>
        ))}
      </ul>
      <Notes lines={notesOf(content.left_out, /^Trajector/i)} field="trajectories.left_out" />
    </section>
  );
}

const SOURCE_OPTIONS = [
  { value: "unified_misc", label: "The source's own" },
  { value: "attachment", label: "The attached file" },
];

export function ImmunePanel(props: PanelProps & { error: string | null }): VNode | null {
  const { dataset, recipe, connected, onEdit, onAction, error } = props;
  const content = dataset.content;
  const attached = recipe.attachments?.immune ?? [];
  if (content === null || (content.immune === null && attached.length === 0 && notesOf(content.left_out, /^Immune/i).length === 0)) return null;
  const on = !isLeftOut(recipe, "immune_repertoire");
  return (
    <section class="bld-panel" aria-label="Immune repertoire" data-panel="immune">
      <h3>Immune repertoire</h3>
      <CheckField field="content.exclude.immune_repertoire" label="Include the immune repertoire" checked={on} disabled={!connected} onCommit={(v) => onEdit(editInclude(recipe, "immune_repertoire", v))} />
      {content.immune !== null && (
        <p class="bld-fact" data-field="immune.source">
          The source has {content.immune.samples.length} {content.immune.samples.length === 1 ? "sample" : "samples"}, with {content.immune.receptors.join(", ") || "no receptor type"}.
        </p>
      )}
      {content.immune !== null && attached.length > 0 && (
        <ChoiceField field="content.sources.immune_repertoire" label="Read it from" value={immuneChoice(recipe)} options={SOURCE_OPTIONS} disabled={!connected || !on} onCommit={(v) => onEdit(editImmuneSource(recipe, v === "attachment" ? "attachment" : "unified_misc"))} />
      )}
      <AttachedList recipe={recipe} kind="immune" props={props} error={error} />
      {dataset.attached?.immune != null && (
        <p class="bld-fact" data-field="immune.attached">
          The attached files give {dataset.attached.immune.samples.length} {dataset.attached.immune.samples.length === 1 ? "sample" : "samples"}.
        </p>
      )}
      <AttachAdd dataset={dataset.id} kind="immune" label="Attach an immune table" connected={connected} onAction={onAction} />
      <Notes lines={notesOf(content.left_out, /^Immune/i)} field="immune.left_out" />
    </section>
  );
}

const RECEPTOR_KEYS = [
  { value: "", label: "CDR3 (default)" },
  { value: "v_gene+cdr3", label: "V gene and CDR3" },
];
const SELECTIONS = [
  { value: "", label: "Not said" },
  { value: "association-conditioned", label: "Association-conditioned" },
  { value: "synthetic", label: "Synthetic" },
  { value: "antigen-selected", label: "Antigen-selected" },
];
const UNITS = [
  { value: "", label: "Cell (default)" },
  { value: "analysis_unit", label: "Analysis unit" },
];

export function HlaPanel(props: PanelProps & { error: string | null }): VNode | null {
  const { dataset, recipe, connected, onEdit, onAction, refusals, error } = props;
  const content = dataset.content;
  const attached = recipe.attachments?.hla ?? [];
  if (content === null || (content.hla === null && attached.length === 0 && notesOf(content.left_out, /^HLA/i).length === 0)) return null;
  const on = !isLeftOut(recipe, "hla");
  const declared = recipe.content?.hla ?? {};
  const columns = Object.keys(content.levels);
  const lineage = [{ value: "", label: "Inferred from the values" }, ...columns.map((c) => ({ value: c, label: c }))];
  if (declared.lineage_column !== undefined && !columns.includes(declared.lineage_column)) lineage.push({ value: declared.lineage_column, label: declared.lineage_column });
  const choose = (key: Parameters<typeof editHla>[1]) => (value: string) => onEdit(editHla(recipe, key, value));
  return (
    <section class="bld-panel" aria-label="HLA" data-panel="hla">
      <h3>HLA</h3>
      <CheckField field="content.exclude.hla" label="Include the HLA typing and the motif network" checked={on} disabled={!connected} onCommit={(v) => onEdit(editInclude(recipe, "hla", v))} />
      <CheckField field="content.exclude.hla_tcr_motifs" label="Include the TCR motif network" checked={on && !isLeftOut(recipe, "hla_tcr_motifs")} disabled={!connected || !on} onCommit={(v) => onEdit(editInclude(recipe, "hla_tcr_motifs", v))} />
      {content.hla !== null && (
        <p class="bld-fact" data-field="hla.source">
          The source has {content.hla.typing ? "HLA typing" : "no HLA typing"}, and {content.hla.network ? "the motif network was made" : "no motif network"}.
        </p>
      )}
      {content.hla !== null && attached.length > 0 && (
        <ChoiceField field="content.sources.hla_tcr_motifs" label="Read the motifs from" value={hlaChoice(recipe)} options={SOURCE_OPTIONS} disabled={!connected || !on} onCommit={(v) => onEdit(editHlaSource(recipe, v === "attachment" ? "attachment" : "unified_misc"))} />
      )}
      <AttachedList recipe={recipe} kind="hla" props={props} error={error} />
      {dataset.attached?.hla != null && (
        <p class="bld-fact" data-field="hla.attached">
          The attached typing gives {dataset.attached.hla.typing ? "a typing table" : "no typing table"}.
        </p>
      )}
      <AttachAdd dataset={dataset.id} kind="hla" label="Attach an HLA typing table" connected={connected} onAction={onAction} />
      <fieldset class="bld-declare" disabled={!connected || !on}>
        <legend>What the data says of its receptors</legend>
        <ChoiceField field="content.hla.receptor_key" label="A node is" value={declared.receptor_key === "v_gene+cdr3" ? "v_gene+cdr3" : ""} options={RECEPTOR_KEYS} onCommit={choose("receptor_key")} />
        <ChoiceField field="content.hla.tcr_selection" label="How the TCRs were chosen" value={declared.tcr_selection ?? ""} options={SELECTIONS} onCommit={choose("tcr_selection")} />
        <TextField field="content.hla.tcr_selection_detail" label="More about the selection" value={declared.tcr_selection_detail ?? ""} refusals={refusals} onCommit={choose("tcr_selection_detail")} />
        <ChoiceField field="content.hla.observation_unit" label="One observation is" value={declared.observation_unit === "analysis_unit" ? "analysis_unit" : ""} options={UNITS} onCommit={choose("observation_unit")} />
        <ChoiceField field="content.hla.lineage_column" label="Lineage column" value={declared.lineage_column ?? ""} options={lineage} onCommit={choose("lineage_column")} />
      </fieldset>
      <Notes lines={notesOf(content.left_out, /^HLA/i)} field="hla.left_out" />
    </section>
  );
}

export function TrekkerPanel(props: PanelProps): VNode | null {
  const { dataset, recipe, connected, onEdit } = props;
  const content = dataset.content;
  if (content === null || (content.trekker === null && notesOf(content.left_out, /^Trekker/i).length === 0)) return null;
  return (
    <section class="bld-panel" aria-label="Trekker" data-panel="trekker">
      <h3>Trekker</h3>
      <CheckField field="content.exclude.trekker" label="Include the Trekker content" checked={!isLeftOut(recipe, "trekker")} disabled={!connected} onCommit={(v) => onEdit(editInclude(recipe, "trekker", v))} />
      {content.trekker !== null && (
        <p class="bld-fact" data-field="trekker.source">
          The source has {content.trekker.nuclei} nuclei with their positions.
        </p>
      )}
      <Notes lines={notesOf(content.left_out, /^Trekker/i)} field="trekker.left_out" />
    </section>
  );
}

/** The panels of the content of the open data set; they come from what R read, so there are none before the content is read. */
export function ContentPanels(props: PanelProps): VNode | null {
  if (props.dataset.content === null) return null;
  const error = attachError(props.jobs, props.dataset.id);
  const kind = errorKind(error, attachNames(props.recipe));
  return (
    <div class="bld-panels" data-panels="content">
      <TrajectoryPanel {...props} />
      <ImmunePanel {...props} error={kind === "immune" ? error : null} />
      <HlaPanel {...props} error={kind === "hla" ? error : null} />
      <TrekkerPanel {...props} />
    </div>
  );
}
