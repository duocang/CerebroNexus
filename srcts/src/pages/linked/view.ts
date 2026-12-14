// The saved view of the Linked views page, as a document (spec 8.6, LNK-080 to
// LNK-082): the view state, which is the same text the shared link carries, and
// the few things of the page the state does not hold (the layout, the colour
// range, which picture each section shows and how it was moved). A document is
// checked as a whole before anything of the page is touched, field by field, and
// an error names the field that is wrong.
import { countSelected, restoreState, selectedRows, serializeState, StateError, ZOOM_MAX, ZOOM_MIN } from "@cnx/state";
import type { SpaceRef, ViewState } from "@cnx/state";
import type { ImageAlign } from "../spatial/data";
import { isCloneLayout } from "./clone";
import type { CloneLayout } from "./clone";
import { isPanelScale, PANEL_LIMIT } from "./genepanels";
import type { PanelScale } from "./genepanels";
import { CLIPS, isClip } from "./range";
import { NICHE_MAX, NICHE_MIN, DISSOLVE_MAX } from "./trekkerpanel";
import type { Clip } from "./range";

export const VIEW_FORMAT = "cerebronexus-view";
export const VIEW_VERSION = 1;
export const VIEW_PAGE = "linked_views";

/** A file larger than this is not read: a view is a few kilobytes, the selection of a million cells a few hundred (LNK-082). */
export const MAX_VIEW_BYTES = 5 * 1024 * 1024;
const MAX_DEPTH = 10;
const MAX_NODES = 300_000;
const MAX_PANELS = 100;
/** A selection of more cells than this is saved as its bitmap alone; listing a hundred thousand barcodes already takes about two megabytes. */
export const NAMES_LIMIT = 100_000;

/** What the clone, Trekker and per-gene panels add to a view; a file from before has none of it, and these are what it means then. */
export interface SpaceOptions {
  cloneLayout: CloneLayout;
  /** The genes that have a panel each, and how the panels are coloured; `null` when they do not. */
  genePanels: { genes: string[]; scale: PanelScale } | null;
  /** The gene of the enlarged panel, when each gene has panels. */
  enlargedGene: string | null;
  trekker: { dissolve: number; evidence: boolean; radius: number; pick: number | null };
}

export const DEFAULT_SPACES: SpaceOptions = { cloneLayout: "stack", genePanels: null, enlargedGene: null, trekker: { dissolve: 0, evidence: false, radius: 250, pick: null } };

export interface ViewOptions {
  /** Panels per row. */
  columns: number | "auto";
  /** The panel that is enlarged, if one is. */
  enlarged: SpaceRef | null;
  /** The share of the cells cut off each end of a continuous colouring. */
  clip: Clip;
  crossHighlight: boolean;
  topFirst: boolean;
  showAll: boolean;
  /** The name of the panel the selection was made in. */
  source: string | null;
  /** The picture each section shows: an id, or `null` for none; a section that is not here shows its first. */
  images: Record<string, string | null>;
  /** How the pictures were moved, by `section/picture`. */
  align: Record<string, ImageAlign>;
  /** The barcodes of the selected cells, which must be the very cells of the selection's bitmap; `null` for no selection or for one that is too large to list. */
  selectionNames: string[] | null;
  spaces: SpaceOptions;
}

export interface ViewDocument {
  format: typeof VIEW_FORMAT;
  version: typeof VIEW_VERSION;
  page: typeof VIEW_PAGE;
  dataset: { fingerprint: string; cells: number };
  state: ViewState;
  options: ViewOptions;
}

/** What a document is checked against: the data set that is open. */
export interface ViewFacts {
  fingerprint: string;
  cells: number;
  projections: readonly { id: string; dims: number }[];
  sections: readonly {
    id: string;
    images: readonly string[];
    /** The large tiled pictures of the section, by id: how many Z planes, time points and channels each has. */
    tiled: Readonly<Record<string, { z: number; t: number; channels: number }>>;
  }[];
  /** The ids of the receptors that have a clone panel, and whether there is a Trekker panel. */
  receptors: readonly string[];
  trekker: boolean;
  /** The columns; a category has the number of its levels, a number has none. */
  columns: ReadonlyMap<string, { kind: "categorical"; levels: number; colorable: boolean } | { kind: "numeric" }>;
  /** The feature spaces that can colour by a gene, and the one the page uses. */
  expressions: readonly string[];
  firstExpr: string;
}

export class ViewError extends Error {
  override name = "ViewError";
}

/** The document of a view, as plain data that can be written as JSON. */
export function documentOf(fingerprint: string, cells: number, state: ViewState, options: ViewOptions): ViewDocument {
  return { format: VIEW_FORMAT, version: VIEW_VERSION, page: VIEW_PAGE, dataset: { fingerprint, cells }, state, options };
}

/** The text of a document: the state's selection is a base64 bitmap, so a million cells take about 170 kilobytes. */
export function viewText(doc: ViewDocument, pretty: boolean): string {
  const body = { ...doc, state: JSON.parse(serializeState(doc.state)) as unknown };
  return JSON.stringify(body, null, pretty ? 2 : undefined);
}

type Json = Record<string, unknown>;

function bad(where: string, what: string): never {
  throw new ViewError(`The view is not valid: ${where} ${what}.`);
}

function obj(x: unknown, where: string, allowed: readonly string[], optional: readonly string[] = []): Json {
  if (x === null || typeof x !== "object" || Array.isArray(x)) bad(where, "must be an object");
  const o = x as Json;
  for (const k of Object.keys(o)) if (!allowed.includes(k)) bad(`${where}.${k}`, "is not a field of a view");
  for (const k of allowed) if (!(k in o) && !optional.includes(k)) bad(`${where}.${k}`, "is missing");
  return o;
}

/** An object whose keys are the data's own (section ids, picture keys). */
function record(x: unknown, where: string): Json {
  if (x === null || typeof x !== "object" || Array.isArray(x)) bad(where, "must be an object");
  return x as Json;
}

function list(x: unknown, where: string): unknown[] {
  if (!Array.isArray(x)) bad(where, "must be a list");
  return x as unknown[];
}

const finite = (x: unknown, where: string): number => {
  if (typeof x !== "number" || !Number.isFinite(x)) bad(where, "must be a number");
  return x as number;
};

function within(x: unknown, where: string, lo: number, hi: number): number {
  const v = finite(x, where);
  if (v < lo || v > hi) bad(where, `must be between ${lo} and ${hi}`);
  return v;
}

const truth = (x: unknown, where: string): boolean => {
  if (typeof x !== "boolean") bad(where, "must be true or false");
  return x as boolean;
};

/** How deep and how wide a parsed document is; a bomb of nesting or of nodes is refused before anything reads it. */
function measure(root: unknown): void {
  let nodes = 0;
  const stack: [unknown, number][] = [[root, 1]];
  while (stack.length > 0) {
    const [x, depth] = stack.pop() as [unknown, number];
    if (++nodes > MAX_NODES) bad("the document", `has more than ${MAX_NODES} values`);
    if (x === null || typeof x !== "object") continue;
    if (depth > MAX_DEPTH) bad("the document", `is nested deeper than ${MAX_DEPTH} levels`);
    for (const v of Array.isArray(x) ? x : Object.values(x as Json)) stack.push([v, depth + 1]);
  }
}

const STATE_KEYS = ["v", "dataset", "page", "panels", "filters", "hidden", "selection", "appearance", "palette", "imageViews"] as const;
const PANEL_KEYS = ["space", "colorBy", "camera"] as const;
const APPEARANCE_KEYS = ["pointSize", "opacity", "pct", "imageOpacity"] as const;
const ALIGN_KEYS = ["shown", "opacity", "dx", "dy", "sx", "sy", "rotation", "flipX", "flipY"] as const;
const COLOR_KEYS: Record<string, readonly string[]> = { none: ["kind"], meta: ["kind", "column"], gene: ["kind", "gene", "expr"], rgb: ["kind", "genes", "expr"] };
const CAMERA_KEYS: Record<string, readonly string[]> = { "2d": ["kind", "cx", "cy", "zoom", "rotation_degrees", "flip_x", "flip_y"], "3d": ["kind", "yaw", "pitch", "zoom", "target"] };
const FILTER_KEYS: Record<string, readonly string[]> = { categorical: ["kind", "column", "levels"], numeric: ["kind", "column", "min", "max"] };

/** The fields of a state that must be there and be known: the state reader is lenient about the rest. */
function checkShape(state: unknown): void {
  const o = obj(state, "$.state", STATE_KEYS);
  list(o["panels"], "$.state.panels").forEach((p, i) => {
    const w = `$.state.panels[${i}]`;
    const po = obj(p, w, PANEL_KEYS);
    obj(po["space"], `${w}.space`, ["kind", "id"]);
    const by = po["colorBy"] as Json | null;
    const bk = by !== null && typeof by === "object" ? by["kind"] : undefined;
    obj(by, `${w}.colorBy`, typeof bk === "string" && bk in COLOR_KEYS ? (COLOR_KEYS[bk] as readonly string[]) : ["kind"]);
    const cam = po["camera"] as Json | null;
    const ck = cam !== null && typeof cam === "object" ? cam["kind"] : undefined;
    obj(cam, `${w}.camera`, typeof ck === "string" && ck in CAMERA_KEYS ? (CAMERA_KEYS[ck] as readonly string[]) : ["kind"]);
  });
  list(o["filters"], "$.state.filters").forEach((f, i) => {
    const fo = f as Json | null;
    const fk = fo !== null && typeof fo === "object" ? fo["kind"] : undefined;
    obj(f, `$.state.filters[${i}]`, typeof fk === "string" && fk in FILTER_KEYS ? (FILTER_KEYS[fk] as readonly string[]) : ["kind"]);
  });
  obj(o["appearance"], "$.state.appearance", APPEARANCE_KEYS);
  if (o["selection"] !== null) obj(o["selection"], "$.state.selection", ["n", "data"]);
  // the keys are the data's own (section/picture); what is in a picture's view is read by `restoreState`, field by field
  record(o["imageViews"], "$.state.imageViews");
}

/** The part of a view that is about the clone, Trekker and per-gene panels; every field of it may be left out. */
function checkSpaces(x: unknown): SpaceOptions {
  if (x === undefined) return DEFAULT_SPACES;
  const w = "$.options.spaces";
  const o = obj(x, w, ["cloneLayout", "genePanels", "enlargedGene", "trekker"], ["cloneLayout", "genePanels", "enlargedGene", "trekker"]);
  const layout = o["cloneLayout"] ?? DEFAULT_SPACES.cloneLayout;
  if (!isCloneLayout(layout)) bad(`${w}.cloneLayout`, 'must be "stack" or "bands"');
  let genePanels: SpaceOptions["genePanels"] = null;
  if (o["genePanels"] !== undefined && o["genePanels"] !== null) {
    const g = obj(o["genePanels"], `${w}.genePanels`, ["genes", "scale"]);
    const genes = list(g["genes"], `${w}.genePanels.genes`);
    if (genes.length > PANEL_LIMIT) bad(`${w}.genePanels.genes`, `has more than ${PANEL_LIMIT} genes`);
    genes.forEach((n, i) => {
      if (typeof n !== "string" || n === "" || n.length > 200) bad(`${w}.genePanels.genes[${i}]`, "must be a gene name");
    });
    if (!isPanelScale(g["scale"])) bad(`${w}.genePanels.scale`, 'must be "shared" or "distinct"');
    genePanels = { genes: genes as string[], scale: g["scale"] as PanelScale };
  }
  const eg = o["enlargedGene"] ?? null;
  if (eg !== null && (typeof eg !== "string" || eg === "")) bad(`${w}.enlargedGene`, "must be a gene name or null");
  const t = o["trekker"] === undefined ? DEFAULT_SPACES.trekker : obj(o["trekker"], `${w}.trekker`, ["dissolve", "evidence", "radius", "pick"]);
  const pick = t["pick"] ?? null;
  if (pick !== null && (!Number.isInteger(pick) || (pick as number) < 0)) bad(`${w}.trekker.pick`, "must be a cell number or null");
  return {
    cloneLayout: layout,
    genePanels,
    enlargedGene: eg as string | null,
    trekker: { dissolve: within(t["dissolve"], `${w}.trekker.dissolve`, 0, DISSOLVE_MAX), evidence: truth(t["evidence"], `${w}.trekker.evidence`), radius: within(t["radius"], `${w}.trekker.radius`, NICHE_MIN, NICHE_MAX), pick: pick as number | null },
  };
}

function checkOptions(x: unknown, facts: ViewFacts, state: ViewState): ViewOptions {
  const o = obj(x, "$.options", ["columns", "enlarged", "clip", "crossHighlight", "topFirst", "showAll", "source", "images", "align", "selectionNames", "spaces"], ["spaces"]);
  const columns = o["columns"] === "auto" ? "auto" : within(o["columns"], "$.options.columns", 1, 12);
  if (columns !== "auto" && !Number.isInteger(columns)) bad("$.options.columns", "must be \"auto\" or a whole number");
  let enlarged: SpaceRef | null = null;
  if (o["enlarged"] !== null) {
    const e = obj(o["enlarged"], "$.options.enlarged", ["kind", "id"]);
    const hit = state.panels.find((p) => p.space.kind === e["kind"] && p.space.id === e["id"]);
    if (hit === undefined) bad("$.options.enlarged", "is not one of the panels");
    enlarged = (hit as ViewState["panels"][number]).space;
  }
  const clip = o["clip"];
  if (!isClip(clip)) bad("$.options.clip", `must be one of ${CLIPS.join(", ")}`);
  const source = o["source"];
  if (source !== null && (typeof source !== "string" || source.length > 200)) bad("$.options.source", "must be text of at most 200 characters or null");
  const images: Record<string, string | null> = {};
  for (const [sec, img] of Object.entries(record(o["images"], "$.options.images"))) {
    const s = facts.sections.find((f) => f.id === sec);
    if (s === undefined) bad(`$.options.images.${sec}`, "is not a section of this data set");
    if (img !== null && !(s as ViewFacts["sections"][number]).images.includes(img as string)) bad(`$.options.images.${sec}`, "is not a picture of that section");
    images[sec] = img as string | null;
  }
  const align: Record<string, ImageAlign> = {};
  for (const [key, a] of Object.entries(record(o["align"], "$.options.align"))) {
    const [sec, img] = key.split("/");
    const s = facts.sections.find((f) => f.id === sec);
    if (s === undefined || img === undefined || !s.images.includes(img)) bad(`$.options.align.${key}`, "is not a picture of a section of this data set");
    const w = `$.options.align.${key}`;
    const ao = obj(a, w, ALIGN_KEYS);
    align[key] = {
      shown: truth(ao["shown"], `${w}.shown`),
      opacity: within(ao["opacity"], `${w}.opacity`, 0, 1),
      dx: finite(ao["dx"], `${w}.dx`),
      dy: finite(ao["dy"], `${w}.dy`),
      sx: within(ao["sx"], `${w}.sx`, 0.01, 100),
      sy: within(ao["sy"], `${w}.sy`, 0.01, 100),
      rotation: within(ao["rotation"], `${w}.rotation`, -360, 360),
      flipX: truth(ao["flipX"], `${w}.flipX`),
      flipY: truth(ao["flipY"], `${w}.flipY`),
    };
  }
  let selectionNames: string[] | null = null;
  if (o["selectionNames"] !== null) {
    const names = list(o["selectionNames"], "$.options.selectionNames");
    const count = state.selection === null ? 0 : countSelected(state.selection);
    if (state.selection === null) bad("$.options.selectionNames", "must be null when nothing is selected");
    if (names.length !== count) bad("$.options.selectionNames", `has ${names.length} names and the selection has ${count} cells`);
    names.forEach((n, i) => {
      if (typeof n !== "string" || n === "") bad(`$.options.selectionNames[${i}]`, "must be a cell barcode");
    });
    selectionNames = names as string[];
  }
  return { columns, enlarged, clip, crossHighlight: truth(o["crossHighlight"], "$.options.crossHighlight"), topFirst: truth(o["topFirst"], "$.options.topFirst"), showAll: truth(o["showAll"], "$.options.showAll"), source: source as string | null, images, align, selectionNames, spaces: checkSpaces(o["spaces"]) };
}

/** What the data set has that the state names: panels, colours, filters, hidden levels, the selection, the palette. */
function checkState(s: ViewState, facts: ViewFacts): void {
  if (s.dataset !== facts.fingerprint) bad("$.state.dataset", "is not the fingerprint of the document");
  if (s.page !== VIEW_PAGE) bad("$.state.page", `must be "${VIEW_PAGE}"`);
  if (s.panels.length === 0 || s.panels.length > MAX_PANELS) bad("$.state.panels", `must have between 1 and ${MAX_PANELS} panels`);
  const seen = new Set<string>();
  s.panels.forEach((p, i) => {
    const w = `$.state.panels[${i}]`;
    const key = `${p.space.kind}:${p.space.id}`;
    if (seen.has(key)) bad(`${w}.space`, "repeats an earlier panel");
    seen.add(key);
    const id = p.space.id;
    const dims =
      p.space.kind === "projection"
        ? facts.projections.find((x) => x.id === id)?.dims
        : p.space.kind === "section"
          ? facts.sections.some((x) => x.id === id)
            ? 2
            : undefined
          : p.space.kind === "clonal"
            ? facts.receptors.includes(id)
              ? 2
              : undefined
            : p.space.kind === "trekker" && facts.trekker && id === "space"
              ? 2
              : undefined;
    if (dims === undefined) bad(`${w}.space.id`, `"${p.space.id}" is not a ${p.space.kind} of this data set`);
    if ((dims === 3) !== (p.camera.kind === "3d")) bad(`${w}.camera.kind`, dims === 3 ? "must be 3d for a 3-D projection" : "must be 2d for a flat panel");
    const c = p.camera;
    within(c.zoom, `${w}.camera.zoom`, ZOOM_MIN, ZOOM_MAX);
    if (JSON.stringify(p.colorBy) !== JSON.stringify(s.panels[0]?.colorBy)) bad(`${w}.colorBy`, "must be the same in every panel");
  });
  const by = s.panels[0]?.colorBy;
  if (by !== undefined && by.kind === "meta") {
    const col = facts.columns.get(by.column);
    if (col === undefined) bad("$.state.panels[0].colorBy.column", `"${by.column}" is not a column of this data set`);
    else if (col.kind === "categorical" && !col.colorable) bad("$.state.panels[0].colorBy.column", `"${by.column}" has too many levels to colour`);
  } else if (by !== undefined && by.kind !== "none") {
    if (by.expr !== facts.firstExpr) bad("$.state.panels[0].colorBy.expr", `must be "${facts.firstExpr}"`);
  }
  s.filters.forEach((f, i) => {
    const w = `$.state.filters[${i}]`;
    const col = facts.columns.get(f.column);
    if (col === undefined) bad(`${w}.column`, `"${f.column}" is not a column of this data set`);
    if ((col as { kind: string }).kind !== (f.kind === "categorical" ? "categorical" : "numeric")) bad(`${w}.kind`, `does not fit the column "${f.column}"`);
    if (f.kind === "categorical") {
      const n = (col as { levels: number }).levels;
      if (f.levels.some((l) => !Number.isInteger(l) || l < 0 || l >= n)) bad(`${w}.levels`, `must be whole numbers from 0 to ${n - 1}`);
    } else if (f.min !== null && f.max !== null && f.min > f.max) bad(w, "has a lower bound above its upper bound");
  });
  for (const [column, levels] of Object.entries(s.hidden)) {
    const col = facts.columns.get(column);
    if (col === undefined || col.kind !== "categorical") bad(`$.state.hidden.${column}`, "is not a category of this data set");
    const n = (col as { levels: number }).levels;
    if (levels.some((l) => !Number.isInteger(l) || l < 0 || l >= n)) bad(`$.state.hidden.${column}`, `must be whole numbers from 0 to ${n - 1}`);
  }
  const a = s.appearance;
  within(a.pointSize, "$.state.appearance.pointSize", 0.1, 10);
  within(a.opacity, "$.state.appearance.opacity", 0, 1);
  within(a.pct, "$.state.appearance.pct", 1, 100);
  within(a.imageOpacity, "$.state.appearance.imageOpacity", 0, 1);
  for (const key of Object.keys(s.imageViews)) {
    const [sec, img, ...more] = key.split("/");
    const section = facts.sections.find((f) => f.id === sec);
    const picture = section?.images.find((i) => i === img);
    if (picture === undefined || more.length > 0) bad(`$.state.imageViews.${key}`, "is not a picture of a section of this data set");
    checkPlanes(`$.state.imageViews.${key}`, s.imageViews[key], section?.tiled[picture as string]);
  }
  for (const [column, colors] of Object.entries(s.palette)) {
    const col = facts.columns.get(column);
    if (col === undefined || col.kind !== "categorical") bad(`$.state.palette.${column}`, "is not a category of this data set");
    colors.forEach((c, i) => {
      if (!/^#[0-9a-fA-F]{6}$/.test(c)) bad(`$.state.palette.${column}[${i}]`, "must be a colour like #1a2b3c");
    });
  }
  const sel = s.selection;
  if (sel !== null) {
    if (sel.n !== facts.cells) bad("$.state.selection.n", `is ${sel.n} and this data set has ${facts.cells} cells`);
    const tail = facts.cells & 31;
    const last = sel.words[sel.words.length - 1];
    if (tail !== 0 && last !== undefined && (last >>> tail) !== 0) bad("$.state.selection.data", "has cells beyond the last one of this data set");
  }
}

/**
 * The view a text holds, or a `ViewError` that says what is wrong, and for a view of other cells, that it is. Nothing of the
 * page is touched here; the document is only read.
 */
export function parseView(text: string, facts: ViewFacts): ViewDocument {
  if (text.length > MAX_VIEW_BYTES) throw new ViewError(`The view is not valid: the file is larger than ${MAX_VIEW_BYTES / 1024 / 1024} MB.`);
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ViewError("The view is not valid: it is not JSON.");
  }
  measure(raw);
  const top = obj(raw, "$", ["format", "version", "page", "dataset", "state", "options"]);
  if (top["format"] !== VIEW_FORMAT) bad("$.format", `must be "${VIEW_FORMAT}"`);
  if (top["version"] !== VIEW_VERSION) throw new ViewError(`The view is version ${String(top["version"])} and this viewer reads version ${VIEW_VERSION}.`);
  if (top["page"] !== VIEW_PAGE) bad("$.page", `must be "${VIEW_PAGE}"`);
  const ds = obj(top["dataset"], "$.dataset", ["fingerprint", "cells"]);
  if (typeof ds["fingerprint"] !== "string") bad("$.dataset.fingerprint", "must be text");
  if (ds["fingerprint"] !== facts.fingerprint || ds["cells"] !== facts.cells) {
    throw new ViewError(`This view belongs to a different set of cells (fingerprint ${String(ds["fingerprint"])}, ${String(ds["cells"])} cells); this data set is ${facts.fingerprint} with ${facts.cells} cells. The view was not loaded.`);
  }
  checkShape(top["state"]);
  let state: ViewState;
  try {
    state = restoreState(JSON.stringify(top["state"]));
  } catch (e) {
    if (e instanceof StateError) throw new ViewError(`The view is not valid in $.state: ${e.message}.`);
    throw e;
  }
  checkState(state, facts);
  const options = checkOptions(top["options"], facts, state);
  return documentOf(facts.fingerprint, facts.cells, state, options);
}

/**
 * The barcodes in a document must be cells of the data set, and exactly the cells of the selection's bitmap; `names` are the
 * barcodes of the data set in row order.
 */
export function checkNames(doc: ViewDocument, names: readonly string[]): void {
  const listed = doc.options.selectionNames;
  const sel = doc.state.selection;
  if (listed === null || sel === null) return;
  const at = new Map<string, number>();
  names.forEach((n, i) => at.set(n, i));
  const rows = new Set<number>();
  listed.forEach((n, i) => {
    const r = at.get(n);
    if (r === undefined) bad(`$.options.selectionNames[${i}]`, `"${n}" is not a cell of this data set`);
    if (rows.has(r as number)) bad(`$.options.selectionNames[${i}]`, `"${n}" is listed twice`);
    rows.add(r as number);
  });
  for (const r of selectedRows(sel)) if (!rows.has(r)) bad("$.options.selectionNames", "does not list the cells of $.state.selection");
}

/** A picture's view may name only the planes and channels the picture has (a view of another picture, or an edited file, may not). */
function checkPlanes(where: string, view: ViewState["imageViews"][string] | undefined, tiled: { z: number; t: number; channels: number } | undefined): void {
  if (view === undefined) return;
  if (tiled === undefined) {
    for (const f of ["z", "t", "overview", "split"] as const) if (view[f] !== undefined) bad(`${where}.${f}`, "is set on a picture that has no tiles, planes or divider");
    if (Object.keys(view.channels).length > 0) bad(`${where}.channels`, "is set on a picture that has no channels");
    return;
  }
  if (view.z !== undefined && !(view.z < tiled.z)) bad(`${where}.z`, `is Z plane ${view.z + 1} and the picture has ${tiled.z}`);
  if (view.t !== undefined && !(view.t < tiled.t)) bad(`${where}.t`, `is time point ${view.t + 1} and the picture has ${tiled.t}`);
  for (const c of Object.keys(view.channels)) if (!(Number(c) < tiled.channels)) bad(`${where}.channels.${c}`, `is not a channel of the picture, which has ${tiled.channels}`);
}
