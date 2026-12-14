// A tiled picture in a panel of the Canvas 2D renderer (VIV-13h, spec 8.7): the picture is composed on the CPU at the
// panel's own resolution (`canvas2dtilecompose.ts`), kept as a canvas, and drawn under the points like a `rgb` picture.
// What is composed is remembered per panel. A frame that changes only the opacity, or draws the same view again, draws
// the remembered canvas. While the camera is moving the last composition is drawn moved and scaled to the new view
// instead of a new one (so a drag costs a blit, not a composition); the panel is drawn again once the camera has been
// still for `settleMs`, which is the caller's timer. A change of window, colour, scale, channel or plane, and a tile
// that arrives, compose again; none of that asks the page for anything.
import { visibleTiles } from "@cnx/derive";
import { axes2d } from "@cnx/state";
import type { Bounds } from "@cnx/state";
import { composeTiles, compose, invert } from "./canvas2dtilecompose";
import type { Map2 } from "./canvas2dtilecompose";
import type { Ctx } from "./canvas2dpoints";
import type { TileStore } from "./canvas2dtilestore";
import type { PanelSpec } from "./renderer";
import { CANVAS2D_MAX_CHANNELS, MAX_TILES_PER_DRAW } from "./tiletypes";
import type { TileChannel, TileKey } from "./tiletypes";

interface Composition {
  canvas: HTMLCanvasElement | OffscreenCanvas;
  /** What was composed, apart from the view: the layer without its opacity, and how often its tiles changed. */
  content: string;
  /** Where the view put the space, in device pixels of the canvas; the panel's own size and place. */
  view: string;
  from: Map2;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What drawing a panel's tiles did. */
export interface TilesPainted {
  /** True when the old composition was drawn moved to a camera that was still moving: the panel has to be drawn again when it stops. */
  stale: boolean;
  /** Channels drawn and channels shown, when the shown ones were more than `CANVAS2D_MAX_CHANNELS`. */
  channels: { drawn: number; of: number } | null;
}

const NOTHING: TilesPainted = { stale: false, channels: null };

function makeCanvas(width: number, height: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(width, height);
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

export class TilePainter {
  private readonly made = new Map<string, Composition>();
  /** Compositions made since the painter was made (a frame that draws a remembered one does not count). */
  composes = 0;

  constructor(private readonly store: TileStore) {}

  /** Draws the tiles of `spec` in the panel `id`; `g` is clipped to the panel. Only a 2D camera shows tiles. */
  paint(g: Ctx, id: string, spec: PanelSpec, space: { bounds: Bounds; yDown: boolean }, dpr: number, moving: boolean): TilesPainted {
    const layer = spec.tiles;
    const camera = spec.camera;
    if (layer === undefined || camera.kind !== "2d") return NOTHING;
    const rect = spec.rect;
    const x = Math.round(rect.x * dpr);
    const y = Math.round(rect.y * dpr);
    const width = Math.round(rect.width * dpr);
    const height = Math.round(rect.height * dpr);
    if (width <= 0 || height <= 0) return NOTHING;
    // the space to the device pixels of the whole canvas
    const v = axes2d(camera, space.bounds, rect, space.yDown);
    const from: Map2 = [
      dpr * v.ux,
      -dpr * v.vx,
      dpr * v.uy,
      -dpr * v.vy,
      dpr * (rect.x + rect.width / 2 - v.ux * camera.cx - v.uy * camera.cy),
      dpr * (rect.y + rect.height / 2 + v.vx * camera.cx + v.vy * camera.cy),
    ];
    const content = JSON.stringify([{ ...layer, opacity: 0 }, this.store.changesOf(layer.id)]);
    const view = JSON.stringify([from, x, y, width, height]);
    const shown = layer.rgb ? layer.channels.slice(0, 1) : layer.channels.filter((c) => c.visible);
    const drawn = shown.slice(0, CANVAS2D_MAX_CHANNELS);
    const channels = shown.length > drawn.length ? { drawn: drawn.length, of: shown.length } : null;

    let kept = this.made.get(id);
    if (kept !== undefined && kept.content === content && kept.view === view) {
      this.draw(g, kept, layer.opacity, null);
      return { stale: false, channels };
    }
    if (moving && kept !== undefined && kept.width === width && kept.height === height) {
      this.draw(g, kept, layer.opacity, from);
      return { stale: true, channels };
    }
    kept = this.build(id, kept, layer, camera, space, rect, dpr, { x, y, width, height }, from, drawn);
    kept.content = content;
    kept.view = view;
    this.draw(g, kept, layer.opacity, null);
    return { stale: false, channels };
  }

  /** Forgets what was composed for a panel that is gone or shows no tiles. */
  forget(id: string): void {
    this.made.delete(id);
    this.store.unpin(id);
  }

  clear(): void {
    this.made.clear();
  }

  private build(
    id: string,
    old: Composition | undefined,
    layer: NonNullable<PanelSpec["tiles"]>,
    camera: Extract<PanelSpec["camera"], { kind: "2d" }>,
    space: { bounds: Bounds; yDown: boolean },
    rect: PanelSpec["rect"],
    dpr: number,
    box: { x: number; y: number; width: number; height: number },
    from: Map2,
    channels: readonly TileChannel[],
  ): Composition {
    this.composes += 1;
    const { level } = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera, bounds: space.bounds, rect, yDown: space.yDown, dpr, maxTiles: MAX_TILES_PER_DRAW });
    const last = layer.levels.length - 1;
    // the tiles of the level the view needs, and under them the coarsest level, which is what is there while those come
    const levels = level < last ? [level, last] : [level];
    const toPicture = compose(invert(layer.matrix), compose(invert(from), [1, 0, 0, 1, box.x, box.y]));
    // the split line is the vertical line through the picture's point (split.x, middle of the height)
    let splitX: number | undefined;
    if (layer.split !== undefined) {
      const [a, , c, , e] = compose(from, layer.matrix);
      splitX = a * layer.split.x + c * (layer.height / 2) + e - box.x;
    }
    const touched: TileKey[] = [];
    const { rgba } = composeTiles({ layer, source: this.store, width: box.width, height: box.height, toPicture, levels, channels, splitX }, (l, tx, ty, channel) => {
      touched.push({ level: l, x: tx, y: ty, z: layer.plane.z, t: layer.plane.t, channel });
    });
    this.store.pin(id, layer.id, touched);
    this.store.drawn = touched.length;
    const canvas = old !== undefined && old.width === box.width && old.height === box.height ? old.canvas : makeCanvas(box.width, box.height);
    const target = canvas.getContext("2d") as Ctx;
    target.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, box.width, box.height), 0, 0);
    const made: Composition = { canvas, content: "", view: "", from, ...box };
    this.made.set(id, made);
    return made;
  }

  /** The composition on `g`, in its own place, or, given the view it is to be drawn for, moved to that view. */
  private draw(g: Ctx, made: Composition, opacity: number, now: Map2 | null): void {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (now !== null) {
      const [a, b, c, d, e, f] = compose(now, invert(made.from));
      g.transform(a, b, c, d, e, f);
    }
    g.globalAlpha = opacity;
    g.imageSmoothingEnabled = false;
    g.drawImage(made.canvas as CanvasImageSource, made.x, made.y);
    g.restore();
  }
}
