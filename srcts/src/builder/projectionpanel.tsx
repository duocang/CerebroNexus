// The projections of the data set that is open (B-12, spec 6.5.1, 6.11): which
// ones the data set keeps and which one is shown first. The list is the file's
// own (`dataset.reductions`, known from the head); what is kept and the default
// are the recipe's. They are offered once the recipe holds its defaults (the
// expression matrix is written, `dataset.detected`), because the default
// projection and the left-out PCA are put there then, and a choice made before
// would be a choice made on a state the engine is about to replace.
import type { VNode } from "preact";
import type { BldDataset } from "@cnx/bridge";
import type { Edit, RecipeDataset } from "./recipe";
import { editDefault, editInclude, excluded, isShowable } from "./projections";

export interface ProjectionPanelProps {
  dataset: BldDataset;
  recipe: RecipeDataset;
  connected: boolean;
  onEdit(edit: Edit): void;
}

export function ProjectionPanel({ dataset, recipe, connected, onEdit }: ProjectionPanelProps): VNode | null {
  const reductions = dataset.reductions;
  if (reductions === null || reductions.length === 0) return null;
  const open = connected && dataset.detected !== null;
  const out = new Set(excluded(recipe));
  const first = recipe.projections?.default ?? null;
  return (
    <section class="bld-panel" aria-label="Projections" data-field="projections" tabIndex={-1}>
      <h3>
        Projections <small data-field="projections.count">{reductions.length}</small>
      </h3>
      {dataset.detected === null && (
        <p class="bld-hint" data-field="projections.waiting">
          Which projections stay, and which one is shown first, is chosen when the expression matrix is written.
        </p>
      )}
      <ul class="bld-projections" data-list="reductions" role="group" aria-label="Projections" data-field="projections.default" tabIndex={-1}>
        {reductions.map((r) => {
          const showable = isShowable(r);
          const included = showable && !out.has(r.name);
          return (
            <li key={r.name} data-reduction={r.name} data-included={included ? "true" : "false"}>
              <label class="bld-check">
                <input
                  type="checkbox"
                  data-action="projection-include"
                  data-projection={r.name}
                  checked={included}
                  disabled={!open || !showable}
                  onChange={(e) => onEdit(editInclude(recipe, reductions, r.name, (e.currentTarget as HTMLInputElement).checked))}
                />
                <span>{r.name}</span>
              </label>{" "}
              <small>{r.dims} dimensions</small>
              {showable ? (
                <label class="bld-check">
                  <input
                    type="radio"
                    name={`default-projection-${recipe.id}`}
                    data-action="projection-default"
                    data-projection={r.name}
                    checked={included && first === r.name}
                    disabled={!open || !included}
                    onChange={() => onEdit(editDefault(recipe.id, r.name))}
                  />
                  <span>Shown first</span>
                </label>
              ) : (
                <small class="bld-hint" data-field="projections.reason">
                  The Viewer shows two or three dimensions; this one is not put into the data set.
                </small>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
