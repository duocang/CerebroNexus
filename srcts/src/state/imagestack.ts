// The Z plane and time point, the overview and the split divider of a tiled picture (VIV-15, spec 8.3). Like every
// change of a view state these return a new object and leave the one they were given as it was. What is not there is
// the default: the first plane, the overview shown when the picture is not all in view, no divider. A picture that has
// nothing left to say is removed from `imageViews`.
import { StateError } from "./types";
import type { ChannelView, ImageView, SplitView, ViewState } from "./types";

/** Where the divider may be, as a share of the picture's width (the old Viewer kept it off the very edges). */
export const SPLIT_MIN = 0.01;
export const SPLIT_MAX = 0.99;
export const SPLIT_START = 0.5;

const isWhole = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 0;

export const clampSplit = (x: number): number => Math.min(SPLIT_MAX, Math.max(SPLIT_MIN, x));

/** The fields of a picture's view besides its channels that are allowed, each checked; `fail` says where and what and does not return. */
export function stackFields(o: Record<string, unknown>, where: string, fail: (where: string, what: string) => never): Omit<ImageView, "channels"> {
  const out: Omit<ImageView, "channels"> = {};
  for (const k of ["z", "t"] as const) {
    if (o[k] === undefined) continue;
    if (!isWhole(o[k])) fail(`${where}.${k}`, "must be a whole number from 0 up");
    out[k] = o[k] as number;
  }
  if (o["overview"] !== undefined) {
    if (typeof o["overview"] !== "boolean") fail(`${where}.overview`, "must be true or false");
    out.overview = o["overview"] as boolean;
  }
  const split = o["split"];
  if (split !== undefined) {
    if (split === null || typeof split !== "object" || Array.isArray(split)) fail(`${where}.split`, "must be an object");
    const sp = split as Record<string, unknown>;
    for (const k of Object.keys(sp)) if (k !== "on" && k !== "x") fail(`${where}.split.${k}`, "is not a field of a split");
    if (typeof sp["on"] !== "boolean") fail(`${where}.split.on`, "must be true or false");
    if (typeof sp["x"] !== "number" || !(sp["x"] >= SPLIT_MIN && sp["x"] <= SPLIT_MAX)) fail(`${where}.split.x`, `must be a number from ${SPLIT_MIN} to ${SPLIT_MAX}`);
    out.split = { on: sp["on"] as boolean, x: sp["x"] as number };
  }
  return out;
}

const EMPTY: Record<string, ChannelView> = Object.freeze({}) as Record<string, ChannelView>;

/** A picture's view put into the state; a view with nothing in it is not kept. */
function put(s: ViewState, key: string, view: ImageView): ViewState {
  const imageViews = { ...s.imageViews };
  if (Object.keys(view.channels).length === 0 && Object.keys(view).length === 1) delete imageViews[key];
  else imageViews[key] = view;
  return { ...s, imageViews };
}

/** The picture's view with some fields changed; `undefined` removes a field. The same state when nothing is different. */
function withFields(s: ViewState, key: string, patch: { [K in keyof Omit<ImageView, "channels">]: ImageView[K] | undefined }): ViewState {
  const old = s.imageViews[key];
  const next: Record<string, unknown> = { channels: old?.channels ?? EMPTY, ...old };
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (JSON.stringify(next[k]) === JSON.stringify(v)) continue;
    changed = true;
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  return changed ? put(s, key, next as unknown as ImageView) : s;
}

/** Moves to another Z plane and/or time point (0-based; the first is not kept). Only the fields given change. */
export function setPlane(s: ViewState, key: string, plane: { z?: number; t?: number }): ViewState {
  for (const [k, v] of Object.entries(plane)) if (v !== undefined && !isWhole(v)) throw new StateError(`${k} ${String(v)} is not a plane number`);
  return withFields(s, key, {
    ...(plane.z === undefined ? {} : { z: plane.z === 0 ? undefined : plane.z }),
    ...(plane.t === undefined ? {} : { t: plane.t === 0 ? undefined : plane.t }),
  });
}

/** Shows the overview again (`true`, the default) or puts it away. */
export const setOverview = (s: ViewState, key: string, shown: boolean): ViewState => withFields(s, key, { overview: shown ? undefined : false });

/** Puts the divider up or takes it down; it comes back where it was left. */
export function setSplit(s: ViewState, key: string, on: boolean): ViewState {
  const old = s.imageViews[key]?.split;
  if (on) return old?.on === true ? s : withFields(s, key, { split: { on: true, x: old?.x ?? SPLIT_START } });
  if (old === undefined || !old.on) return s;
  return withFields(s, key, { split: old.x === SPLIT_START ? undefined : { on: false, x: old.x } });
}

/** Moves the divider to a share of the picture's width (kept between `SPLIT_MIN` and `SPLIT_MAX`). */
export function setSplitX(s: ViewState, key: string, x: number): ViewState {
  if (!Number.isFinite(x)) throw new StateError(`${String(x)} is not a place for the divider`);
  const old: SplitView | undefined = s.imageViews[key]?.split;
  return withFields(s, key, { split: { on: old?.on ?? true, x: clampSplit(x) } });
}

/** Every channel of the picture as its author set it, the plane, the overview and the divider as they are. */
export function resetChannels(s: ViewState, key: string): ViewState {
  const old = s.imageViews[key];
  if (old === undefined || Object.keys(old.channels).length === 0) return s;
  return put(s, key, { ...old, channels: EMPTY });
}
