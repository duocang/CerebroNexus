// A view state as text and back: the shared link, the saved view and the one
// kept when a page is left are the same thing (spec 8.6). The text is JSON; the
// selection is a base64 bitmap. Restoring checks every field and says which one
// is wrong.
import { DEFAULT_APPEARANCE } from "./ops";
import { checkChannelView } from "./imageviews";
import { stackFields } from "./imagestack";
import { STATE_VERSION, StateError } from "./types";
import type { Appearance, Camera, ChannelView, ColorBy, Filter, ImageView, PanelState, SpaceRef, ViewState } from "./types";

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  const s = atob(text);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function serializeState(s: ViewState): string {
  const sel = s.selection;
  return JSON.stringify({
    ...s,
    selection:
      sel === null
        ? null
        : { n: sel.n, data: toBase64(new Uint8Array(sel.words.buffer, sel.words.byteOffset, sel.words.byteLength)) },
  });
}

type Json = Record<string, unknown>;

function bad(where: string, what: string): never {
  throw new StateError(`the saved view is not valid: ${where} ${what}`);
}

function obj(x: unknown, where: string): Json {
  if (x === null || typeof x !== "object" || Array.isArray(x)) bad(where, "must be an object");
  return x as Json;
}

function str(x: unknown, where: string): string {
  if (typeof x !== "string") bad(where, "must be text");
  return x;
}

function num(x: unknown, where: string): number {
  if (typeof x !== "number" || !Number.isFinite(x)) bad(where, "must be a number");
  return x;
}

function nullableNum(x: unknown, where: string): number | null {
  return x === null ? null : num(x, where);
}

function bool(x: unknown, where: string): boolean {
  if (typeof x !== "boolean") bad(where, "must be true or false");
  return x;
}

function arr(x: unknown, where: string): unknown[] {
  if (!Array.isArray(x)) bad(where, "must be a list");
  return x;
}

function oneOf<T extends string>(x: unknown, allowed: readonly T[], where: string): T {
  if (typeof x !== "string" || !allowed.includes(x as T)) bad(where, `must be one of ${allowed.join(", ")}`);
  return x as T;
}

function space(x: unknown, where: string): SpaceRef {
  const o = obj(x, where);
  return { kind: oneOf(o["kind"], ["projection", "section", "trajectory", "clonal", "trekker", "network"], `${where}.kind`), id: str(o["id"], `${where}.id`) };
}

function colorBy(x: unknown, where: string): ColorBy {
  const o = obj(x, where);
  const kind = oneOf(o["kind"], ["none", "meta", "gene", "rgb"], `${where}.kind`);
  switch (kind) {
    case "none":
      return { kind };
    case "meta":
      return { kind, column: str(o["column"], `${where}.column`) };
    case "gene":
      return { kind, gene: str(o["gene"], `${where}.gene`), expr: str(o["expr"], `${where}.expr`) };
    case "rgb": {
      const g = arr(o["genes"], `${where}.genes`);
      if (g.length !== 3) bad(`${where}.genes`, "must have three genes");
      return {
        kind,
        genes: [str(g[0], `${where}.genes[0]`), str(g[1], `${where}.genes[1]`), str(g[2], `${where}.genes[2]`)],
        expr: str(o["expr"], `${where}.expr`),
      };
    }
  }
}

function camera(x: unknown, where: string): Camera {
  const o = obj(x, where);
  const kind = oneOf(o["kind"], ["2d", "3d"], `${where}.kind`);
  if (kind === "2d") {
    return {
      kind,
      cx: num(o["cx"], `${where}.cx`),
      cy: num(o["cy"], `${where}.cy`),
      zoom: num(o["zoom"], `${where}.zoom`),
      rotation_degrees: num(o["rotation_degrees"], `${where}.rotation_degrees`),
      flip_x: bool(o["flip_x"], `${where}.flip_x`),
      flip_y: bool(o["flip_y"], `${where}.flip_y`),
    };
  }
  const t = arr(o["target"], `${where}.target`);
  if (t.length !== 3) bad(`${where}.target`, "must have three numbers");
  return {
    kind,
    yaw: num(o["yaw"], `${where}.yaw`),
    pitch: num(o["pitch"], `${where}.pitch`),
    zoom: num(o["zoom"], `${where}.zoom`),
    target: [num(t[0], `${where}.target[0]`), num(t[1], `${where}.target[1]`), num(t[2], `${where}.target[2]`)],
  };
}

function panel(x: unknown, where: string): PanelState {
  const o = obj(x, where);
  return {
    space: space(o["space"], `${where}.space`),
    colorBy: colorBy(o["colorBy"], `${where}.colorBy`),
    camera: camera(o["camera"], `${where}.camera`),
  };
}

function filter(x: unknown, where: string): Filter {
  const o = obj(x, where);
  const kind = oneOf(o["kind"], ["categorical", "numeric"], `${where}.kind`);
  const column = str(o["column"], `${where}.column`);
  if (kind === "categorical") {
    return { kind, column, levels: arr(o["levels"], `${where}.levels`).map((l, i) => num(l, `${where}.levels[${i}]`)) };
  }
  return { kind, column, min: nullableNum(o["min"], `${where}.min`), max: nullableNum(o["max"], `${where}.max`) };
}

function appearance(x: unknown): Appearance {
  const o = obj(x, "appearance");
  const out = { ...DEFAULT_APPEARANCE };
  for (const k of Object.keys(out) as (keyof Appearance)[]) {
    if (o[k] !== undefined) out[k] = num(o[k], `appearance.${k}`);
  }
  return out;
}

const CHANNEL_FIELDS = ["visible", "color", "window", "colormap", "range", "side"] as const;

function channelView(x: unknown, where: string): ChannelView {
  const o = obj(x, where);
  for (const k of Object.keys(o)) if (!(CHANNEL_FIELDS as readonly string[]).includes(k)) bad(`${where}.${k}`, "is not a field of a channel");
  const out: Record<string, unknown> = {};
  for (const k of CHANNEL_FIELDS) if (o[k] !== undefined) out[k] = o[k];
  if (out["window"] !== undefined) {
    const w = arr(out["window"], `${where}.window`);
    out["window"] = [num(w[0], `${where}.window[0]`), num(w[1], `${where}.window[1]`)];
    if (w.length !== 2) bad(`${where}.window`, "must be two numbers");
  }
  if (out["visible"] !== undefined) bool(out["visible"], `${where}.visible`);
  try {
    checkChannelView(out as ChannelView, where);
  } catch (e) {
    if (e instanceof StateError) bad(where, e.message.slice(where.length + 1));
    throw e;
  }
  return out as ChannelView;
}

const IMAGE_FIELDS = ["channels", "z", "t", "overview", "split"];

function imageView(x: unknown, where: string): ImageView {
  const o = obj(x, where);
  for (const k of Object.keys(o)) if (!IMAGE_FIELDS.includes(k)) bad(`${where}.${k}`, "is not a field of a picture's view");
  const channels: Record<string, ChannelView> = {};
  for (const [k, v] of Object.entries(obj(o["channels"], `${where}.channels`))) {
    if (!/^(0|[1-9][0-9]*)$/.test(k)) bad(`${where}.channels.${k}`, "is not a channel number");
    channels[k] = channelView(v, `${where}.channels.${k}`);
  }
  return { channels, ...stackFields(o, where, bad) };
}

/** The view state a text holds, or a `StateError` that says what is wrong. */
export function restoreState(text: string): ViewState {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new StateError("the saved view is not valid: it is not JSON");
  }
  const o = obj(raw, "the view");
  if (o["v"] !== STATE_VERSION) {
    throw new StateError(
      `the saved view is version ${String(o["v"])} and this viewer reads version ${STATE_VERSION}`,
    );
  }
  const hiddenRaw = obj(o["hidden"], "hidden");
  const hidden: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(hiddenRaw)) {
    hidden[k] = arr(v, `hidden.${k}`).map((l, i) => num(l, `hidden.${k}[${i}]`));
  }
  const paletteRaw = obj(o["palette"], "palette");
  const palette: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(paletteRaw)) {
    palette[k] = arr(v, `palette.${k}`).map((c, i) => str(c, `palette.${k}[${i}]`));
  }
  let selection: ViewState["selection"] = null;
  if (o["selection"] !== null) {
    const sel = obj(o["selection"], "selection");
    const n = num(sel["n"], "selection.n");
    const bytes = fromBase64(str(sel["data"], "selection.data"));
    if (bytes.length !== ((n + 31) >>> 5) * 4) bad("selection.data", `does not fit ${n} cells`);
    const words = new Uint32Array(bytes.length / 4);
    new Uint8Array(words.buffer).set(bytes);
    selection = { n, words };
  }
  const imageViews: Record<string, ImageView> = {};
  for (const [k, v] of Object.entries(obj(o["imageViews"], "imageViews"))) imageViews[k] = imageView(v, `imageViews.${k}`);
  return {
    v: STATE_VERSION,
    dataset: str(o["dataset"], "dataset"),
    page: str(o["page"], "page"),
    panels: arr(o["panels"], "panels").map((p, i) => panel(p, `panels[${i}]`)),
    filters: arr(o["filters"], "filters").map((f, i) => filter(f, `filters[${i}]`)),
    hidden,
    selection,
    appearance: appearance(o["appearance"]),
    palette,
    imageViews,
  };
}
