// How many tiles the views of the panels still wait for (`TileStats.waiting`, VIV-13i). A picture that is saved while a
// tile is on its way would hold the coarse level where the screen will soon hold the fine one; the page asks this (and
// its tile source's `idle()`) before it saves. The same count for both renderers: it only needs to know which tiles a
// view shows and whether the renderer was given them.
import { visibleTiles } from "@cnx/derive";
import type { Bounds } from "@cnx/state";
import type { PanelSpec } from "./renderer";
import { MAX_TILES_PER_DRAW } from "./tiletypes";
import type { TileKey } from "./tiletypes";

/** Tiles of the level a panel's view needs that `has` says were not given, over `panels`, a tile of a picture counted once. */
export function tilesWaiting(
  panels: Iterable<PanelSpec>,
  spaceOf: (space: string) => { bounds: Bounds; yDown: boolean } | undefined,
  dpr: number,
  has: (image: string, key: TileKey) => boolean,
): number {
  const missing = new Set<string>();
  for (const spec of panels) {
    const layer = spec.tiles;
    const camera = spec.camera;
    const space = spaceOf(spec.space);
    if (layer === undefined || camera.kind !== "2d" || space === undefined) continue;
    const channels = layer.rgb ? layer.channels.slice(0, 1) : layer.channels.filter((c) => c.visible);
    const { tiles } = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera, bounds: space.bounds, rect: spec.rect, yDown: space.yDown, dpr, maxTiles: MAX_TILES_PER_DRAW });
    for (const ref of tiles) {
      for (const ch of channels) {
        const key: TileKey = { ...ref, z: layer.plane.z, t: layer.plane.t, channel: ch.index };
        if (!has(layer.id, key)) missing.add(`${layer.id}|${key.level}|${key.x}|${key.y}|${key.z}|${key.t}|${key.channel}`);
      }
    }
  }
  return missing.size;
}
