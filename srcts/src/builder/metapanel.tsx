// The page of the metadata of a data set (spec 6.5.1, B-11): which columns are
// the grouping columns and which one colours first, the palette and the colour
// of each level, the names, the columns left out, and the columns that stand
// for the counts of molecules and of genes, the sample and the cell cycle.
// Every control is one change of the recipe (`model.edit`); what the page shows
// is the recipe where it says something and R's default where it does not
// (`choiceOf`), so there is nothing here to keep in step. The columns are a
// virtual list: a data set of a thousand columns draws a screenful.
import { useEffect } from "preact/hooks";
import type { VNode } from "preact";
import type { BldDataset } from "@cnx/bridge";
import type { Store } from "@cnx/store";
import { ColorField } from "@cnx/ui";
import { CheckField, ChoiceField, TextField } from "./fields";
import { choiceOf, editCellCycle, editColor, editExclude, editGroup, editLevelMove, editLevelOrder, editMainGroup, editPalette, editRename, editRole, finalName, levelColors, orderedLevels, PALETTES, usedAs } from "./metaview";
import type { MetaChoice, MetaColumn, MetaView, Palette } from "./metaview";
import type { BuilderModel } from "./model";
import type { Edit, RecipeDataset } from "./recipe";
import { VirtualList } from "./virtuallist";

/** Pixels: the rows of the list of columns, and how much of it is in view. */
export const COLUMN_ROW = 36;
export const COLUMN_LIST_HEIGHT = 288;

const PALETTE_LABEL: Record<Palette, string> = { dataset: "The data set's own", cerebro: "Cerebro", distinct: "Distinct", hue: "Hue", okabe_ito: "Okabe-Ito (colour-blind safe)" };

interface PanelProps {
  model: BuilderModel;
  dataset: BldDataset;
  recipe: RecipeDataset;
  view: MetaView;
  connected: boolean;
  refusals: number;
}

const levelsText = (c: MetaColumn): string => (c.kind === "numeric" ? "number" : `${(c.n_levels ?? 0).toLocaleString("en-US")} ${c.n_levels === 1 ? "level" : "levels"}`);

function ColumnRow({ column, choice, id, recipe, connected, shown, send, show }: { column: MetaColumn; choice: MetaChoice; id: string; recipe: RecipeDataset; connected: boolean; shown: boolean; send(e: Edit | null): void; show(name: string): void }): VNode {
  const out = choice.exclude.includes(column.name);
  const isGroup = choice.groups.includes(column.name);
  const used = usedAs(choice, column.name);
  const name = finalName(choice, column.name);
  const groupTitle = !column.group ? `Cannot be a grouping column: ${column.why ?? "not a category"}` : out ? "Left out" : isGroup && choice.groups.length === 1 ? "The data set needs one grouping column" : "Use as a grouping column";
  return (
    <div class="bld-column" data-column={column.name} data-out={out} data-shown={shown}>
      <input
        type="checkbox"
        class="bld-column-group"
        aria-label={`Group by ${column.name}`}
        title={groupTitle}
        checked={isGroup}
        disabled={!connected || !column.group || out || (isGroup && choice.groups.length === 1)}
        onChange={(e) => send(editGroup(id, recipe, choice, column.name, (e.currentTarget as HTMLInputElement).checked))}
      />
      <button type="button" class="bld-column-name" aria-pressed={shown} onClick={() => show(column.name)}>
        {name}
        {name !== column.name && <small> (was {column.name})</small>}
      </button>
      <small class="bld-column-kind">{levelsText(column)}</small>
      <input
        type="checkbox"
        class="bld-column-out"
        aria-label={`Leave out ${column.name}`}
        title={used === null ? "Leave this column out of the data set" : `Used as ${used}`}
        checked={out}
        disabled={!connected || used !== null}
        onChange={(e) => send(editExclude(id, choice, column.name, (e.currentTarget as HTMLInputElement).checked))}
      />
    </div>
  );
}

function Levels({ id, column, view, choice, connected, send }: { id: string; column: MetaColumn; view: MetaView; choice: MetaChoice; connected: boolean; send(e: Edit | null): void }): VNode | null {
  const levels = column.levels;
  if (levels === null) return null;
  const colors = levelColors(view, choice, column);
  const mine = choice.colors[column.name] ?? {};
  const swatches = view.palettes.cerebro;
  const order = orderedLevels(choice, column);
  // the level of missing values is last, whatever the order
  const shown = levels.na === null ? order : [...order, levels.names[levels.na] as string];
  const asked = choice.levelOrder[column.name] !== undefined;
  return (
    <div class="bld-levels-box">
      {order.length > 1 && (
        <p class="bld-levels-order">
          <small>{asked ? "The levels are in the order you gave." : "The levels are in the order of the file."}</small>
          {asked && (
            <button type="button" data-action="order-reset" disabled={!connected} onClick={() => send(editLevelOrder(id, column, levels.names.filter((_, i) => i !== levels.na)))}>
              Reset order
            </button>
          )}
        </p>
      )}
      <ul class="bld-levels" data-list="levels" aria-label={`Levels of ${column.name}`}>
        {shown.map((level, k) => {
          const i = levels.names.indexOf(level);
          return (
            <li key={level} data-level={level} data-count={levels.counts[i]}>
              {i === levels.na ? (
                <span class="bld-level-na">
                  <span class="cnx-color-chip bld-level-chip" style={{ background: colors[i] }} aria-hidden="true" /> {level}
                </span>
              ) : (
                <ColorField label={level} value={colors[i] as string} swatches={swatches} onChange={(c) => connected && send(editColor(id, column.name, level, c))} />
              )}
              <small>{(levels.counts[i] as number).toLocaleString("en-US")} cells</small>
              {i !== levels.na && order.length > 1 && (
                <span class="bld-level-move">
                  <button type="button" data-action="level-earlier" aria-label={`Move ${level} earlier`} disabled={!connected || k === 0} onClick={() => send(editLevelMove(id, choice, column, level, -1))}>
                    Earlier
                  </button>
                  <button type="button" data-action="level-later" aria-label={`Move ${level} later`} disabled={!connected || k === order.length - 1} onClick={() => send(editLevelMove(id, choice, column, level, 1))}>
                    Later
                  </button>
                </span>
              )}
              {mine[level] !== undefined && i !== levels.na && (
                <button type="button" data-action="color-reset" aria-label={`Use the palette's colour for ${level}`} disabled={!connected} onClick={() => send(editColor(id, column.name, level, null))}>
                  Reset
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Detail({ column, view, choice, id, connected, refusals, send }: { column: MetaColumn; view: MetaView; choice: MetaChoice; id: string; connected: boolean; refusals: number; send(e: Edit | null): void }): VNode {
  return (
    <section class="bld-meta-detail" aria-label={`The column ${column.name}`} data-shown={column.name}>
      <h4>
        {column.name} <small>{column.kind === "numeric" ? "a number" : levelsText(column)}</small>
      </h4>
      <TextField field="meta.rename" label="Name in the data set" value={finalName(choice, column.name)} refusals={refusals} disabled={!connected} onCommit={(name) => send(editRename(id, column.name, name))} />
      {!column.group && <p class="bld-meta-why">Cannot be a grouping column: {column.why ?? "it is not a category"}.</p>}
      <Levels id={id} column={column} view={view} choice={choice} connected={connected} send={send} />
    </section>
  );
}

/** A role that one column plays: a choice among the columns that can, with the one the recipe has even when it is not among them. */
function RoleField({ role, label, options, value, choice, id, connected, none, send }: { role: "nUMI" | "nGene" | "sample"; label: string; options: readonly string[]; value: string | null; choice: MetaChoice; id: string; connected: boolean; none: boolean; send(e: Edit | null): void }): VNode {
  const names = [...new Set([...options.filter((o) => !choice.exclude.includes(o)), ...(value === null ? [] : [value])])];
  const all = [...(none || names.length === 0 ? [{ value: "", label: names.length === 0 ? "No column fits" : "None" }] : []), ...names.map((n) => ({ value: n, label: n }))];
  return <ChoiceField field={`meta.roles.${role}`} label={label} value={value ?? ""} options={all} disabled={!connected || names.length === 0} onCommit={(v) => send(editRole(id, role, v === "" ? null : v))} />;
}

function Roles({ view, choice, id, connected, send }: { view: MetaView; choice: MetaChoice; id: string; connected: boolean; send(e: Edit | null): void }): VNode {
  const cycle = [...new Set([...view.options.cell_cycle.filter((o) => !choice.exclude.includes(o)), ...choice.roles.cell_cycle])];
  return (
    <fieldset class="bld-meta-roles" data-field="meta.roles">
      <legend>Columns with a meaning</legend>
      <RoleField role="nUMI" label="UMI counts" options={view.options.nUMI} value={choice.roles.nUMI} choice={choice} id={id} connected={connected} none={false} send={send} />
      <RoleField role="nGene" label="Genes found" options={view.options.nGene} value={choice.roles.nGene} choice={choice} id={id} connected={connected} none={false} send={send} />
      <RoleField role="sample" label="Sample" options={view.options.sample} value={choice.roles.sample} choice={choice} id={id} connected={connected} none={true} send={send} />
      {cycle.length > 0 && (
        <div class="bld-meta-cycle" data-field="meta.roles.cell_cycle" role="group" aria-label="Cell cycle columns">
          {cycle.map((c) => (
            <CheckField key={c} field={`meta.roles.cell_cycle.${c}`} label={`${c} is the cell cycle`} checked={choice.roles.cell_cycle.includes(c)} disabled={!connected} onCommit={(on) => send(editCellCycle(id, choice, c, on))} />
          ))}
        </div>
      )}
    </fieldset>
  );
}

export function MetaPanel({ model, dataset, recipe, view, connected, refusals }: PanelProps): VNode {
  const id = dataset.id;
  const choice = choiceOf(recipe, view);
  const filter = model.columnFilter.value.trim().toLowerCase();
  const listed = filter === "" ? view.columns : view.columns.filter((c) => c.name.toLowerCase().includes(filter) || finalName(choice, c.name).toLowerCase().includes(filter));
  const wanted = model.column.value[id];
  const shown = view.columns.find((c) => c.name === wanted) ?? view.columns.find((c) => c.name === choice.main) ?? view.columns[0];
  const send = (e: Edit | null): void => {
    if (e !== null) model.edit(e);
  };
  const canBeMain = choice.groups.filter((g) => !choice.exclude.includes(g));
  const palettes = PALETTES.filter((p) => p !== "dataset" || view.own_colors || choice.palette === "dataset");
  return (
    <section class="bld-meta" aria-label="Groups and colours" data-field="meta" data-columns={view.columns.length}>
      <h3>
        Groups and colours{" "}
        <small data-field="meta.summary">
          {view.columns.length.toLocaleString("en-US")} columns, {choice.groups.length} used as groups
        </small>
      </h3>
      <div class="bld-meta-choices">
        <ChoiceField field="meta.main_group" label="Main group (colours the points first)" value={choice.main ?? ""} options={canBeMain.map((g) => ({ value: g, label: finalName(choice, g) }))} disabled={!connected || canBeMain.length < 2} onCommit={(g) => send(editMainGroup(id, g))} />
        <ChoiceField field="meta.palette" label="Palette" value={choice.palette} options={palettes.map((p) => ({ value: p, label: PALETTE_LABEL[p] }))} disabled={!connected} onCommit={(p) => send(editPalette(id, p as Palette))} />
      </div>
      <Roles view={view} choice={choice} id={id} connected={connected} send={send} />
      <label class="bld-field bld-meta-filter">
        <span class="bld-field-label">Find a column</span>
        <input type="search" data-field="meta.filter" value={model.columnFilter.value} onInput={(e) => (model.columnFilter.value = (e.currentTarget as HTMLInputElement).value)} />
      </label>
      <p class="bld-meta-header" aria-hidden="true">
        <span>Group</span>
        <span>Column</span>
        <span>Values</span>
        <span>Leave out</span>
      </p>
      <VirtualList
        label="Columns"
        field="meta.groups"
        count={listed.length}
        rowHeight={COLUMN_ROW}
        height={COLUMN_LIST_HEIGHT}
        rowKey={(i) => (listed[i] as MetaColumn).name}
        row={(i) => <ColumnRow column={listed[i] as MetaColumn} choice={choice} id={id} recipe={recipe} connected={connected} shown={listed[i] === shown} send={send} show={(n) => model.showColumn(id, n)} />}
      />
      {listed.length === 0 && <p class="bld-empty">No column has that in its name.</p>}
      {view.left_out.length > 0 && (
        <ul class="bld-meta-left-out" data-list="left-out" aria-label="Left out when the file was read">
          {view.left_out.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      )}
      {shown !== undefined && <Detail column={shown} view={view} choice={choice} id={id} connected={connected} refusals={refusals} send={send} />}
    </section>
  );
}

export interface MetaSectionProps {
  model: BuilderModel;
  /** What the file of the columns is read through; without it there is no page of the metadata. */
  store?: Store | undefined;
  /** The address the page was loaded from, which the file's address is relative to. */
  base: string;
  dataset: BldDataset;
  recipe: RecipeDataset;
  connected: boolean;
  refusals: number;
}

/** The metadata page of the data set that is open: reads R's file of its columns once for each staged result, then shows the panel. */
export function MetaSection({ model, store, base, dataset, recipe, connected, refusals }: MetaSectionProps): VNode | null {
  const ref = dataset.meta;
  useEffect(() => {
    if (ref === null || store === undefined) return;
    model.loadMeta(dataset.id, ref, (url) => store.get({ kind: "json", url: new URL(url, base).href, codec: "none" }));
  }, [dataset.id, ref?.fingerprint, store]);
  if (store === undefined) return null;
  const load = ref === null ? undefined : model.metas.value[dataset.id];
  if (ref === null || load === undefined || load.fingerprint !== ref.fingerprint || load.status === "loading") {
    return (
      <p class="bld-values-pending" role="status" data-field="meta.loading">
        The columns are being listed.
      </p>
    );
  }
  if (load.status === "failed") {
    return (
      <p class="bld-error" role="alert" data-field="meta.error">
        The columns could not be listed: {load.error}
      </p>
    );
  }
  return <MetaPanel model={model} dataset={dataset} recipe={recipe} view={load.view} connected={connected} refusals={refusals} />;
}
