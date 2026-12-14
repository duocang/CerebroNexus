// What the renderer is told about a tiled picture and its overview, from the manifest's picture and the user's choices
// in `imageViews` (VIV-15): the channels with their sides, the plane, and the divider's place in level 0's pixels for the
// picture's `TileLayer`; and the overview as a second panel that shows the same picture whole. The page (VIV-19) puts the
// result into `PanelSpec.tiles`; nothing here draws.
import { resolveChannels, resolvePlane, splitPixel } from "@cnx/derive";
import type { ChannelSetting, OverviewPlace } from "@cnx/derive";
import type { PanelSpec, Rect, TileChannel, TileLayer } from "@cnx/render";
import type { ImageView } from "@cnx/state";
import type { ControlImage } from "./channelcontrol";

/** The picture as the manifest lists it, with its width (the divider's share is of it). */
export type PictureInfo = ControlImage & { width: number };

/** The parts of a `TileLayer` that the user's choices decide. */
export interface LayerChoices {
  channels: TileChannel[];
  plane: { z: number; t: number };
  /** Only with the divider up, and never for a colour picture (it has one channel and no sides). */
  split?: { x: number };
  /** The channels as the panel shows them, with their ticks. */
  settings: readonly ChannelSetting[];
}

export const tileChannel = (c: ChannelSetting): TileChannel => ({ index: c.index, visible: c.visible, color: c.color, min: c.min, max: c.max, colormap: c.colormap, side: c.side });

/** The channels, the plane and the divider of a picture for a view; a plane the picture does not have is an error. */
export function layerChoices(image: PictureInfo, view: ImageView | undefined): LayerChoices {
  const settings = resolveChannels(image.channels, view);
  const split = !image.rgb && view?.split?.on === true ? { x: splitPixel(view.split.x, image.width) } : undefined;
  return { channels: settings.map(tileChannel), plane: resolvePlane(image, view), ...(split === undefined ? {} : { split }), settings };
}

/**
 * The picture for the overview: the same plane and channels, the ones ticked for the left of a divider (the overview is
 * not split, as in the old Viewer), drawn whole and not faded.
 */
export function overviewLayer(layer: TileLayer): TileLayer {
  const { split: _split, ...rest } = layer;
  return { ...rest, opacity: 1, channels: layer.channels.map((c) => ({ ...c, visible: c.visible && c.side !== "right", side: "both" as const })) };
}

/**
 * The overview as a panel of the renderer: the main panel's space and colouring with no point drawn (`share` 0), the
 * picture (`tiles` and `image`) whole, in the box `rect` (CSS pixels from the canvas's top left) with `background` behind it.
 */
export function overviewPanel(main: PanelSpec, ov: OverviewPlace, rect: Rect, background: string): PanelSpec {
  return {
    space: main.space,
    rect,
    camera: ov.camera,
    coloring: main.coloring,
    size: 1,
    opacity: 1,
    share: 0,
    background,
    ...(main.image === undefined ? {} : { image: { ...main.image, opacity: 1 } }),
    ...(main.tiles === undefined ? {} : { tiles: overviewLayer(main.tiles) }),
  };
}
