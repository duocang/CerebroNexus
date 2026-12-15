// The messages between the Builder's page and R (spec 6.12.1), and nothing
// else. The page sends each change as `bld_edit` and each request as
// `bld_action` (JSON text in one input each); R answers with `bld_state` and
// `bld_jobs`. The page keeps no copy of its own: what it shows is the last
// state R sent.
import type { Manifest, Recipe } from "@cnx/protocol";
import { BridgeError } from "./bridge";
import type { ShinyPort } from "./bridge";
import { uploadFile } from "./bldupload";
import { parseAttached, parseContent, parseFiles } from "./bldcontent";
import type { BldAttached, BldContent, BldFile } from "./bldcontent";

/** What a data set shows in the data set bar (spec 6.11). */
export type DatasetStatus = "queued" | "probing" | "configurable" | "ready" | "blocked" | "failed" | "changed" | "relink";
export const DATASET_STATUSES: readonly DatasetStatus[] = ["queued", "probing", "configurable", "ready", "blocked", "failed", "changed", "relink"];

/** A metadata column as the file's head says it: its name and the class R found (`character`, `factor`, `numeric`, ...). */
export interface BldColumn {
  name: string;
  type: string;
}

/** A projection as the file's head says it: its name and how many dimensions it has. */
export interface BldReduction {
  name: string;
  dims: number;
}

/** An assay as the file's head says it: its name and the layers of it that cover every cell, in the order they are offered. */
export interface BldAssay {
  name: string;
  layers: string[];
  /** The layer the expression is read from when the recipe names none. */
  default_layer: string;
}

/** What the gene names say, known once the expression matrix is written (spec 6.5.2): the species (`null` when they do not tell) and how the genes are named. */
export interface BldDetected {
  organism: "hg" | "mm" | null;
  nomenclature: "name" | "id";
}

/** Whether the values of the metadata are written (`ready`) or still being written (`pending`): what needs them (colours, the preview, the defaults) waits for `ready`. */
export type ValuesState = "pending" | "ready";

export type IssueLevel = "blocking" | "warning";

export interface BldIssue {
  code: string;
  level: IssueLevel;
  /** The data set it belongs to; `null` for a problem of the output. */
  dataset: string | null;
  field: string;
  message: string;
  fact: string;
  acknowledged: boolean;
}

/** What R says of the file of a picture of a section (spec 6.12.1). `rgb` is a PNG or JPEG, `tiled` a TIFF; a picture that cannot be read has `null` for the size, the bytes and the kind, and `error` says why. */
type Tile = Extract<NonNullable<Manifest["spatial"]>["sections"][number]["images"][number], { kind: "tiled" }>;
type Microscopy = Pick<Tile, "dtype" | "samples" | "rgb" | "byte_order" | "size_z" | "size_t" | "physical_size" | "channels"> & {
  picture: string;
  affine?: Tile["affine"];
  pyramid: Tile["levels"];
};

function microscopy(value: unknown, where: string): Microscopy {
  if (!isObject(value) || !isText(value.picture) || !/^[0-9a-f]{16}$/.test(value.picture) ||
      !isArray(value.channels) || !value.channels.length || !isArray(value.pyramid) || !value.pyramid.length ||
      !isNumber(value.size_z) || !isNumber(value.size_t) || !isText(value.dtype) ||
      (value.affine !== undefined && (!isArray(value.affine) || value.affine.length !== 6 || !value.affine.every(isNumber)))) {
    throw new BridgeError(where + " has an invalid TIFF description");
  }
  return value as unknown as Microscopy;
}

export interface BldPicture {
  microscopy?: Microscopy;
  section: string;
  label: string;
  width: number | null;
  height: number | null;
  /** The size of the file; `null` for a picture the source brought. */
  bytes: number | null;
  kind: "rgb" | "tiled" | null;
  error: string | null;
}

/** Where the staged data set can be read for the preview: the address of its folder (under the page's own), and the key of the staged fragment it was made from. */
export interface BldPreview {
  base_url: string;
  fingerprint: string;
  cells: number;
  /** Spatial sections the data set has; the preview can be drawn as them when there are any. */
  sections: number;
  pictures: { section: string; label: string; width: number; height: number; halvings: number; error: string | null }[];
}

/** Where the file that lists the columns of the staged data set is (under the page's own address): what the page configures the metadata from, and the key of the staged result it describes. */
export interface BldMeta {
  url: string;
  fingerprint: string;
}

export interface BldDataset {
  id: string;
  name: string;
  status: DatasetStatus;
  /** Why, for the states that need the user (the first blocking problem, the error). */
  detail: string | null;
  /** `pending` from when the file's head is read until `ingest` has written the values of the metadata. */
  values: ValuesState;
  /** The columns the head lists; `null` until it is read. */
  columns: BldColumn[] | null;
  /** The projections the head lists; `null` until it is read. */
  reductions: BldReduction[] | null;
  /** The assays the head lists, with the layers to choose from; `null` until it is read. */
  assays: BldAssay[] | null;
  /** What the gene names say; `null` until the expression matrix is written, which is also when the defaults (species, projections, groups) are put into the recipe. */
  detected: BldDetected | null;
  /** The pictures of the sections, in the order of the recipe's `spatial.images`; empty when there are none. */
  pictures: BldPicture[];
  /** `null` until the content is read. */
  preview: BldPreview | null;
  /** Why the content was read but the preview could not be made from it; `null` when it could, or when it is not read yet. */
  preview_error: string | null;
  /** What the source brought of the special content; `null` until it is read. */
  content: BldContent | null;
  /** What the attachments came to; `null` until `attach` is done. */
  attached: BldAttached | null;
  /** The heads of the table files the recipe attaches to this data set. */
  files: BldFile[];
  /** `null` until the values are written. */
  meta: BldMeta | null;
}

/** Where the build is (spec 6.11): `locating` waits for the output folder, `waiting` for the steps that are not done. */
export type BuildPhase = "idle" | "locating" | "waiting" | "running" | "publishing" | "done" | "failed";
export const BUILD_PHASES: readonly BuildPhase[] = ["idle", "locating", "waiting", "running", "publishing", "done", "failed"];

/** A warning of the recipe as the report of a build lists it (spec 6.7.3): whether the user had acknowledged it. */
export interface BldNote {
  code: string;
  dataset: string | null;
  message: string;
  acknowledged: boolean;
}

/** What the last build made; `url` is the app once it answers. In a demonstration `path` is only the name of the result. */
export interface BldResult {
  path: string;
  kind: "app" | "datasets";
  datasets: number;
  url: string | null;
  /** Why the app did not come up, when it did not. */
  app_error: string | null;
  /** The warnings of the build, from its report. */
  notes: BldNote[];
  /** The files and folders of the output that are not inside a data set, from its report. */
  files: string[];
}

/** What the build button may do: `enabled` is the only thing the button looks at. */
export interface BldBuild {
  enabled: boolean;
  blocking: number;
  /** Warnings the user has not acknowledged. */
  warnings: number;
  running: boolean;
  phase: BuildPhase;
  /** Why the last build or the choice of the folder did not go through. */
  error: string | null;
  /** The user names of the login accounts R holds for this run (never the passwords). */
  accounts: string[];
  result: BldResult | null;
}

/** Where this page sends the files it uploads (spec 6.8); R hands out the address per session. */
export interface BldUpload {
  url: string;
  /** The most R takes in one file; `null` for no limit. */
  max_bytes: number | null;
}

/** A bundled example that can be added as a data set. */
export interface BldExample {
  id: string;
  label: string;
  detail: string;
}

/** Present when R runs as a public demonstration: only the examples can be used, and `closed` says why the session ended. */
export interface BldDemo {
  closed: string | null;
}

/** Where the result of a demonstration is downloaded from, and what the file is called. */
export interface BldDownload {
  url: string;
  name: string;
}

/** A folder that was opened as a Project before, and whether a Project is still in it. */
export interface BldRecentProject {
  path: string;
  name: string;
  exists: boolean;
}

/** The Project of the workspace (spec 6.10); the recipe on disk is R's business, the page only says where it is and what is wrong. */
export interface BldProject {
  /** The Project's folder; `null` while the data sets are not saved in one. */
  path: string | null;
  name: string | null;
  /** Another running Builder has the Project open: nothing in it can be changed here. */
  readonly: boolean;
  /** Why it is read-only, or that it was opened from its backup. */
  note: string | null;
  /** Why the last save, or the last copy of the source files, did not work. */
  error: string | null;
  /** How many source files are being copied into the Project; `null` when none are. */
  collecting: number | null;
  /** The size of the cache, once it was asked for. */
  cache_bytes: number | null;
  recent: BldRecentProject[];
}

/** R's answer to one request of this page. */
export interface BldReply {
  rid: number | null;
  ok: boolean;
  error: string | null;
  /** Text R hands back for the request (the build report); `null` for the requests that have none. */
  text: string | null;
}

export interface BldState {
  /** How often the recipe has been changed. */
  version: number;
  recipe: Recipe;
  /** The recipe as the text of `recipe.json`. */
  json: string;
  issues: BldIssue[];
  datasets: BldDataset[];
  build: BldBuild;
  /** `null` when this page cannot upload. */
  tileUrl?: string;
  upload: BldUpload | null;
  /** The bundled examples, always (a local Builder offers them too). */
  examples: BldExample[];
  /** `null` for a Builder that is not a demonstration. */
  demo: BldDemo | null;
  /** `null` until a demonstration has a result to give. */
  download: BldDownload | null;
  /** The Project, and the list of the ones opened before; `null` for a state that says nothing of Projects. */
  project: BldProject | null;
  /** Present when this state answers a request of this page. */
  reply: BldReply | null;
}

/** `cancelling`: asked to stop and has not yet. */
export type JobState = "queued" | "running" | "cancelling" | "done" | "failed" | "cancelled";
const JOB_STATES: readonly JobState[] = ["queued", "running", "cancelling", "done", "failed", "cancelled"];

export interface BldJob {
  id: string;
  step: string;
  dataset: string | null;
  state: JobState;
  /** It was in the cache when it was asked for. */
  cached: boolean;
  /** Share done, 0 to 1; `null` until the step says. */
  progress: number | null;
  phase: string | null;
  error: string | null;
}

export interface BuilderBridge {
  /** Called with every state R sends. */
  onState(callback: (state: BldState) => void): void;
  onJobs(callback: (jobs: BldJob[]) => void): void;
  /** Called with `true` when the connection is up and `false` when it is lost. */
  onConnection(callback: (up: boolean) => void): void;
  /** Messages that do not fit the protocol are reported here instead of thrown into Shiny's handler. */
  onFault(callback: (message: string) => void): void;
  /** Ask R to change the recipe at `path`; `value` `null` removes the key. Returns the number the answer will carry. */
  edit(path: readonly string[], value: unknown): number;
  /** Ask R to do something (`sync`, and the actions of the tasks that follow). */
  action(name: string, params?: Record<string, unknown>): number;
  /** Send a file of the user's to R; it becomes a data set, or with `purpose` `picture` it is kept for a picture of a section and R's `sources/<name>` for it comes back (to give to `set_picture`). Rejects with R's reason. */
  upload(file: File, onProgress?: (sent: number, size: number) => void, purpose?: "picture"): Promise<string | null>;
  connected(): boolean;
  close(): void;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === "string";
const orNull = <T>(v: unknown, ok: (x: unknown) => x is T, what: string): T | null => {
  if (v === null || v === undefined) return null;
  if (!ok(v)) throw new BridgeError(`${what} is not the right kind of value`);
  return v;
};

function need<T>(o: Record<string, unknown>, key: string, ok: (x: unknown) => x is T, where: string): T {
  const v = o[key];
  if (!ok(v)) throw new BridgeError(`${where}.${key} is missing or of the wrong kind`);
  return v;
}

const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isArray = (v: unknown): v is unknown[] => Array.isArray(v);
const isTexts = (v: unknown): v is string[] => isArray(v) && v.every(isText);

function parseIssue(x: unknown, i: number): BldIssue {
  const where = `bld_state.issues[${i}]`;
  if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
  const level = need(x, "level", isText, where);
  if (level !== "blocking" && level !== "warning") throw new BridgeError(`${where}.level is ${level}`);
  return {
    code: need(x, "code", isText, where),
    level,
    dataset: orNull(x.dataset, isText, `${where}.dataset`),
    field: need(x, "field", isText, where),
    message: need(x, "message", isText, where),
    fact: need(x, "fact", isText, where),
    acknowledged: need(x, "acknowledged", isBool, where),
  };
}

function parseHeadList<T>(x: unknown, where: string, one: (c: Record<string, unknown>, where: string) => T): T[] | null {
  if (x === undefined || x === null) return null;
  if (!isArray(x)) throw new BridgeError(`${where} is not a list`);
  return x.map((c, i) => {
    if (!isObject(c)) throw new BridgeError(`${where}[${i}] is not an object`);
    return one(c, `${where}[${i}]`);
  });
}

function parseDetected(x: unknown, where: string): BldDetected | null {
  if (x === undefined || x === null) return null;
  if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
  const organism = x.organism === undefined || x.organism === null ? null : need(x, "organism", isText, where);
  if (organism !== null && organism !== "hg" && organism !== "mm") throw new BridgeError(`${where}.organism is ${organism}`);
  const nomenclature = need(x, "nomenclature", isText, where);
  if (nomenclature !== "name" && nomenclature !== "id") throw new BridgeError(`${where}.nomenclature is ${nomenclature}`);
  return { organism, nomenclature };
}

/** A key that has to be there, though its value may be `null` (R always writes every field of a picture). */
function present<T>(o: Record<string, unknown>, key: string, ok: (x: unknown) => x is T, where: string): T | null {
  if (!(key in o)) throw new BridgeError(`${where}.${key} is missing`);
  return orNull(o[key], ok, `${where}.${key}`);
}

function parsePictures(x: unknown, where: string): BldPicture[] {
  if (!isArray(x)) throw new BridgeError(`${where} is missing or not a list`);
  return x.map((p, i) => {
    const w = `${where}[${i}]`;
    if (!isObject(p)) throw new BridgeError(`${w} is not an object`);
    const kind = present(p, "kind", isText, w);
    if (kind !== null && kind !== "rgb" && kind !== "tiled") throw new BridgeError(`${w}.kind is ${kind}`);
    return {
      section: need(p, "section", isText, w),
      label: need(p, "label", isText, w),
      width: present(p, "width", isNumber, w),
      height: present(p, "height", isNumber, w),
      bytes: present(p, "bytes", isNumber, w),
      kind,
      ...(p.microscopy ? {microscopy:microscopy(p.microscopy,w)} : {}),
      error: present(p, "error", isText, w),
    };
  });
}

function parsePreviewPictures(x: unknown, where: string): BldPreview["pictures"] {
  if (!isArray(x)) throw new BridgeError(`${where} is missing or not a list`);
  return x.map((p, i) => {
    const w = `${where}[${i}]`;
    if (!isObject(p)) throw new BridgeError(`${w} is not an object`);
    return {
      section: need(p, "section", isText, w),
      label: need(p, "label", isText, w),
      width: need(p, "width", isNumber, w),
      height: need(p, "height", isNumber, w),
      halvings: need(p, "halvings", isNumber, w),
      error: present(p, "error", isText, w),
    };
  });
}

function parseDataset(x: unknown, i: number): BldDataset {
  const where = `bld_state.datasets[${i}]`;
  if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
  const status = need(x, "status", isText, where);
  if (!(DATASET_STATUSES as readonly string[]).includes(status)) throw new BridgeError(`${where}.status is ${status}`);
  let preview: BldPreview | null = null;
  if (x.preview !== null && x.preview !== undefined) {
    const p = x.preview;
    if (!isObject(p)) throw new BridgeError(`${where}.preview is not an object`);
    preview = {
      base_url: need(p, "base_url", isText, `${where}.preview`),
      fingerprint: need(p, "fingerprint", isText, `${where}.preview`),
      cells: need(p, "cells", isNumber, `${where}.preview`),
      pictures: parsePreviewPictures(p.pictures, where + ".preview.pictures"),
      sections: need(p, "sections", isNumber, `${where}.preview`),
    };
  }
  let meta: BldMeta | null = null;
  if (x.meta !== null && x.meta !== undefined) {
    const m = x.meta;
    if (!isObject(m)) throw new BridgeError(`${where}.meta is not an object`);
    meta = { url: need(m, "url", isText, `${where}.meta`), fingerprint: need(m, "fingerprint", isText, `${where}.meta`) };
  }
  // R sends `values` with every data set in every state (`bapp_state_message()`
  // is the only way out and always writes it), so a message without it comes from
  // another version of the app or is a bug. It is refused, not read as `ready`:
  // that would let a page offer what needs the values before they are written.
  const values = need(x, "values", isText, where);
  if (values !== "pending" && values !== "ready") throw new BridgeError(`${where}.values is ${values}`);
  return {
    id: need(x, "id", isText, where),
    name: need(x, "name", isText, where),
    status: status as DatasetStatus,
    detail: orNull(x.detail, isText, `${where}.detail`),
    values,
    columns: parseHeadList(x.columns, `${where}.columns`, (c, w) => ({ name: need(c, "name", isText, w), type: need(c, "type", isText, w) })),
    reductions: parseHeadList(x.reductions, `${where}.reductions`, (c, w) => ({ name: need(c, "name", isText, w), dims: need(c, "dims", isNumber, w) })),
    assays: parseHeadList(x.assays, `${where}.assays`, (c, w) => ({ name: need(c, "name", isText, w), layers: need(c, "layers", isTexts, w), default_layer: need(c, "default_layer", isText, w) })),
    detected: parseDetected(x.detected, `${where}.detected`),
    pictures: parsePictures(x.pictures, `${where}.pictures`),
    preview,
    preview_error: orNull(x.preview_error, isText, `${where}.preview_error`),
    content: parseContent(x.content, `${where}.content`),
    attached: parseAttached(x.attached, `${where}.attached`),
    files: parseFiles(x.files, `${where}.files`),
    meta,
  };
}

function parseUpload(x: unknown): BldUpload | null {
  if (x === undefined || x === null) return null;
  if (!isObject(x)) throw new BridgeError("bld_state.upload is not an object");
  return { url: need(x, "url", isText, "bld_state.upload"), max_bytes: orNull(x.max_bytes, isNumber, "bld_state.upload.max_bytes") };
}

function parseExamples(x: unknown): BldExample[] {
  const where = "bld_state.examples";
  if (!isArray(x)) throw new BridgeError(`${where} is missing or of the wrong kind`);
  return x.map((e, i) => {
    if (!isObject(e)) throw new BridgeError(`${where}[${i}] is not an object`);
    return { id: need(e, "id", isText, `${where}[${i}]`), label: need(e, "label", isText, `${where}[${i}]`), detail: need(e, "detail", isText, `${where}[${i}]`) };
  });
}

function parseDemo(x: unknown): BldDemo | null {
  if (x === undefined || x === null) return null;
  if (!isObject(x)) throw new BridgeError("bld_state.demo is not an object");
  return { closed: orNull(x.closed, isText, "bld_state.demo.closed") };
}

function parseDownload(x: unknown): BldDownload | null {
  if (x === undefined || x === null) return null;
  if (!isObject(x)) throw new BridgeError("bld_state.download is not an object");
  return { url: need(x, "url", isText, "bld_state.download"), name: need(x, "name", isText, "bld_state.download") };
}

function parseNotes(x: unknown, where: string): BldNote[] {
  if (!isArray(x)) throw new BridgeError(`${where} is missing or of the wrong kind`);
  return x.map((n, i) => {
    const w = `${where}[${i}]`;
    if (!isObject(n)) throw new BridgeError(`${w} is not an object`);
    return { code: need(n, "code", isText, w), dataset: orNull(n.dataset, isText, `${w}.dataset`), message: need(n, "message", isText, w), acknowledged: need(n, "acknowledged", isBool, w) };
  });
}

function parseProject(x: unknown): BldProject | null {
  if (x === undefined || x === null) return null;
  if (!isObject(x)) throw new BridgeError("bld_state.project is not an object");
  const where = "bld_state.project";
  const recent = need(x, "recent", isArray, where).map((r, i) => {
    const w = `${where}.recent[${i}]`;
    if (!isObject(r)) throw new BridgeError(`${w} is not an object`);
    return { path: need(r, "path", isText, w), name: need(r, "name", isText, w), exists: need(r, "exists", isBool, w) };
  });
  return {
    path: orNull(x.path, isText, `${where}.path`),
    name: orNull(x.name, isText, `${where}.name`),
    readonly: need(x, "readonly", isBool, where),
    note: orNull(x.note, isText, `${where}.note`),
    error: orNull(x.error, isText, `${where}.error`),
    collecting: orNull(x.collecting, isNumber, `${where}.collecting`),
    cache_bytes: orNull(x.cache_bytes, isNumber, `${where}.cache_bytes`),
    recent,
  };
}

function parseBuild(x: Record<string, unknown>): BldBuild {
  const where = "bld_state.build";
  const enabled = need(x, "enabled", isBool, where);
  const phase = need(x, "phase", isText, where);
  if (!(BUILD_PHASES as readonly string[]).includes(phase)) throw new BridgeError(`${where}.phase is ${phase}`);
  const accounts = need(x, "accounts", isArray, where);
  if (!accounts.every(isText)) throw new BridgeError(`${where}.accounts is not a list of names`);
  const raw = x.result;
  let result: BldResult | null = null;
  if (raw !== null && raw !== undefined) {
    if (!isObject(raw)) throw new BridgeError(`${where}.result is not an object`);
    const kind = need(raw, "kind", isText, `${where}.result`);
    if (kind !== "app" && kind !== "datasets") throw new BridgeError(`${where}.result.kind is ${kind}`);
    result = {
      path: need(raw, "path", isText, `${where}.result`),
      kind,
      datasets: need(raw, "datasets", isNumber, `${where}.result`),
      url: orNull(raw.url, isText, `${where}.result.url`),
      app_error: orNull(raw.app_error, isText, `${where}.result.app_error`),
      notes: parseNotes(raw.notes, `${where}.result.notes`),
      files: need(raw, "files", isTexts, `${where}.result`),
    };
  }
  return {
    enabled,
    blocking: need(x, "blocking", isNumber, where),
    warnings: need(x, "warnings", isNumber, where),
    running: need(x, "running", isBool, where),
    phase: phase as BuildPhase,
    error: orNull(x.error, isText, `${where}.error`),
    accounts: accounts as string[],
    result,
  };
}

function parseReply(x: unknown): BldReply | null {
  if (x === undefined || x === null) return null;
  if (!isObject(x)) throw new BridgeError("bld_state.reply is not an object");
  return {
    rid: orNull(x.rid, isNumber, "bld_state.reply.rid"),
    ok: need(x, "ok", isBool, "bld_state.reply"),
    error: orNull(x.error, isText, "bld_state.reply.error"),
    text: orNull(x.text, isText, "bld_state.reply.text"),
  };
}

/** `bld_state` as the page uses it; anything that does not fit the protocol is a `BridgeError`. */
export function parseState(payload: unknown): BldState {
  if (!isObject(payload)) throw new BridgeError("bld_state is not an object");
  const json = need(payload, "recipe", isText, "bld_state");
  let recipe: unknown;
  try {
    recipe = JSON.parse(json);
  } catch {
    throw new BridgeError("bld_state.recipe is not JSON");
  }
  if (!isObject(recipe) || recipe.recipe !== 1 || !isArray(recipe.datasets)) throw new BridgeError("bld_state.recipe is not a recipe");
  const build = need(payload, "build", isObject, "bld_state");
  return {
    version: need(payload, "version", isNumber, "bld_state"),
    recipe: recipe as unknown as Recipe,
    json,
    issues: need(payload, "issues", isArray, "bld_state").map(parseIssue),
    datasets: need(payload, "datasets", isArray, "bld_state").map(parseDataset),
    build: parseBuild(build),
    ...(isText(payload.tile_url) ? {tileUrl:payload.tile_url} : {}),
    upload: parseUpload(payload.upload),
    examples: parseExamples(payload.examples),
    demo: parseDemo(payload.demo),
    download: parseDownload(payload.download),
    project: parseProject(payload.project),
    reply: parseReply(payload.reply),
  };
}

/** `bld_jobs` as a list of jobs. */
export function parseJobs(payload: unknown): BldJob[] {
  if (!isObject(payload) || !isArray(payload.jobs)) throw new BridgeError("bld_jobs has no list of jobs");
  return payload.jobs.map((x, i) => {
    const where = `bld_jobs.jobs[${i}]`;
    if (!isObject(x)) throw new BridgeError(`${where} is not an object`);
    const state = need(x, "state", isText, where);
    if (!(JOB_STATES as readonly string[]).includes(state)) throw new BridgeError(`${where}.state is ${state}`);
    const progress = orNull(x.progress, isNumber, `${where}.progress`);
    return {
      id: need(x, "id", isText, where),
      step: need(x, "step", isText, where),
      dataset: orNull(x.dataset, isText, `${where}.dataset`),
      state: state as JobState,
      cached: need(x, "cached", isBool, where),
      progress: progress === null ? null : Math.min(1, Math.max(0, progress)),
      phase: orNull(x.phase, isText, `${where}.phase`),
      error: orNull(x.error, isText, `${where}.error`),
    };
  });
}

export function createBuilderBridge(port: ShinyPort): BuilderBridge {
  const stateListeners: Array<(s: BldState) => void> = [];
  const jobListeners: Array<(j: BldJob[]) => void> = [];
  const connectionListeners: Array<(up: boolean) => void> = [];
  const faultListeners: Array<(m: string) => void> = [];
  let rid = 0;
  let up = port.connected?.() ?? false;
  let closed = false;
  let uploadTo: BldUpload | null = null;

  const fault = (message: string) => {
    if (faultListeners.length === 0) console.error(`cnx builder bridge: ${message}`);
    for (const f of faultListeners) f(message);
  };
  const send = (name: string, body: Record<string, unknown>): number => {
    if (closed) throw new BridgeError("the bridge is closed");
    if (!up) throw new BridgeError("not connected to R");
    const id = ++rid;
    port.send(name, JSON.stringify({ rid: id, ...body }));
    return id;
  };
  // a page that has just opened, or has reconnected, asks for what R holds
  const sync = () => {
    try {
      send("bld_action", { action: "sync" });
    } catch (e) {
      fault((e as Error).message);
    }
  };

  port.onMessage("bld_state", (payload) => {
    if (closed) return;
    try {
      const state = parseState(payload);
      uploadTo = state.upload;
      for (const f of stateListeners) f(state);
    } catch (e) {
      fault((e as Error).message);
    }
  });
  port.onMessage("bld_jobs", (payload) => {
    if (closed) return;
    try {
      const jobs = parseJobs(payload);
      for (const f of jobListeners) f(jobs);
    } catch (e) {
      fault((e as Error).message);
    }
  });
  port.onConnect(() => {
    if (closed) return;
    up = true;
    for (const f of connectionListeners) f(true);
    sync();
  });
  port.onDisconnect(() => {
    if (closed) return;
    up = false;
    for (const f of connectionListeners) f(false);
  });
  if (up) sync();

  return {
    onState: (cb) => void stateListeners.push(cb),
    onJobs: (cb) => void jobListeners.push(cb),
    onConnection: (cb) => void connectionListeners.push(cb),
    onFault: (cb) => void faultListeners.push(cb),
    edit: (path, value) => send("bld_edit", { path: [...path], value: value === undefined ? null : value }),
    action: (name, params = {}) => send("bld_action", { ...params, action: name }),
    upload(file, onProgress, purpose) {
      if (closed) return Promise.reject(new BridgeError("the bridge is closed"));
      if (uploadTo === null) return Promise.reject(new BridgeError("R has not given this page an address to upload to"));
      if (uploadTo.max_bytes !== null && file.size > uploadTo.max_bytes) {
        return Promise.reject(new BridgeError(`${file.name} is larger than the ${Math.round(uploadTo.max_bytes / 2 ** 20)} MB this Builder takes; give its path instead`));
      }
      return uploadFile(uploadTo.url, file, { onProgress, purpose });
    },
    connected: () => up,
    close() {
      closed = true;
    },
  };
}
