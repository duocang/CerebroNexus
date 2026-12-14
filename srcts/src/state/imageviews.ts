// What the user chose for the tiled pictures (VIV-14, spec 8.3): which channels show, in what colour, over what window,
// along which colour scale. Like every change of a view state these return a new object and leave the one they were
// given as it was. A field of a channel that is not there is the author's preset, so putting a field back to the
// preset removes it, and a picture that has nothing left to say is removed too.
import { CHANNEL_COLORMAPS, StateError } from "./types";
import type { ChannelColormap, ChannelView, ImageView, ViewState } from "./types";

/** The key of a picture in `imageViews`: the section it is in and its id. */
export const imageViewKey = (section: string, image: string): string => `${section}/${image}`;

export const EMPTY_IMAGE_VIEW: ImageView = Object.freeze({ channels: Object.freeze({}) as Record<string, ChannelView> });

const HEX = /^#[0-9a-fA-F]{6}$/;

export const isChannelColormap = (x: unknown): x is ChannelColormap => typeof x === "string" && (CHANNEL_COLORMAPS as readonly string[]).includes(x);

/** The fields of a channel change that are allowed, each checked; `undefined` for a field means back to the preset. */
export type ChannelPatch = { [K in keyof ChannelView]: ChannelView[K] | undefined };

function checkChannel(index: number): void {
  if (!Number.isInteger(index) || index < 0) throw new StateError(`channel ${index} is not a channel number`);
}

/** Throws a `StateError` that says which field of a channel is wrong. */
export function checkChannelView(c: ChannelView, where: string): void {
  if (c.visible !== undefined && typeof c.visible !== "boolean") throw new StateError(`${where}.visible must be true or false`);
  if (c.color !== undefined && !(typeof c.color === "string" && HEX.test(c.color))) throw new StateError(`${where}.color must be a colour like #1a2b3c`);
  if (c.window !== undefined) {
    const w = c.window;
    if (!Array.isArray(w) || w.length !== 2 || !w.every((v) => typeof v === "number" && Number.isFinite(v))) throw new StateError(`${where}.window must be two numbers`);
    if (!((w[0] as number) < (w[1] as number))) throw new StateError(`${where}.window must have its low end below its high end`);
  }
  if (c.colormap !== undefined && c.colormap !== null && !isChannelColormap(c.colormap)) throw new StateError(`${where}.colormap must be null or one of ${CHANNEL_COLORMAPS.join(", ")}`);
  if (c.range !== undefined && c.range !== "data" && c.range !== "full") throw new StateError(`${where}.range must be "data" or "full"`);
  if (c.side !== undefined && c.side !== "both" && c.side !== "left" && c.side !== "right") throw new StateError(`${where}.side must be "both", "left" or "right"`);
}

const same = (a: ChannelView[keyof ChannelView], b: ChannelView[keyof ChannelView]): boolean => JSON.stringify(a) === JSON.stringify(b);

function merged(old: ChannelView | undefined, patch: ChannelPatch): ChannelView {
  const next: Record<string, unknown> = { ...old };
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) delete next[k];
    else next[k] = v;
  }
  return next as ChannelView;
}

function withView(s: ViewState, key: string, channels: Record<string, ChannelView>): ViewState {
  const imageViews = { ...s.imageViews };
  const view: ImageView = { ...imageViews[key], channels };
  // a picture with nothing left to say (no channel changed, and nothing else in its view) is not kept
  if (Object.keys(channels).length === 0 && Object.keys(view).length === 1) delete imageViews[key];
  else imageViews[key] = view;
  return { ...s, imageViews };
}

/** Changes some fields of some channels of one picture; the same object when nothing changes. */
export function setChannels(s: ViewState, key: string, indices: readonly number[], patch: ChannelPatch): ViewState {
  indices.forEach(checkChannel);
  const clean: ChannelView = merged(undefined, patch);
  checkChannelView(clean, `imageViews.${key}`);
  const before = s.imageViews[key]?.channels ?? EMPTY_IMAGE_VIEW.channels;
  const channels: Record<string, ChannelView> = { ...before };
  let changed = false;
  for (const i of indices) {
    const old = before[String(i)];
    const next = merged(old, patch);
    const unchanged = Object.keys(next).length === Object.keys(old ?? {}).length && Object.keys(next).every((k) => same(next[k as keyof ChannelView], old?.[k as keyof ChannelView]));
    if (unchanged) continue;
    changed = true;
    if (Object.keys(next).length === 0) delete channels[String(i)];
    else channels[String(i)] = next;
  }
  return changed ? withView(s, key, channels) : s;
}

export const setChannel = (s: ViewState, key: string, index: number, patch: ChannelPatch): ViewState => setChannels(s, key, [index], patch);

/** A picture as its author set it: everything the user chose of it is dropped. */
export function resetImageView(s: ViewState, key: string): ViewState {
  if (!(key in s.imageViews)) return s;
  const imageViews = { ...s.imageViews };
  delete imageViews[key];
  return { ...s, imageViews };
}

/** One channel as its author set it. */
export const resetChannel = (s: ViewState, key: string, index: number): ViewState =>
  setChannel(s, key, index, { visible: undefined, color: undefined, window: undefined, colormap: undefined, range: undefined, side: undefined });
