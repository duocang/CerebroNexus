// What R tells the Builder's page of the content of a data set and of the files
// attached to it (spec 6.11, 6.12.1), beside the recipe: the facts that come
// from reading the source and the files, which the recipe must not hold (spec
// 6.5). The page shows them and never keeps them; a change is an edit of the
// recipe.
import { BridgeError } from "./bridge";

/** A trajectory the source brought. `supported`: the Trajectory page draws this method. */
export interface BldTrajectory {
  method: string;
  name: string;
  supported: boolean;
}

/** What the source brought of the special content, from its `ingest` result. */
export interface BldContent {
  trajectories: BldTrajectory[];
  /** The immune repertoire of the source: its samples and receptor types; `null` when it has none. */
  immune: { samples: string[]; receptors: string[] } | null;
  /** HLA typing of the source: whether the motif network could be made, and whether the typing is kept as a table. */
  hla: { network: boolean; typing: boolean } | null;
  trekker: { nuclei: number } | null;
  /** The tables the source brought, by kind and key. */
  tables: Array<{ kind: string; key: string }>;
  /** Whether the source has gene lists. */
  gene_lists: boolean;
  /** The levels of each category column that can group (at most 100 of them). */
  levels: Record<string, string[]>;
  /** What `ingest` could not take from the source, in its own words ("Trekker: ..."). */
  left_out: string[];
}

/** What the `attach` step made of the attachments. */
export interface BldAttached {
  tables: Array<{ name: string; file: string; rows: number; columns: number }>;
  markers: { method: string; group: string; rows: number; levels: string[] } | null;
  immune: { samples: string[] } | null;
  hla: { network: boolean; typing: boolean } | null;
  notes: string[];
}

/** The head of a table the recipe attaches: the sheets of the workbook (one without a name for a text table) and the columns of each; `error` when it cannot be read. */
export interface BldFile {
  path: string;
  error: string | null;
  sheets: Array<{ name: string | null; columns: string[] }>;
}

type Obj = Record<string, unknown>;

const isObject = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function need<T>(o: Obj, key: string, ok: (x: unknown) => x is T, where: string): T {
  const v = o[key];
  if (!ok(v)) throw new BridgeError(`${where}.${key} is missing or of the wrong kind`);
  return v;
}

function object(x: unknown, where: string): Obj {
  if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
  return x;
}

function list<T>(x: unknown, where: string, one: (o: Obj, w: string) => T): T[] {
  if (!Array.isArray(x)) throw new BridgeError(`${where} is not a list`);
  return x.map((e, i) => one(object(e, `${where}[${i}]`), `${where}[${i}]`));
}

function texts(x: unknown, where: string): string[] {
  if (!Array.isArray(x) || !x.every(isText)) throw new BridgeError(`${where} is not a list of texts`);
  return x;
}

function orNull<T>(x: unknown, parse: (o: Obj) => T, where: string): T | null {
  if (x === null || x === undefined) return null;
  return parse(object(x, where));
}

export function parseContent(x: unknown, where: string): BldContent | null {
  if (x === null || x === undefined) return null;
  const o = object(x, where);
  const levels = object(o.levels, `${where}.levels`);
  return {
    trajectories: list(o.trajectories, `${where}.trajectories`, (t, w) => ({ method: need(t, "method", isText, w), name: need(t, "name", isText, w), supported: need(t, "supported", isBool, w) })),
    immune: orNull(o.immune, (i) => ({ samples: texts(i.samples, `${where}.immune.samples`), receptors: texts(i.receptors, `${where}.immune.receptors`) }), `${where}.immune`),
    hla: orNull(o.hla, (h) => ({ network: need(h, "network", isBool, `${where}.hla`), typing: need(h, "typing", isBool, `${where}.hla`) }), `${where}.hla`),
    trekker: orNull(o.trekker, (t) => ({ nuclei: need(t, "nuclei", isNumber, `${where}.trekker`) }), `${where}.trekker`),
    tables: list(o.tables, `${where}.tables`, (t, w) => ({ kind: need(t, "kind", isText, w), key: need(t, "key", isText, w) })),
    gene_lists: need(o, "gene_lists", isBool, where),
    levels: Object.fromEntries(Object.entries(levels).map(([name, values]) => [name, texts(values, `${where}.levels.${name}`)])),
    left_out: texts(o.left_out, `${where}.left_out`),
  };
}

export function parseAttached(x: unknown, where: string): BldAttached | null {
  if (x === null || x === undefined) return null;
  const o = object(x, where);
  return {
    tables: list(o.tables, `${where}.tables`, (t, w) => ({ name: need(t, "name", isText, w), file: need(t, "file", isText, w), rows: need(t, "rows", isNumber, w), columns: need(t, "columns", isNumber, w) })),
    markers: orNull(o.markers, (m) => ({ method: need(m, "method", isText, `${where}.markers`), group: need(m, "group", isText, `${where}.markers`), rows: need(m, "rows", isNumber, `${where}.markers`), levels: texts(m.levels, `${where}.markers.levels`) }), `${where}.markers`),
    immune: orNull(o.immune, (i) => ({ samples: texts(i.samples, `${where}.immune.samples`) }), `${where}.immune`),
    hla: orNull(o.hla, (h) => ({ network: need(h, "network", isBool, `${where}.hla`), typing: need(h, "typing", isBool, `${where}.hla`) }), `${where}.hla`),
    notes: texts(o.notes, `${where}.notes`),
  };
}

export function parseFiles(x: unknown, where: string): BldFile[] {
  return list(x, where, (f, w) => ({
    path: need(f, "path", isText, w),
    error: f.error === null || f.error === undefined ? null : need(f, "error", isText, w),
    sheets: list(f.sheets, `${w}.sheets`, (s, sw) => ({ name: s.name === null || s.name === undefined ? null : need(s, "name", isText, sw), columns: texts(s.columns, `${sw}.columns`) })),
  }));
}
