// What the Expression panel changes in the recipe (spec 6.5.1, 6.6; B-10): the
// assay and the layer the expression matrix is read from, how the genes are
// written, and the species. Each function returns the `Edit` that goes to R;
// R validates it and sends the recipe back. Nothing is kept here.
import type { BldAssay } from "@cnx/bridge";
import type { Edit, RecipeDataset } from "./recipe";
import { datasetPath } from "./recipe";

export type Organism = "hg" | "mm" | "other";

/** The species as they are offered, with the word the page uses for each. */
export const ORGANISMS: ReadonlyArray<{ value: Organism; label: string }> = [
  { value: "hg", label: "Human (hg)" },
  { value: "mm", label: "Mouse (mm)" },
  { value: "other", label: "Other" },
];

/** How the genes are written in the matrix; `name` when the recipe says nothing (spec 6.6.5). */
export const NOMENCLATURES: ReadonlyArray<{ value: "name" | "id"; label: string }> = [
  { value: "name", label: "Gene names" },
  { value: "id", label: "Ensembl gene identifiers" },
];

/** Change the layer of the assay that is chosen. */
export const editLayer = (id: string, layer: string): Edit => ({ path: datasetPath(id, "expression", "layer"), value: layer });

/**
 * Choose another assay. The layer goes with it in the same edit: the one that is
 * set stays when the new assay has it, otherwise the new assay's own default is
 * set, so the recipe never names a layer the assay does not have.
 */
export function editAssay(dataset: RecipeDataset, assay: BldAssay): Edit {
  const now = dataset.expression ?? {};
  const layer = now.layer !== undefined && assay.layers.includes(now.layer) ? now.layer : assay.default_layer;
  return { path: datasetPath(dataset.id, "expression"), value: { ...now, assay: assay.name, layer } };
}

export const editNomenclature = (id: string, value: "name" | "id"): Edit => ({ path: datasetPath(id, "expression", "nomenclature"), value });

/** The species the user chose; `null` hands the choice back to the engine, which takes what the gene names say. */
export const editOrganism = (id: string, value: Organism | null): Edit => ({ path: datasetPath(id, "organism"), value });

/** The analyses that cannot run without the species (spec 6.5.3: mitochondrial and ribosomal share, pathways), by the words the page uses. */
export function organismAnalyses(dataset: RecipeDataset): string[] {
  const a = dataset.analyses ?? {};
  const out: string[] = [];
  if (a.percent_mt_ribo === true) out.push("the share of mitochondrial and ribosomal genes");
  if (a.pathways === true) out.push("the enriched pathways");
  return out;
}
