// What the renderer is given to draw a large, tiled, multi-channel picture (VIV-13, docs/rebuild/contracts.md "Tile
// layer"). Plain data. `render` may import `protocol`, `state` and `derive` only, so the samples a page gets from the
// store are described here again, field for field (`DecodedTile` below is the same shape as the store's). The
// geometry of a pyramid (`TileLevel`, `TileRef`) is `derive`'s (VIV-13b) and is used from there, not declared twice.
import type { TileLevel, TileRef } from "@cnx/derive";

export type { TileLevel, TileRef };

/** The sample types of a tiled picture. */
export type TileDtype = "u8" | "u16" | "u32" | "i8" | "i16" | "i32" | "f32";

export type TileSamples = Uint8Array | Uint16Array | Uint32Array | Int8Array | Int16Array | Int32Array | Float32Array;

/** The pixels of one channel's tile, rows from the top, samples interleaved; the same shape as the store's `DecodedTile`. */
export interface DecodedTile {
  width: number;
  /** Rows stored: the tile's height, or the rows of the strips present for a virtual tile. */
  height: number;
  samples: 1 | 3 | 4;
  data: TileSamples;
}

/** The nine colour scales of a channel (the old Viewer's 8.8.0 list), `colormaps.ts`. */
export type ColormapName = "viridis" | "magma" | "inferno" | "plasma" | "hot" | "jet" | "bone" | "copper" | "greys";

export interface TileChannel {
  /** The channel's number in the picture (the tile service's `c`). */
  index: number;
  visible: boolean;
  /** `#rrggbb`: the channel fades from black to this colour; ignored when `colormap` is set. */
  color: string;
  /** The window: a sample at or below `min` is black, at or above `max` is full. `min` is below `max`. */
  min: number;
  max: number;
  colormap: ColormapName | null;
  /** Which side of the split line the channel is drawn on; ignored without `split`. */
  side: "both" | "left" | "right";
}

/** A tiled picture placed in a panel (`PanelSpec.tiles`); the pages build it from the manifest and the view state. */
export interface TileLayer {
  /** Names the picture to `putTile`, `hasTile` and `dropTiles`. */
  id: string;
  /** `[a, b, c, d, e, f]`: a pixel `(x, y)` of level 0 lands at `(a x + c y + e, b x + d y + f)` of the space, shear included, user alignment included (the same meaning as `ImageLayer.matrix`). */
  matrix: readonly [number, number, number, number, number, number];
  /** 0 to 1, applied to the composed picture. */
  opacity: number;
  /** Level 0's size in pixels. */
  width: number;
  height: number;
  dtype: TileDtype;
  /** A colour picture of 8-bit red, green and blue (or red, green, blue and a fourth sample that is not used): one channel, no window or colour scale. */
  rgb: boolean;
  /** Level 0 first, each smaller than the one before. A level kept as strips is one tile wide: `tileW` is its width and `tileH` the rows of a virtual tile. */
  levels: readonly TileLevel[];
  /** An `rgb` picture has one entry (`index` 0); its `min`, `max`, `color` and `colormap` are not used. */
  channels: readonly TileChannel[];
  /** The Z plane and time point drawn, 0-based. */
  plane: { z: number; t: number };
  /** Where the split line is, as a distance along level 0's x axis in pixels; the line is vertical on the screen, through the point `(x, height / 2)` of level 0 (`tilesplit.ts`). */
  split?: { x: number };
}

/** One tile of one channel: the cache key of the renderer's copy of it. */
export interface TileKey extends TileRef {
  /** `level`, and the column `x` and row `y` of the tile in it (a strip level has column 0), are `TileRef`'s. */
  z: number;
  t: number;
  /** The channel's `index`. */
  channel: number;
}

/** What a tile cache counts. */
export interface TileSummary {
  /** Pictures that have tiles. */
  images: number;
  /** Tiles held, those the file has no data for included. */
  tiles: number;
  /** Bytes the held tiles take on the device (the budget is `TILE_BUDGET_BYTES`). */
  bytes: number;
  /** Tiles sent to the device, and tiles taken out to stay in the budget, since the renderer was made. */
  uploads: number;
  evictions: number;
  /** Tiles drawn in the last frame of the most recent panel. */
  drawn: number;
}

/** What `tileStats()` counts: the cache's own numbers and what the panels still wait for. */
export interface TileStats extends TileSummary {
  /**
   * Tiles of the level each panel's view needs, in its visible channels, that `putTile` has not been given yet (a tile
   * the file has not counts as given); a tile two panels show counts once. 0 means the view is complete: a picture
   * saved now holds every tile the screen will hold for this view (VIV-907). Panels with no tiles or with a 3D camera
   * count nothing.
   */
  waiting: number;
}

/** Bytes of tiles the renderer keeps (oldest unused go first, the coarsest level stays while it fits half of it). */
export const TILE_BUDGET_BYTES = 256 * 1024 * 1024;
/** More tiles than this to draw at once: a coarser level is used. */
export const MAX_TILES_PER_DRAW = 256;
/** Tile requests in flight at a time. */
export const MAX_INFLIGHT = 6;
/** Tiled pictures the renderer holds at once; one more is refused with a `RenderError`. */
export const TILE_IMAGE_LIMIT = 4;
/** Channels the Canvas 2D renderer composes at once. */
export const CANVAS2D_MAX_CHANNELS = 8;
