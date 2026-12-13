// The recipe in the page (spec 6.5, 6.12). The type comes from
// `inst/cnx/recipe.schema.json` (`npm run gen-types`). The page does not hold a
// recipe of its own: R holds it, and what the page has is the last copy R
// sent. A change is an `Edit`, a path and a value, which goes to R.
import type { Recipe, RecipeDataset, RecipeSource } from "@cnx/protocol";

export type { Recipe, RecipeDataset, RecipeSource };

/** One change of the recipe, as `bld_edit` carries it: a data set is addressed by its id, `value: null` removes the key. */
export interface Edit {
  path: string[];
  value: unknown;
}

export const datasetPath = (id: string, ...keys: string[]): string[] => ["datasets", id, ...keys];

export const editDatasetName = (id: string, name: string): Edit => ({ path: datasetPath(id, "name"), value: name });
export const editOutput = (key: string, value: unknown): Edit => ({ path: ["output", key], value });
/** Say "I know" to a warning: the recipe lists its code and the fact it rests on (spec 6.5.3). */
export function acknowledge(dataset: RecipeDataset, issue: { code: string; fact: string }): Edit {
  const kept = (dataset.acknowledged ?? []).filter((a) => !(a.code === issue.code && a.fact === issue.fact));
  return { path: datasetPath(dataset.id, "acknowledged"), value: [...kept, { code: issue.code, fact: issue.fact }] };
}

export const removeDataset = (id: string): Edit => ({ path: datasetPath(id), value: null });

export function datasetOf(recipe: Recipe, id: string): RecipeDataset | undefined {
  return recipe.datasets.find((d) => d.id === id);
}

const baseName = (path: string): string => path.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? path;

/** Where a data set comes from, in words: what kind of source, and the file name (the whole path is `where.path`). */
export function sourceText(source: RecipeSource): { kind: string; name: string; path: string | null } {
  switch (source.kind) {
    case "file":
      return { kind: "File", name: baseName(source.path), path: source.path };
    case "upload":
      return { kind: "Upload", name: baseName(source.path), path: source.path };
    case "example":
      return { kind: "Example", name: source.id, path: null };
    case "object":
      return { kind: "Object in memory", name: source.id, path: null };
  }
}

/** The pages the app can open on (`output.initial_page` in the recipe schema). */
export const INITIAL_PAGES = [
  "projection",
  "expression",
  "linked_views",
  "spatial",
  "trajectory",
  "immune",
  "hla",
  "trekker",
  "markers",
  "most_expressed",
  "pathways",
  "extra",
  "data_info",
  "groups",
  "gene_id_conversion",
  "color_management",
  "about",
] as const;

/** The output options as the output bar shows them: what the recipe says, and the default where it says nothing. */
export interface OutputView {
  name: string | null;
  kind: "app" | "datasets";
  dir: string | null;
  datasets: number;
  initialDataset: string | null;
  initialPage: string | null;
  welcome: string;
  uploadUi: boolean;
  login: boolean;
  loginTimeout: number | null;
  /** Where the built app listens; `null` leaves it to the app (the local host, a free port). */
  host: string | null;
  port: number | null;
  /** The largest file a visitor may upload, in MB; only used when `uploadUi` is on. */
  maxUploadMb: number | null;
}

export function outputOf(recipe: Recipe): OutputView {
  const o = recipe.output;
  return {
    name: o.name ?? null,
    kind: o.kind ?? "app",
    dir: o.dir ?? null,
    datasets: recipe.datasets.length,
    initialDataset: o.initial_dataset ?? null,
    initialPage: o.initial_page ?? null,
    welcome: o.welcome ?? "",
    uploadUi: o.upload_ui ?? false,
    login: o.login ?? false,
    loginTimeout: o.login_timeout_minutes ?? null,
    host: o.host ?? null,
    port: o.port ?? null,
    maxUploadMb: o.max_upload_mb ?? null,
  };
}
