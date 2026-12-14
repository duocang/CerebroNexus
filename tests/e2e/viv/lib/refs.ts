// Node side: what a panel should look like (the reference of VIV-13a, one device pixel at a time) for a view the page
// was given, and the comparison of what the page read back with it.
import { visibleTiles } from "@cnx/derive";
import type { TileLayer, TileKey } from "@cnx/render";
import { cameraOf, compare, panelFromSpace } from "../../../../srcts/test/helpers/tile-plan";
import type { Bounds } from "../../../../srcts/test/helpers/tile-plan";
import { renderReference } from "../../../../srcts/test/helpers/tile-reference";
import type { TileFixture } from "../../../../srcts/test/helpers/tile-fixture";

export { compare };

/** A view of one panel: CSS pixels of the panel for one pixel of level 0, the centre in level-0 pixels. */
export interface ViewSpec {
  scale: number;
  center: [number, number];
  rotation?: number;
  flipX?: boolean;
}

export interface Reference {
  pixels: Uint8Array;
  /** The level the view picks. */
  level: number;
  /** The tiles the view needs (the chosen level and the coarsest) of the visible channels. */
  keys: TileKey[];
}

/** Device x of the split line: the point (x, height / 2) of level 0 through the layer's matrix and the panel's. */
function splitAt(layer: TileLayer, p: readonly number[], x: number): number {
  const m = layer.matrix;
  const y = layer.height / 2;
  const sx = m[0] * x + m[2] * y + m[4];
  const sy = m[1] * x + m[3] * y + m[5];
  return (p[0] as number) * sx + (p[2] as number) * sy + (p[4] as number);
}

export function reference(fix: TileFixture, layer: TileLayer, panel: { width: number; height: number }, dpr: number, v: ViewSpec): Reference {
  const bounds: Bounds = [[0, layer.width], [0, layer.height]];
  const view = { dpr, scale: v.scale, center: v.center, ...(v.rotation === undefined ? {} : { rotation: v.rotation }), ...(v.flipX === undefined ? {} : { flipX: v.flipX }) };
  const camera = cameraOf(view, bounds, panel);
  const shown = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera, bounds, rect: panel, yDown: true, dpr, maxTiles: 256 });
  const last = layer.levels.length - 1;
  // the line is where the layer's `split` puts it: the point (x, height / 2) of level 0 through the matrix and the panel
  const splitX = layer.split === undefined ? undefined : splitAt(layer, panelFromSpace(camera, dpr, bounds, panel), layer.split.x);
  const made = new Map<string, ReturnType<TileFixture["tile"]>>();
  const tile = (key: TileKey): ReturnType<TileFixture["tile"]> => {
    const name = `${key.level}/${key.x}/${key.y}/${key.z}/${key.t}/${key.channel}`;
    let t = made.get(name);
    if (t === undefined) {
      t = fix.tile(key);
      made.set(name, t);
    }
    return t;
  };
  const pixels = renderReference(layer, tile, {
    width: Math.round(panel.width * dpr),
    height: Math.round(panel.height * dpr),
    panelFromSpace: panelFromSpace(camera, dpr, bounds, panel),
    levels: shown.level === last ? [shown.level] : [shown.level, last],
    ...(splitX === undefined ? {} : { splitX }),
  });
  const refs = [...shown.tiles, ...shown.coarse];
  const keys = layer.channels.filter((c) => c.visible).flatMap((c) => refs.map((r) => ({ ...r, z: layer.plane.z, t: layer.plane.t, channel: c.index })));
  return { pixels, level: shown.level, keys };
}
