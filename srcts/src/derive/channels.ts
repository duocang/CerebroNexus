// The channels of a tiled picture as they are shown (VIV-14, spec 8.3): the author's preset (the manifest's `channels`)
// with what the user changed over it (`ImageView`). A field the user did not touch is the preset's. The result has the
// fields of `render`'s `TileChannel`, so a page can hand it on as it is. The sliders of the window, their ends and
// steps, and how a drag keeps the low end under the high end are here too, so that they are one thing for the panel and
// for the tests.
import { EMPTY_IMAGE_VIEW } from "@cnx/state";
import type { ChannelColormap, ChannelPatch, ChannelSide, ChannelView, ImageView } from "@cnx/state";
import { DeriveError } from "./columns";
import { memoize } from "./memo";

/** The sample types of a tiled picture (the manifest's `dtype`). */
export type ChannelDtype = "u8" | "u16" | "u32" | "i8" | "i16" | "i32" | "f32";

/** What the author set for a channel: the manifest's `channels` entry. */
export interface ChannelPreset {
  name: string;
  color: string;
  visible: boolean;
  min: number;
  max: number;
  colormap: ChannelColormap | null;
}

/** A channel as it is drawn and as the panel shows it. */
export interface ChannelSetting extends ChannelPreset {
  /** The channel's number in the picture. */
  index: number;
  /** What the window sliders span: the data's range or the sample type's. */
  range: "data" | "full";
  /**
   * Which side of the divider the channel is drawn on: `both` without a split. With one, the side of a ticked channel
   * (`visible` is then "on either side").
   */
  side: ChannelSide;
  /**
   * The two ticks of the channel list: drawn on the left of the divider, and on its right. Without a split the one
   * tick is `left` (`visible`); a channel ticked only on the right is not drawn then, as in the old Viewer, where the
   * right tick kept its value until the divider came back.
   */
  left: boolean;
  right: boolean;
}

const resolve = memoize((preset: readonly ChannelPreset[], view: ImageView): readonly ChannelSetting[] => {
  for (const k of Object.keys(view.channels)) {
    if (Number(k) >= preset.length) throw new DeriveError(`the view has a setting for channel ${k}, and the picture has ${preset.length} channels`);
  }
  const split = view.split?.on === true;
  return preset.map((p, index) => {
    const v: ChannelView | undefined = view.channels[String(index)];
    const [min, max] = v?.window ?? [p.min, p.max];
    if (!(min < max)) throw new DeriveError(`channel ${index} (${p.name}): the window ${min} to ${max} must have its low end below its high end`);
    const ticked = v?.visible ?? p.visible;
    const side = v?.side ?? "both";
    const left = ticked && side !== "right";
    const right = ticked && side !== "left";
    return {
      index,
      name: p.name,
      visible: split ? ticked : left,
      color: v?.color ?? p.color,
      min,
      max,
      colormap: v?.colormap !== undefined ? v.colormap : p.colormap,
      range: v?.range ?? "data",
      side: split ? side : ("both" as const),
      left,
      right,
    };
  });
});

/**
 * The channels of a picture as shown: the preset, with the user's choices over it. The same inputs give the same
 * array. A choice for a channel the picture does not have, or a window with its ends the wrong way round, is an error.
 */
export const resolveChannels = (preset: readonly ChannelPreset[], view: ImageView | undefined): readonly ChannelSetting[] =>
  resolve(preset, view ?? EMPTY_IMAGE_VIEW);

/** The channels that are drawn. */
export const shownChannels = (channels: readonly ChannelSetting[]): readonly ChannelSetting[] => channels.filter((c) => c.visible);

const RANGE: Record<ChannelDtype, readonly [number, number]> = {
  u8: [0, 255],
  i8: [-128, 127],
  u16: [0, 65535],
  i16: [-32768, 32767],
  u32: [0, 4294967295],
  i32: [-2147483648, 2147483647],
  f32: [0, 1],
};

/** Every value a sample type holds; for a float, 0 to 1 (as the old Viewer). */
export const dtypeRange = (dtype: ChannelDtype): readonly [number, number] => RANGE[dtype];

/** What a channel's data spans, for the sliders: `dataMin` and `dataMax` of a channel whose tiles have been read. */
export interface DataSpan {
  dataMin: number;
  dataMax: number;
}

/**
 * The two ends of the window sliders of a channel: the type's whole range with `range: "full"`; otherwise the data's
 * own, widened to hold the window (and the type's whole range until the data has been read). Whole numbers for an
 * integer type.
 */
export function sliderRange(dtype: ChannelDtype, channel: Pick<ChannelSetting, "min" | "max" | "range">, span: DataSpan | undefined): readonly [number, number] {
  const full = RANGE[dtype];
  if (channel.range === "full") return full;
  let lo = span !== undefined ? Math.min(span.dataMin, channel.min) : full[0];
  let hi = span !== undefined ? Math.max(span.dataMax, channel.max) : full[1];
  if (dtype !== "f32") {
    lo = Math.floor(lo);
    hi = Math.ceil(hi);
  }
  return hi > lo ? [lo, hi] : [lo, lo + 1];
}

/** How far one step of a slider goes: 1 for whole numbers, a thousandth of the range for a float. */
export const sliderStep = (dtype: ChannelDtype, range: readonly [number, number]): number => (dtype === "f32" ? (range[1] - range[0]) / 1000 : 1);

/**
 * The window after one end is dragged to `value`: the other end stays, and the dragged one cannot pass it (it stops one
 * step short, the way the old Viewer's sliders did).
 */
export function dragWindow(window: readonly [number, number], end: "min" | "max", value: number, step: number): readonly [number, number] {
  let [lo, hi] = window;
  if (end === "min") lo = value;
  else hi = value;
  if (hi <= lo) {
    if (end === "min") lo = hi - step;
    else hi = lo + step;
  }
  return [lo, hi];
}

/** A window end as the panel writes it: four significant digits for a small number, whole numbers from a thousand up (the old Viewer wrote 65535 as 65540). */
const endText = (v: number): string => (Math.abs(v) >= 1000 ? String(Math.round(v)) : String(+v.toPrecision(4)));

/** The window as the panel writes it, the two ends joined by an en dash. */
export const windowText = (window: readonly [number, number]): string => `${endText(window[0])}–${endText(window[1])}`;

/**
 * What a tick does to a channel: `left` or `right` is the tick that was pressed. Without a split there is one tick, and
 * it is for the whole picture (both sides). With one, a side changes alone: a channel ticked on both sides, unticked
 * on one, is on the other side only; unticked on both is not drawn.
 */
export function tickPatch(channel: Pick<ChannelSetting, "left" | "right">, tick: "left" | "right", on: boolean, split: boolean): ChannelPatch {
  const left = split && tick === "right" ? channel.left : on;
  const right = split && tick === "left" ? channel.right : on;
  if (left && right) return { visible: true, side: undefined };
  if (!left && !right) return { visible: false, side: undefined };
  return { visible: true, side: left ? "left" : "right" };
}
