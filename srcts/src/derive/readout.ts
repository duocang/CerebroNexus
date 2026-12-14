// What is under the pointer and how long the scale bar is (VIV-14, VIV-110, VIV-111, spec 8.2). The value of a channel
// at a place in the picture is read from the finest level that has that part of the picture; the pointer's place in
// the panel goes through the camera and the picture's matrix to a place in the picture.
import { axesFor, fitScale, panelToData } from "@cnx/state";
import type { Bounds, Camera2D, Size } from "@cnx/state";
import type { Affine } from "./placement";
import type { TileLevel } from "./tiles";

/** The picture as the panel shows it. */
export interface PicturePlace {
  /** Pixel of level 0 to the space's coordinates, the user's alignment included. */
  matrix: Affine;
  /** Level 0's size in pixels. */
  width: number;
  height: number;
  camera: Camera2D;
  bounds: Bounds;
  /** The panel's size in CSS pixels. */
  rect: Size;
  yDown: boolean;
}

/**
 * The place in the picture under a panel pixel (CSS pixels from the panel's top left), as parts of the picture's width
 * and height, each from 0 up to but not including 1; `null` when the pixel is outside the picture or the picture's
 * matrix cannot be undone.
 */
export function pointerOnPicture(place: PicturePlace, px: number, py: number): { u: number; v: number } | null {
  const [x, y] = panelToData(place.camera, place.bounds, place.rect, place.yDown, px, py);
  const [a, b, c, d, e, f] = place.matrix;
  const det = a * d - b * c;
  if (!(Math.abs(det) > 0) || !Number.isFinite(det)) return null;
  const px0 = (d * (x - e) - c * (y - f)) / det;
  const py0 = (-b * (x - e) + a * (y - f)) / det;
  const u = px0 / place.width;
  const v = py0 / place.height;
  return u >= 0 && u < 1 && v >= 0 && v < 1 ? { u, v } : null;
}

/** A sample of one channel at one place, or `null` while no level that has the place has been read. */
export interface ChannelValue {
  channel: number;
  value: number | null;
}

/** A tile of one channel as the read-out needs it: its stored width and the samples. */
export interface ReadTile {
  width: number;
  height: number;
  data: ArrayLike<number>;
}

/** Where a place of the picture is in one level: the tile (column `x`, row `y`) and the pixel in it. */
export interface ReadSpot {
  level: number;
  x: number;
  y: number;
  /** Row, then column, of the pixel in the tile. */
  row: number;
  col: number;
}

/** The pixel of every level that covers the place `(u, v)` (parts of the picture), finest level first. */
export function spotsAt(levels: readonly TileLevel[], u: number, v: number): ReadSpot[] {
  return levels.map((lv, level) => {
    const px = Math.min(lv.width - 1, Math.floor(u * lv.width));
    const py = Math.min(lv.height - 1, Math.floor(v * lv.height));
    const x = Math.floor(px / lv.tileW);
    const y = Math.floor(py / lv.tileH);
    return { level, x, y, row: py - y * lv.tileH, col: px - x * lv.tileW };
  });
}

/**
 * The sample of each channel at the place `(u, v)`, from the finest level whose tile for it is at hand. `tileAt` gives
 * the tile of a channel (`null` when the file has none, `undefined` when it has not been read), and is asked finest
 * level first and only as far as the first level that answers.
 */
export function valuesAt(
  levels: readonly TileLevel[],
  channels: readonly number[],
  u: number,
  v: number,
  tileAt: (channel: number, level: number, x: number, y: number) => ReadTile | null | undefined,
): ChannelValue[] {
  const spots = spotsAt(levels, u, v);
  return channels.map((channel) => {
    for (const s of spots) {
      const tile = tileAt(channel, s.level, s.x, s.y);
      if (tile === null || tile === undefined) continue;
      const at = s.row * tile.width + s.col;
      if (s.row < tile.height && at < tile.data.length) return { channel, value: tile.data[at] as number };
    }
    return { channel, value: null };
  });
}

/** The tiles the read-out may need for the place `(u, v)`: one per level, finest first (to ask for, before `valuesAt`). */
export const tilesAt = (levels: readonly TileLevel[], u: number, v: number): { level: number; x: number; y: number }[] =>
  spotsAt(levels, u, v).map(({ level, x, y }) => ({ level, x, y }));

/** A value as the read-out writes it: six significant digits, an ellipsis while it is not there. */
export const valueText = (value: number | null): string => (value === null ? "…" : String(+Number(value).toPrecision(6)));

// ---- the scale bar ---------------------------------------------------------------------------------------------------

/** A scale bar: the label (`"200 µm"`) and its length in CSS pixels. */
export interface ScaleBar {
  label: string;
  widthPx: number;
}

/** 1, 2 or 5 times a power of ten, the largest that is not above `length`. */
export function niceLength(length: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(length)));
  for (const k of [10, 5, 2, 1]) if (k * p <= length) return k * p;
  return p;
}

/** CSS pixels one pixel of the picture's level 0 spans along its x axis (the picture's matrix and the camera together). */
export function cssPerPixel(place: Pick<PicturePlace, "matrix" | "camera" | "bounds" | "rect">): number {
  const axes = axesFor(place.camera, fitScale(place.bounds, place.rect), false);
  return axes.s * Math.hypot(place.matrix[0], place.matrix[1]);
}

/** The picture's pixel size, from the manifest's `physical_size` (`x` is the size of a pixel along x, in `unit`). */
export interface PixelSize {
  x: number;
  unit: string;
}

/** The longest bar of a nice length that is at most `maxPx` wide, or `null` when the picture's pixel size is not known or the picture is not on screen. */
export function scaleBar(size: PixelSize | null, cssPerLevel0Pixel: number, maxPx = 110): ScaleBar | null {
  if (size === null || !(size.x > 0) || !(cssPerLevel0Pixel > 0) || !Number.isFinite(cssPerLevel0Pixel)) return null;
  const perCss = size.x / cssPerLevel0Pixel;
  const length = niceLength(perCss * maxPx);
  let shown = length;
  let unit = size.unit === "" ? "µm" : size.unit;
  if ((unit === "µm" || unit === "um") && length >= 1000) {
    shown = length / 1000;
    unit = "mm";
  }
  return { label: `${+shown.toPrecision(3)} ${unit}`, widthPx: Math.round(length / perCss) };
}
