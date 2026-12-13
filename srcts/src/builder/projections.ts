// What the Projections panel changes in the recipe (spec 6.5.1; B-12): which
// projections are left out and which one is shown first. The recipe records the
// ones left out (`projections.exclude`) and the default (`projections.default`),
// nothing else; every function returns the `Edit` that goes to R.
import type { BldReduction } from "@cnx/bridge";
import type { Edit, RecipeDataset } from "./recipe";
import { datasetPath } from "./recipe";

/** A projection the Viewer can show has two or three dimensions; the others are not written into the data set (spec 6.6.2). */
export const isShowable = (r: BldReduction): boolean => r.dims === 2 || r.dims === 3;

/** The names the recipe leaves out. */
export const excluded = (dataset: RecipeDataset): string[] => [...(dataset.projections?.exclude ?? [])];

/** The projections that stay: showable and not left out, in the order of the file. */
export function kept(dataset: RecipeDataset, reductions: readonly BldReduction[]): string[] {
  const out = new Set(excluded(dataset));
  return reductions.filter((r) => isShowable(r) && !out.has(r.name)).map((r) => r.name);
}

/**
 * Leave a projection out or take it back in. One edit holds the whole
 * `projections` object, so the list and the default change together: a default
 * that is left out is dropped (the engine picks the next one by its rule) and
 * the recipe is never, even for a moment, one whose default is not kept.
 * `reductions` is the file's list, for the order.
 */
export function editInclude(dataset: RecipeDataset, reductions: readonly BldReduction[], name: string, include: boolean): Edit {
  const now = dataset.projections ?? {};
  const out = new Set(excluded(dataset));
  if (include) out.delete(name);
  else out.add(name);
  // the file's order first, then anything the recipe names that the file does not list
  const order = reductions.map((r) => r.name);
  const exclude = [...order.filter((n) => out.has(n)), ...[...out].filter((n) => !order.includes(n))];
  const next: NonNullable<RecipeDataset["projections"]> = { ...now, exclude };
  if (!include && now.default === name) delete next.default;
  const linked = (now.linked ?? []).filter((n) => !out.has(n));
  if (linked.length > 0) next.linked = linked as [string, ...string[]];
  else delete next.linked;
  return { path: datasetPath(dataset.id, "projections"), value: next };
}

/** The projection that is shown first. */
export const editDefault = (id: string, name: string): Edit => ({ path: datasetPath(id, "projections", "default"), value: name });
