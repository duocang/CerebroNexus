// What the user attaches to a data set besides the immune and HLA files (spec
// 6.11): tables and files of material for the app, and marker gene tables from
// another tool. A choice here is a change of the recipe (`attachments`,
// `analyses.markers`, `content.exclude`); what R read of the files comes back as
// `files` (the head of each table) and `attached` (what `attach` made of them),
// and the problems with them come as issues, with the errors of the engine in its
// own words.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { BldFile } from "@cnx/bridge";
import { AttachAdd } from "./attachadd";
import { editMarkerGroup, editMarkerMethod, editMarkerSource, editRemoveAttachment, editRemoveMarkerSource, editInclude, editTableName, fileName, isLeftOut, markerImport, sourceFor, tableLabel } from "./attachedit";
import type { ContentKind, MarkerSource } from "./attachedit";
import { attachError, attachNames, errorKind } from "./contentpanels";
import type { PanelProps } from "./contentpanels";
import { CheckField, ChoiceField, TextField } from "./fields";
import type { Edit } from "./recipe";

const SOURCE_TABLES: ReadonlyArray<{ kind: ContentKind; label: string; has(p: PanelProps): boolean }> = [
  { kind: "marker_genes", label: "Marker genes of the source", has: (p) => p.dataset.content?.tables.some((t) => t.kind === "marker_genes") ?? false },
  { kind: "most_expressed_genes", label: "Most expressed genes", has: (p) => p.dataset.content?.tables.some((t) => t.kind === "most_expressed_genes") ?? false },
  { kind: "enriched_pathways", label: "Enriched pathways", has: (p) => p.dataset.content?.tables.some((t) => t.kind === "enriched_pathways") ?? false },
  { kind: "extra_material", label: "Extra material of the source", has: (p) => p.dataset.content?.tables.some((t) => t.kind === "extra_table" || t.kind === "extra_plot") ?? false },
  { kind: "gene_lists", label: "Gene lists", has: (p) => p.dataset.content?.gene_lists ?? false },
];

const lookOf = (files: readonly BldFile[], path: string): BldFile | undefined => files.find((f) => f.path === path);

const columnsOf = (files: readonly BldFile[], source: { file: { path: string }; sheet?: string | null }): string[] => {
  const look = lookOf(files, source.file.path);
  return look?.sheets.find((s) => s.name === (source.sheet ?? null))?.columns ?? look?.sheets[0]?.columns ?? [];
};

function SourceTables(props: PanelProps): VNode | null {
  const here = SOURCE_TABLES.filter((t) => t.has(props));
  if (here.length === 0) return null;
  return (
    <div class="bld-source-tables" data-field="content.tables">
      {here.map((t) => (
        <CheckField key={t.kind} field={`content.exclude.${t.kind}`} label={t.label} checked={!isLeftOut(props.recipe, t.kind)} disabled={!props.connected} onCommit={(v) => props.onEdit(editInclude(props.recipe, t.kind, v))} />
      ))}
    </div>
  );
}

export function TablesPanel(props: PanelProps & { error: string | null }): VNode | null {
  const { dataset, recipe, connected, refusals, onEdit, onAction, error } = props;
  const tables = recipe.attachments?.tables ?? [];
  if (dataset.content === null && tables.length === 0) return null;
  return (
    <section class="bld-panel" aria-label="Extra tables" data-panel="tables">
      <h3>Extra tables</h3>
      <SourceTables {...props} />
      {tables.length > 0 && (
        <ul class="bld-attached" data-attached="tables">
          {tables.map((t, i) => {
            const look = lookOf(dataset.files, t.file.path);
            const made = dataset.attached?.tables.find((a) => a.name === tableLabel(t));
            return (
              <li key={`${t.file.path}:${t.sheet ?? ""}:${i}`}>
                <span class="bld-file" title={t.file.path}>
                  {fileName(t.file.path)}
                </span>
                {t.sheet != null && <small> sheet {t.sheet}</small>}
                <TextField field={`attachments.tables.${i}.name`} label="Name in the app" value={t.name ?? ""} placeholder={tableLabel({ file: t.file, sheet: t.sheet ?? null })} refusals={refusals} disabled={!connected} onCommit={(name) => onEdit(editTableName(recipe, i, name))} />
                {made !== undefined && (
                  <small data-field="tables.made">
                    {" "}
                    {made.rows} rows, {made.columns} columns
                  </small>
                )}
                {look?.error != null && (
                  <p class="bld-error" role="alert" data-field={`attachments.tables.${i}.error`}>
                    {look.error}
                  </p>
                )}
                <button type="button" data-action="attach-remove-tables" aria-label={`Remove ${tableLabel(t)}`} disabled={!connected} onClick={() => onEdit(editRemoveAttachment(recipe, "tables", i))}>
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error !== null && (
        <p class="bld-error" role="alert" data-field="attach.tables.error">
          {error}
        </p>
      )}
      <AttachAdd dataset={dataset.id} kind="tables" label="Attach a table" connected={connected} onAction={onAction} />
    </section>
  );
}

const MAPPINGS = [
  { value: "single", label: "All rows are for one level" },
  { value: "multiple", label: "A column gives the level" },
];

function MarkerSourceRow({ props, source, index }: { props: PanelProps; source: MarkerSource; index: number }): VNode {
  const { dataset, recipe, connected } = props;
  const onEdit = (edit: Edit | null): void => {
    if (edit !== null) props.onEdit(edit);
  };
  const imported = markerImport(recipe);
  const look = lookOf(dataset.files, source.file.path);
  const columns = columnsOf(dataset.files, source);
  const levels = dataset.content?.levels[imported?.group ?? ""] ?? [];
  const level = source.mapping === "single" ? source.level : null;
  const levelOptions = (level !== null && !levels.includes(level) ? [level] : []).concat(levels).map((l) => ({ value: l, label: l }));
  const column = source.mapping === "multiple" ? source.column : null;
  const columnOptions = (column !== null && !columns.includes(column) ? [column] : []).concat(columns).map((c) => ({ value: c, label: c }));
  const switchTo = (mapping: string): void => {
    if (mapping === source.mapping) return;
    const next = mapping === "single" ? (levels[0] === undefined ? null : ({ mapping: "single", level: levels[0] } as const)) : columns[0] === undefined ? null : ({ mapping: "multiple", column: columns.find((c) => /group|cluster|level/i.test(c)) ?? columns[0] } as const);
    onEdit(next === null ? null : editMarkerSource(recipe, index, next));
  };
  return (
    <li data-marker-source={index}>
      <span class="bld-file" title={source.file.path}>
        {fileName(source.file.path)}
      </span>
      {source.sheet != null && <small> sheet {source.sheet}</small>}
      <small> is for {sourceFor(source)}</small>
      <ChoiceField field={`analyses.markers.sources.${index}.mapping`} label="Rows" value={source.mapping} options={MAPPINGS} disabled={!connected} onCommit={switchTo} />
      {source.mapping === "single" ? (
        <ChoiceField field={`analyses.markers.sources.${index}.level`} label="Level" value={source.level} options={levelOptions} disabled={!connected} onCommit={(v) => onEdit(editMarkerSource(recipe, index, { mapping: "single", level: v }))} />
      ) : (
        <ChoiceField field={`analyses.markers.sources.${index}.column`} label="Column" value={source.column} options={columnOptions} disabled={!connected} onCommit={(v) => onEdit(editMarkerSource(recipe, index, { mapping: "multiple", column: v }))} />
      )}
      {look?.error != null && (
        <p class="bld-error" role="alert" data-field={`analyses.markers.sources.${index}.error`}>
          {look.error}
        </p>
      )}
      <button
        type="button"
        data-action="attach-remove-markers"
        aria-label={`Remove ${fileName(source.file.path)}`}
        disabled={!connected}
        onClick={() => onEdit(editRemoveMarkerSource(recipe, index))}
      >
        Remove
      </button>
    </li>
  );
}

export function MarkersPanel(props: PanelProps & { error: string | null }): VNode | null {
  const { dataset, recipe, connected, refusals, onAction, error } = props;
  const onEdit = (edit: Edit | null): void => {
    if (edit !== null) props.onEdit(edit);
  };
  const [forLevel, setForLevel] = useState("");
  const imported = markerImport(recipe);
  if (dataset.content === null && imported === null) return null;
  const groups = Object.keys(dataset.content?.levels ?? {});
  const shownGroup = imported?.group ?? (recipe.meta?.main_group != null && groups.includes(recipe.meta.main_group) ? recipe.meta.main_group : (groups[0] ?? ""));
  const levels = dataset.content?.levels[shownGroup] ?? [];
  const groupOptions = (imported !== null && !groups.includes(imported.group) ? [imported.group] : []).concat(groups).map((g) => ({ value: g, label: g }));
  const made = dataset.attached?.markers ?? null;
  return (
    <section class="bld-panel" aria-label="Marker genes from a file" data-panel="markers-import">
      <h3>Marker genes from a file</h3>
      {imported !== null && (
        <div class="bld-marker-setup">
          <TextField
            field="analyses.markers.method"
            label="Name of the method"
            value={imported.method}
            refusals={refusals}
            disabled={!connected}
            onCommit={(m) => onEdit(editMarkerMethod(recipe, m))}
          />
          <ChoiceField
            field="analyses.markers.group"
            label="They are for the groups of"
            value={imported.group}
            options={groupOptions}
            disabled={!connected}
            onCommit={(g) => onEdit(editMarkerGroup(recipe, g))}
          />
          <ul class="bld-attached" data-attached="markers">
            {imported.sources.map((s, i) => (
              <MarkerSourceRow key={`${s.file.path}:${s.sheet ?? ""}:${i}`} props={props} source={s} index={i} />
            ))}
          </ul>
          {made !== null && (
            <p class="bld-fact" data-field="markers.made">
              {made.rows} rows for {made.levels.length} {made.levels.length === 1 ? "level" : "levels"} of {made.group}, as {made.method}.
            </p>
          )}
        </div>
      )}
      {error !== null && (
        <p class="bld-error" role="alert" data-field="attach.markers.error">
          {error}
        </p>
      )}
      {levels.length > 0 && (
        <ChoiceField field="attach.markers.level" label="The next table is for" value={forLevel} options={[{ value: "", label: "Tell from its name or a column" }, ...levels.map((l) => ({ value: l, label: `Level ${l}` }))]} disabled={!connected} onCommit={setForLevel} />
      )}
      <AttachAdd dataset={dataset.id} kind="markers" label="Add a marker table" connected={connected} params={forLevel === "" ? {} : { level: forLevel }} onAction={onAction} />
    </section>
  );
}

/** The panels of the files attached to the open data set. */
export function AttachPanels(props: PanelProps): VNode | null {
  const error = attachError(props.jobs, props.dataset.id);
  const kind = errorKind(error, attachNames(props.recipe));
  return (
    <div class="bld-panels" data-panels="attached">
      <TablesPanel {...props} error={kind === "tables" ? error : null} />
      <MarkersPanel {...props} error={kind === "markers" ? error : null} />
    </div>
  );
}
