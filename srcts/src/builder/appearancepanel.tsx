// The appearance of the Viewer the author presets, on the page of a data set
// (B-17, spec 6.11). Every control is an edit of the recipe's `appearance`; a
// control left alone is the Viewer's own default, and each has a place for
// that ("Default"): the recipe holds only what the author chose. Changing any of
// them touches `assemble` and nothing before it.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { BldColumn } from "@cnx/bridge";
import type { DisplayField, DisplayGroup } from "./appearance";
import { appearanceOf, clearDisplay, DISPLAY_GROUPS, displayCount, editAppearance, editDisplay, editImmuneTabs, IMMUNE_TABS, POINT_LIMITS } from "./appearance";
import { CheckField, ChoiceField } from "./fields";
import type { Edit, RecipeDataset } from "./recipe";
import { datasetPath } from "./recipe";

export interface AppearancePanelProps {
  recipe: RecipeDataset;
  /** The columns the file's head lists; empty until it is read. */
  columns: readonly BldColumn[];
  refusals: number;
  connected: boolean;
  onEdit(edit: Edit): void;
}

interface DecimalProps {
  field: string;
  label: string;
  value: number | undefined;
  min: number;
  max: number;
  step: number;
  refusals: number;
  disabled: boolean;
  onCommit(value: number | null): void;
}

/** A number that may have decimals; emptied it is "Default" again. A value outside the limits goes to R, which refuses it and says why. */
function DecimalField({ field, label, value, min, max, step, refusals, disabled, onCommit }: DecimalProps): VNode {
  const shown = value === undefined ? "" : String(value);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown, refusals]);
  const commit = (): void => {
    if (draft === shown) return;
    const n = draft.trim() === "" ? null : Number(draft);
    if (n !== null && !Number.isFinite(n)) setDraft(shown);
    else onCommit(n);
  };
  return (
    <label class="bld-field">
      <span class="bld-field-label">{label}</span>
      <input
        type="number"
        data-field={field}
        min={min}
        max={max}
        step={step}
        value={draft}
        placeholder="Default"
        disabled={disabled}
        onInput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setDraft(shown);
        }}
      />
    </label>
  );
}

const TRI = [
  { value: "", label: "Default" },
  { value: "on", label: "On" },
  { value: "off", label: "Off" },
];

function Field({ spec, display, id, refusals, connected, onEdit }: { spec: DisplayField; display: Record<string, unknown>; id: string; refusals: number; connected: boolean; onEdit(edit: Edit): void }): VNode {
  const field = `appearance.display.${spec.key}`;
  const current = display[spec.key];
  const set = (value: unknown): void => onEdit(editDisplay(id, spec.key, value));
  if (spec.kind === "flag") {
    const value = current === true ? "on" : current === false ? "off" : "";
    return <ChoiceField field={field} label={spec.label} value={value} options={TRI} disabled={!connected} onCommit={(v) => set(v === "" ? null : v === "on")} />;
  }
  if (spec.kind === "choice") {
    const options = [{ value: "", label: "Default" }, ...spec.options.map((o) => ({ value: String(o.value), label: o.label }))];
    return (
      <ChoiceField
        field={field}
        label={spec.label}
        value={current === undefined ? "" : String(current)}
        options={options}
        disabled={!connected}
        onCommit={(v) => set(v === "" ? null : (spec.options.find((o) => String(o.value) === v)?.value ?? null))}
      />
    );
  }
  return (
    <DecimalField field={field} label={spec.label} value={typeof current === "number" ? current : undefined} min={spec.min} max={spec.max} step={spec.step} refusals={refusals} disabled={!connected} onCommit={set} />
  );
}

function Group({ group, display, id, refusals, connected, onEdit }: { group: DisplayGroup; display: Record<string, unknown>; id: string; refusals: number; connected: boolean; onEdit(edit: Edit): void }): VNode {
  return (
    <fieldset class="bld-display-group" data-group={group.id}>
      <legend>{group.title}</legend>
      {group.note !== undefined && <small class="bld-hint">{group.note}</small>}
      {group.fields.map((spec) => (
        <Field key={spec.key} spec={spec} display={display} id={id} refusals={refusals} connected={connected} onEdit={onEdit} />
      ))}
    </fieldset>
  );
}

export function AppearancePanel({ recipe, columns, refusals, connected, onEdit }: AppearancePanelProps): VNode {
  const look = appearanceOf(recipe);
  const id = recipe.id;
  const display = (look.display ?? {}) as Record<string, unknown>;
  const groups = recipe.meta?.groups ?? [];
  const tabs: readonly string[] = look.immune_tabs ?? [];
  const named = (names: readonly string[]) => [{ value: "", label: "Default" }, ...names.map((n) => ({ value: n, label: n }))];
  return (
    <details class="bld-appearance" data-section="appearance">
      <summary>Appearance</summary>
      <p class="bld-hint">What the Viewer opens with. Readers can change all of it while they browse; what is left on Default is the Viewer's own.</p>
      <DecimalField
        field="appearance.point_size"
        label="Point size (projection pages)"
        value={look.point_size}
        {...POINT_LIMITS.size}
        refusals={refusals}
        disabled={!connected}
        onCommit={(v) => onEdit(editAppearance(id, "point_size", v))}
      />
      <DecimalField
        field="appearance.point_opacity"
        label="Point opacity (projection pages)"
        value={look.point_opacity}
        {...POINT_LIMITS.opacity}
        refusals={refusals}
        disabled={!connected}
        onCommit={(v) => onEdit(editAppearance(id, "point_opacity", v))}
      />
      <ChoiceField
        field="appearance.color_by"
        label="Colour the points by"
        value={recipe.meta?.main_group ?? ""}
        options={[{ value: "", label: groups.length === 0 ? "Chosen when the file is read" : "The main group" }, ...groups.map((g) => ({ value: g, label: g }))]}
        disabled={!connected || groups.length === 0}
        onCommit={(v) => onEdit({ path: datasetPath(id, "meta", "main_group"), value: v === "" ? null : v })}
      />
      <ChoiceField
        field="appearance.variable_to_compare"
        label="Variable the trajectory page compares"
        value={look.variable_to_compare ?? ""}
        options={named(columns.map((c) => c.name))}
        disabled={!connected || columns.length === 0}
        onCommit={(v) => onEdit(editAppearance(id, "variable_to_compare", v === "" ? null : v))}
      />
      <fieldset class="bld-display-group" data-group="immune_tabs">
        <legend>Immune repertoire pages</legend>
        <small class="bld-hint">The pages that are ticked are shown, when the data set has what they need. None ticked shows every page it can.</small>
        {IMMUNE_TABS.map((tab) => (
          <CheckField
            key={tab}
            field={`appearance.immune_tabs.${tab}`}
            label={tab}
            checked={tabs.includes(tab)}
            disabled={!connected}
            onCommit={(on) => onEdit(editImmuneTabs(id, on ? [...tabs, tab] : tabs.filter((t) => t !== tab)))}
          />
        ))}
      </fieldset>
      {DISPLAY_GROUPS.map((group) => (
        <Group key={group.id} group={group} display={display} id={id} refusals={refusals} connected={connected} onEdit={onEdit} />
      ))}
      {displayCount(recipe) > 0 && (
        <button type="button" data-action="reset-display" disabled={!connected} onClick={() => onEdit(clearDisplay(id))}>
          Put the display choices back to Default
        </button>
      )}
    </details>
  );
}
