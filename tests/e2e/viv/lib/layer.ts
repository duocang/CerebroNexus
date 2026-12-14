// Shared by the page bundle and the node bundle: the tile layer a page builds from a manifest picture. The page of the
// Spatial view will do the same translation (VIV-19); here it is the one place both sides of the tests agree on.
import type { TileChannel, TileLayer } from "@cnx/render";
import type { TiledPicture } from "../../../../srcts/src/pages/spatial/tilesource";

export type Affine = readonly [number, number, number, number, number, number];
export const IDENTITY: Affine = [1, 0, 0, 1, 0, 0];

/** What a picture shows at first: the manifest's channels, no split, plane 0, 0. */
export function layerOf(picture: TiledPicture, matrix: Affine = IDENTITY): TileLayer {
  const channels: TileChannel[] = picture.rgb
    ? [{ index: 0, visible: true, color: "#ffffff", min: 0, max: 255, colormap: null, side: "both" }]
    : picture.channels.map((c, index) => ({ index, visible: c.visible, color: c.color, min: c.min, max: c.max, colormap: (c.colormap ?? null) as TileChannel["colormap"], side: "both" as const }));
  return {
    id: picture.id,
    matrix,
    opacity: 1,
    width: picture.width,
    height: picture.height,
    dtype: picture.dtype,
    rgb: picture.rgb,
    levels: picture.levels.map((l) => ({ width: l.width, height: l.height, tileW: l.tile_w, tileH: l.tile_h })),
    channels,
    plane: { z: 0, t: 0 },
  };
}

/** A change to what the layer shows: the same thing the channel controls (VIV-14) and the split and plane controls will do. */
export interface LayerEdit {
  channels?: Array<Partial<TileChannel> & { index: number }>;
  opacity?: number;
  split?: { x: number } | null;
  plane?: { z: number; t: number };
  /** Hide (false) or show (true) every channel. */
  all?: boolean;
}

export function applyEdit(layer: TileLayer, edit: LayerEdit): TileLayer {
  let channels = layer.channels;
  if (edit.all !== undefined) channels = channels.map((c) => ({ ...c, visible: edit.all as boolean }));
  if (edit.channels !== undefined) {
    channels = channels.map((c) => {
      const patch = edit.channels?.find((p) => p.index === c.index);
      return patch === undefined ? c : { ...c, ...patch };
    });
  }
  const { split: _old, ...rest } = layer;
  const split = edit.split === undefined ? layer.split : (edit.split ?? undefined);
  return { ...rest, channels, ...(edit.opacity === undefined ? {} : { opacity: edit.opacity }), ...(edit.plane === undefined ? {} : { plane: edit.plane }), ...(split === undefined ? {} : { split }) };
}
