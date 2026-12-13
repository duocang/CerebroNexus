// The expression source and the species of the data set that is open (B-10,
// spec 6.6, 6.11): which assay and layer the matrix is read from, how its genes
// are written, and the species. A change is an edit of the recipe; the page
// shows what R holds. The choices come from the file's head (`dataset.assays`)
// and from what the gene names say (`dataset.detected`), both sent by R.
import type { VNode } from "preact";
import type { BldDataset } from "@cnx/bridge";
import { ChoiceField } from "./fields";
import type { Organism } from "./expression";
import { NOMENCLATURES, ORGANISMS, editAssay, editLayer, editNomenclature, editOrganism, organismAnalyses } from "./expression";
import type { Edit, RecipeDataset } from "./recipe";

export interface ExpressionPanelProps {
  dataset: BldDataset;
  recipe: RecipeDataset;
  connected: boolean;
  onEdit(edit: Edit): void;
}

const NOT_IN_FILE = " (not in the file)";

/** The options of a choice: the file's own; the value the recipe holds when the file does not have it, so the page never shows a value other than R's; and an empty one while the recipe holds none yet. */
function optionsOf(values: readonly string[], held: string): Array<{ value: string; label: string }> {
  const out = values.map((v) => ({ value: v, label: v }));
  if (held === "") out.unshift({ value: "", label: "" });
  else if (!values.includes(held)) out.push({ value: held, label: held + NOT_IN_FILE });
  return out;
}

export function ExpressionPanel({ dataset, recipe, connected, onEdit }: ExpressionPanelProps): VNode | null {
  const assays = dataset.assays;
  if (assays === null) return null;
  const assay = recipe.expression?.assay ?? "";
  const layer = recipe.expression?.layer ?? "";
  const chosen = assays.find((a) => a.name === assay);
  const layers = chosen?.layers ?? [];
  // the species is a default that needs the values; it is offered when they are written
  const species = dataset.values === "ready";
  return (
    <section class="bld-panel" aria-label="Expression" data-field="expression" tabIndex={-1}>
      <h3>Expression</h3>
      <div class="bld-panel-fields">
        <ChoiceField
          field="expression.assay"
          label="Assay"
          value={assay}
          options={optionsOf(assays.map((a) => a.name), assay)}
          disabled={!connected}
          onCommit={(name) => {
            const next = assays.find((a) => a.name === name);
            if (next !== undefined) onEdit(editAssay(recipe, next));
          }}
        />
        <ChoiceField
          field="expression.layer"
          label="Layer"
          value={layer}
          options={optionsOf(layers, layer)}
          disabled={!connected || chosen === undefined}
          onCommit={(name) => onEdit(editLayer(recipe.id, name))}
        />
        <ChoiceField
          field="expression.nomenclature"
          label="Genes are written as"
          value={recipe.expression?.nomenclature ?? "name"}
          options={NOMENCLATURES.map((n) => ({ value: n.value, label: n.label }))}
          disabled={!connected}
          onCommit={(value) => onEdit(editNomenclature(recipe.id, value === "id" ? "id" : "name"))}
        />
        {dataset.detected !== null && dataset.detected.nomenclature !== (recipe.expression?.nomenclature ?? "name") && (
          <p class="bld-hint" data-field="expression.nomenclature.hint">
            The gene names look like {dataset.detected.nomenclature === "id" ? "Ensembl gene identifiers" : "gene names"}.
          </p>
        )}
        {species && <OrganismField dataset={dataset} recipe={recipe} connected={connected} onEdit={onEdit} />}
      </div>
    </section>
  );
}

const organismText = (o: Organism | null): string => (o === null ? "" : (ORGANISMS.find((x) => x.value === o)?.label ?? o));

/** The species: the one the recipe holds, with what the gene names say beside it. It is required only for an analysis that needs it, and then it must be human or mouse. */
function OrganismField({ dataset, recipe, connected, onEdit }: ExpressionPanelProps): VNode {
  const held = recipe.organism ?? "";
  const needed = organismAnalyses(recipe);
  const said = dataset.detected?.organism ?? null;
  const known = dataset.detected !== null;
  let note: string;
  if (!known && held === "") note = "The species is recognised from the gene names when the expression matrix is written.";
  else if (held !== "" && held === said) note = "Recognised from the gene names.";
  else if (said !== null) note = `The gene names say ${organismText(said)}.`;
  else if (known) note = "The gene names do not tell the species.";
  else note = "";
  return (
    <div class="bld-organism" data-required={needed.length > 0 ? "true" : "false"}>
      <ChoiceField
        field="organism"
        label={needed.length > 0 ? "Species (needed for " + needed.join(" and ") + ")" : "Species"}
        value={held}
        options={[{ value: "", label: "Recognise from the gene names" }, ...ORGANISMS.map((o) => ({ value: o.value, label: o.label }))]}
        disabled={!connected}
        onCommit={(value) => onEdit(editOrganism(recipe.id, value === "" ? null : (value as Organism)))}
      />
      {note !== "" && (
        <p class="bld-hint" data-field="organism.note">
          {note}
        </p>
      )}
    </div>
  );
}
