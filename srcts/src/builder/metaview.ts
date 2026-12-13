// What the metadata page is made from (spec 6.5.1, 6.5.2, B-11): the file R
// writes for the staged data set (its columns, the levels of the ones that can
// be groups, the defaults, the colours of each palette), the recipe's choices
// on top of it, and the edits a control makes. Nothing is stored here: the
// choice is the recipe where it says something and R's default where it does
// not, worked out again from both whenever either changes.
import type { Edit, RecipeDataset } from "./recipe";
import { datasetPath } from "./recipe";

export type Palette = "dataset" | "cerebro" | "distinct" | "hue" | "okabe_ito";
export const PALETTES: readonly Palette[] = ["dataset", "cerebro", "distinct", "hue", "okabe_ito"];

/** The colour of a level that stands for missing values: it is not chosen (spec 4.5). */
export const NA_COLOR = "#898989";

export interface MetaLevels {
  names: string[];
  counts: number[];
  /** The data set's own colour of each level, `null` for a level without one. */
  colors: Array<string | null>;
  /** The place of the level of missing values, if there is one. */
  na: number | null;
}

export interface MetaColumn {
  name: string;
  kind: "categorical" | "numeric";
  /** It can be a grouping column; `why` says why not otherwise. */
  group: boolean;
  why: string | null;
  n_levels: number | null;
  /** Only for the columns that can be groups. */
  levels: MetaLevels | null;
}

export interface MetaView {
  n_cells: number;
  columns: MetaColumn[];
  defaults: { groups: string[]; main_group: string | null; palette: Palette; roles: { nUMI: string | null; nGene: string | null; cell_cycle: string[] } };
  /** What each role can be. */
  options: { nUMI: string[]; nGene: string[]; sample: string[]; cell_cycle: string[] };
  /** The colours of each palette, the first `k` for `k` levels; `hue` has its own for each number of levels. */
  palettes: { cerebro: string[]; distinct: string[]; okabe_ito: string[]; hue: Record<string, string[]> };
  /** Some column that can be a group has colours of its own: the palette `dataset` is offered. */
  own_colors: boolean;
  /** What the reading left out, in words. */
  left_out: string[];
}

export class MetaError extends Error {
  override name = "MetaError";
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

function obj(v: unknown, where: string): Obj {
  if (!isObj(v)) throw new MetaError(`${where} is not an object`);
  return v;
}
function text(o: Obj, key: string, where: string): string {
  const v = o[key];
  if (typeof v !== "string") throw new MetaError(`${where}.${key} is missing or not text`);
  return v;
}
function textOrNull(o: Obj, key: string, where: string): string | null {
  const v = o[key];
  if (v === null) return null;
  if (typeof v !== "string") throw new MetaError(`${where}.${key} is missing or not text`);
  return v;
}
function numOrNull(o: Obj, key: string, where: string): number | null {
  const v = o[key];
  if (v === null) return null;
  if (typeof v !== "number" || !Number.isFinite(v)) throw new MetaError(`${where}.${key} is missing or not a number`);
  return v;
}
function list(o: Obj, key: string, where: string): unknown[] {
  const v = o[key];
  if (!Array.isArray(v)) throw new MetaError(`${where}.${key} is missing or not a list`);
  return v;
}
function texts(o: Obj, key: string, where: string): string[] {
  const v = list(o, key, where);
  if (!v.every((x) => typeof x === "string")) throw new MetaError(`${where}.${key} is not a list of text`);
  return v as string[];
}

function parseLevels(x: unknown, where: string): MetaLevels {
  const o = obj(x, where);
  const names = texts(o, "names", where);
  const counts = list(o, "counts", where);
  const colors = list(o, "colors", where);
  if (counts.length !== names.length || colors.length !== names.length) throw new MetaError(`${where} has lists of different lengths`);
  if (!counts.every((c) => typeof c === "number")) throw new MetaError(`${where}.counts is not a list of numbers`);
  if (!colors.every((c) => c === null || typeof c === "string")) throw new MetaError(`${where}.colors is not a list of colours`);
  return { names, counts: counts as number[], colors: colors as Array<string | null>, na: numOrNull(o, "na", where) };
}

function parseColumn(x: unknown, i: number): MetaColumn {
  const where = `meta.columns[${i}]`;
  const o = obj(x, where);
  const kind = text(o, "kind", where);
  if (kind !== "categorical" && kind !== "numeric") throw new MetaError(`${where}.kind is ${kind}`);
  if (typeof o.group !== "boolean") throw new MetaError(`${where}.group is missing or not true or false`);
  return {
    name: text(o, "name", where),
    kind,
    group: o.group,
    why: textOrNull(o, "why", where),
    n_levels: numOrNull(o, "n_levels", where),
    levels: o.levels === null ? null : parseLevels(o.levels, `${where}.levels`),
  };
}

/** The file R wrote; anything that does not have the shape is an error that says where. */
export function parseMetaView(x: unknown): MetaView {
  const o = obj(x, "meta");
  const defaults = obj(o.defaults, "meta.defaults");
  const roles = obj(defaults.roles, "meta.defaults.roles");
  const options = obj(o.options, "meta.options");
  const palettes = obj(o.palettes, "meta.palettes");
  const palette = text(defaults, "palette", "meta.defaults");
  if (!(PALETTES as readonly string[]).includes(palette)) throw new MetaError(`meta.defaults.palette is ${palette}`);
  const hue = obj(palettes.hue, "meta.palettes.hue");
  const hues: Record<string, string[]> = {};
  for (const k of Object.keys(hue)) hues[k] = texts(hue, k, "meta.palettes.hue");
  if (typeof o.own_colors !== "boolean") throw new MetaError("meta.own_colors is missing or not true or false");
  return {
    n_cells: numOrNull(o, "n_cells", "meta") ?? 0,
    columns: list(o, "columns", "meta").map(parseColumn),
    defaults: {
      groups: texts(defaults, "groups", "meta.defaults"),
      main_group: textOrNull(defaults, "main_group", "meta.defaults"),
      palette: palette as Palette,
      roles: { nUMI: textOrNull(roles, "nUMI", "meta.defaults.roles"), nGene: textOrNull(roles, "nGene", "meta.defaults.roles"), cell_cycle: texts(roles, "cell_cycle", "meta.defaults.roles") },
    },
    options: { nUMI: texts(options, "nUMI", "meta.options"), nGene: texts(options, "nGene", "meta.options"), sample: texts(options, "sample", "meta.options"), cell_cycle: texts(options, "cell_cycle", "meta.options") },
    palettes: { cerebro: texts(palettes, "cerebro", "meta.palettes"), distinct: texts(palettes, "distinct", "meta.palettes"), okabe_ito: texts(palettes, "okabe_ito", "meta.palettes"), hue: hues },
    own_colors: o.own_colors,
    left_out: texts(o, "left_out", "meta"),
  };
}

// -- the choice -------------------------------------------------------------------

/** What the metadata of a data set is to be: the recipe where it says, R's default where it does not. */
export interface MetaChoice {
  groups: string[];
  main: string | null;
  palette: Palette;
  exclude: string[];
  rename: Record<string, string>;
  roles: { nUMI: string | null; nGene: string | null; sample: string | null; cell_cycle: string[] };
  colors: Record<string, Record<string, string>>;
  /** The order the user gave to the levels of a column, by column. */
  levelOrder: Record<string, string[]>;
}

export function choiceOf(recipe: RecipeDataset | undefined, view: MetaView): MetaChoice {
  const m = recipe?.meta ?? {};
  const groups = m.groups !== undefined ? [...m.groups] : view.defaults.groups;
  return {
    groups,
    // groups the user chose make the first of them the main group, as R does when it fills in what is left
    main: m.main_group ?? (m.groups !== undefined ? (groups[0] ?? null) : view.defaults.main_group),
    palette: m.palette ?? view.defaults.palette,
    exclude: m.exclude ?? [],
    rename: m.rename ?? {},
    roles: {
      nUMI: m.roles?.nUMI ?? view.defaults.roles.nUMI,
      nGene: m.roles?.nGene ?? view.defaults.roles.nGene,
      sample: m.roles?.sample ?? null,
      cell_cycle: m.roles?.cell_cycle ?? view.defaults.roles.cell_cycle,
    },
    colors: m.colors ?? {},
    levelOrder: m.level_order ?? {},
  };
}

/** The name a column has in the data set. */
export const finalName = (choice: MetaChoice, name: string): string => choice.rename[name] ?? name;

/** Why a column cannot be left out: where it is used; `null` when it can. */
export function usedAs(choice: MetaChoice, name: string): string | null {
  if (choice.groups.includes(name)) return "a grouping column";
  if (choice.main === name) return "the main group";
  const r = choice.roles;
  if (r.nUMI === name) return "the UMI column";
  if (r.nGene === name) return "the gene count column";
  if (r.sample === name) return "the sample column";
  if (r.cell_cycle.includes(name)) return "a cell cycle column";
  return null;
}

// -- the order of the levels -----------------------------------------------------

/** The levels of a column in the order the data set will have them: the user's, with any level it does not name after them in the file's order. The level of missing values is not in it; it stays last. */
export function orderedLevels(choice: MetaChoice, column: MetaColumn): string[] {
  const levels = column.levels;
  if (levels === null) return [];
  const own = levels.names.filter((_, i) => i !== levels.na);
  const mine = choice.levelOrder[column.name];
  if (mine === undefined) return own;
  const named = mine.filter((n) => own.includes(n));
  return [...named, ...own.filter((n) => !named.includes(n))];
}

/** A new order for the levels of a column; the order the file has takes the user's away. */
export function editLevelOrder(id: string, column: MetaColumn, order: readonly string[]): Edit {
  const own = (column.levels?.names ?? []).filter((_, i) => i !== column.levels?.na);
  const same = order.length === own.length && order.every((n, i) => n === own[i]);
  return { path: metaPath(id, "level_order", column.name), value: same ? null : [...order] };
}

/** One level one place earlier or later. `null` at the ends. */
export function editLevelMove(id: string, choice: MetaChoice, column: MetaColumn, level: string, by: -1 | 1): Edit | null {
  const order = orderedLevels(choice, column);
  const from = order.indexOf(level);
  const to = from + by;
  if (from < 0 || to < 0 || to >= order.length) return null;
  const next = [...order];
  next.splice(from, 1);
  next.splice(to, 0, level);
  return editLevelOrder(id, column, next);
}

// -- colours ----------------------------------------------------------------------

/** The colour each level of a column gets from the palette alone: the data set's own for `dataset`, else the first of the palette's colours, the level of missing values aside. */
export function paletteColors(view: MetaView, palette: Palette, levels: MetaLevels): string[] {
  const used = levels.names.length - (levels.na === null ? 0 : 1);
  const own = palette === "dataset";
  const seq = palette === "hue" ? (view.palettes.hue[String(used)] ?? []) : view.palettes[own ? "cerebro" : palette];
  let at = 0;
  return levels.names.map((_, i) => {
    if (i === levels.na) return NA_COLOR;
    const k = at++;
    return (own ? levels.colors[i] : null) ?? seq[k] ?? NA_COLOR;
  });
}

/** The colour of each level the data set will have: the palette's, with the ones the user chose over it. */
export function levelColors(view: MetaView, choice: MetaChoice, column: MetaColumn): string[] {
  const levels = column.levels;
  if (levels === null) return [];
  const mine = choice.colors[column.name] ?? {};
  return paletteColors(view, choice.palette, levels).map((c, i) => (i === levels.na ? c : (mine[levels.names[i] as string] ?? c)));
}

/** The preview's colours for the column that colours it: by level name. */
export function previewColors(view: MetaView, choice: MetaChoice, column: string): Record<string, string> | null {
  const c = view.columns.find((x) => x.name === column);
  if (c === undefined || c.levels === null) return null;
  const colors = levelColors(view, choice, c);
  return Object.fromEntries(c.levels.names.map((n, i) => [n, colors[i] as string]));
}

// -- the edits --------------------------------------------------------------------

const HEX = /^#[0-9a-fA-F]{6}$/;

type MetaOf = NonNullable<RecipeDataset["meta"]>;
const metaPath = (id: string, ...keys: string[]): string[] => datasetPath(id, "meta", ...keys);
const orNone = <T>(list: readonly T[]): T[] | null => (list.length === 0 ? null : [...list]);

/** The whole of `meta` in one change, for the choices that must not be seen half made (a group that is the main group cannot leave first). */
export const editMeta = (id: string, meta: MetaOf): Edit => ({ path: datasetPath(id, "meta"), value: Object.keys(meta).length === 0 ? null : meta });

/** Take a column into the grouping columns or out of them; leaving the main group chooses another. `null` when it would leave none. */
export function editGroup(id: string, recipe: RecipeDataset | undefined, choice: MetaChoice, column: string, on: boolean): Edit | null {
  const groups = on ? [...choice.groups.filter((g) => g !== column), column] : choice.groups.filter((g) => g !== column);
  if (groups.length === 0) return null;
  const main = choice.main !== null && groups.includes(choice.main) ? choice.main : (groups[0] as string);
  return editMeta(id, { ...(recipe?.meta ?? {}), groups: groups as [string, ...string[]], main_group: main });
}

export const editMainGroup = (id: string, column: string): Edit => ({ path: metaPath(id, "main_group"), value: column });
export const editPalette = (id: string, palette: Palette): Edit => ({ path: metaPath(id, "palette"), value: palette });
export const editExclude = (id: string, choice: MetaChoice, column: string, out: boolean): Edit => ({
  path: metaPath(id, "exclude"),
  value: orNone(out ? [...choice.exclude.filter((c) => c !== column), column] : choice.exclude.filter((c) => c !== column)),
});
/** A new name for a column; the name it has, or none, takes the rename away. */
export const editRename = (id: string, column: string, name: string): Edit => ({ path: metaPath(id, "rename", column), value: name.trim() === "" || name === column ? null : name });
export const editRole = (id: string, role: "nUMI" | "nGene" | "sample", column: string | null): Edit => ({ path: metaPath(id, "roles", role), value: column });
export const editCellCycle = (id: string, choice: MetaChoice, column: string, on: boolean): Edit => ({
  path: metaPath(id, "roles", "cell_cycle"),
  value: on ? [...choice.roles.cell_cycle.filter((c) => c !== column), column] : choice.roles.cell_cycle.filter((c) => c !== column),
});

/** A colour for one level; the recipe keeps it as `#RRGGBB` in capitals. `null` gives the level the palette's colour again. */
export function editColor(id: string, column: string, level: string, color: string | null): Edit | null {
  if (color !== null && !HEX.test(color)) return null;
  return { path: metaPath(id, "colors", column, level), value: color === null ? null : color.toUpperCase() };
}
