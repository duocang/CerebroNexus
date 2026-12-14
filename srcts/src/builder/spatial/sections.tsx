import type { VNode } from "preact";
import type { Manifest } from "@cnx/protocol";
import { editInclude, isLeftOut } from "../attachedit";
import { datasetPath, type RecipeDataset, type Edit } from "../recipe";
import { VirtualList } from "../virtuallist";

type Source = NonNullable<Manifest["spatial"]>;
type Props = { source: Source; recipe: RecipeDataset; columns: string[]; errors: string[]; edit: (edit: Edit) => void };

export function sectionEdit(recipe: RecipeDataset, names: string[], name: string, checked: boolean): Edit {
  const selected = new Set(recipe.spatial?.sections ?? names);
  if (checked) selected.add(name);
  else selected.delete(name);
  const kept = names.filter((n) => selected.has(n));
  if (!kept.length) return editInclude(recipe, "spatial", false);
  return { path: datasetPath(recipe.id, "spatial", "sections"), value: kept.length === names.length ? null : kept };
}

export function Sections({ source, recipe, columns, errors, edit }: Props): VNode {
  const off = isLeftOut(recipe, "spatial");
  const names = source.sections.map((s) => s.name);
  const selected = new Set(recipe.spatial?.sections ?? names);
  const column = (key: "sample_column" | "roi_column", title: string): VNode => {
    const current = recipe.spatial?.[key];
    return (
      <label class="bld-field">
        <span class="bld-field-label">{title}</span>
        <select
          aria-label={title}
          value={current ?? ""}
          disabled={off}
          onChange={(e) => edit({ path: datasetPath(recipe.id, "spatial", key), value: e.currentTarget.value || null })}
        >
          <option value="">{source[key] ? "From source (" + source[key] + ")" : "None"}</option>
          {current && !columns.includes(current) && <option value={current}>{current} (unavailable)</option>}
          {columns.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </label>
    );
  };
  return (
    <details class="bld-panel">
      <summary>
        Spatial sections ({off ? 0 : names.filter((n) => selected.has(n)).length} of {names.length})
      </summary>
      <label>
        <input type="checkbox" checked={!off} onChange={(e) => edit(editInclude(recipe, "spatial", e.currentTarget.checked))} />
        Include spatial data
      </label>
      {errors.map((error) => (
        <p role="alert" key={error}>
          {error}
        </p>
      ))}
      <div class="bld-panel-fields">
        {column("sample_column", "Sample column")}
        {column("roi_column", "ROI column")}
      </div>
      <button
        type="button"
        disabled={off || !recipe.spatial?.sections}
        onClick={() => edit({ path: datasetPath(recipe.id, "spatial", "sections"), value: null })}
      >
        Include all sections
      </button>
      <VirtualList
        label="Sections to include"
        field="spatial.sections"
        count={names.length}
        rowHeight={42}
        height={Math.min(7, names.length) * 42}
        rowKey={(i) => names[i] ?? String(i)}
        row={(i) => {
          const item = source.sections[i];
          if (!item) return <></>;
          return (
            <label title={item.name}>
              <input
                type="checkbox"
                disabled={off}
                checked={!off && selected.has(item.name)}
                onChange={(e) => edit(sectionEdit(recipe, names, item.name, e.currentTarget.checked))}
              />
              {item.name} · {item.n.toLocaleString("en-US")} cells
            </label>
          );
        }}
      />
    </details>
  );
}
