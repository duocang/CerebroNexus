// Composing a tiled picture on the CPU, one device pixel at a time (VIV-13h, spec 8.7, contracts "Tile layer"). Each
// pixel of the panel is taken back to the sample of every visible channel it shows (nearest, no filtering): the window
// takes the sample to 0 to 255, a 256-entry table gives its colour, and the channels add, each of red, green and blue
// stopping at 255. It is a loop over the pixels of the panel, whatever the zoom is, and only over the tiles the pixels
// fall in, which are the ones of the view. No browser object is used here: the result is a block of bytes.
import { colormapBytes, fadeBytes } from "./colormaps";
import { parseColor } from "./palette";
import type { DecodedTile, TileChannel, TileKey, TileLayer } from "./tiletypes";

/** `[a, b, c, d, e, f]`: `X = a x + c y + e`, `Y = b x + d y + f`. */
export type Map2 = readonly [number, number, number, number, number, number];

/** The tiles composing reads: a tile, `null` for one the file has not got, `undefined` for one that has not arrived. */
export interface TileSource {
  get(image: string, key: TileKey): DecodedTile | null | undefined;
}

export interface Composition {
  layer: TileLayer;
  source: TileSource;
  /** The panel in device pixels. */
  width: number;
  height: number;
  /** The centre of a device pixel of the panel (`x + 0.5`, `y + 0.5`, from its top left) to a pixel of level 0 of the picture. */
  toPicture: Map2;
  /** The levels to try for each pixel and channel, finest first. */
  levels: readonly number[];
  /** The channels to draw, in order (already limited to what is shown). */
  channels: readonly TileChannel[];
  /** Panel x (device pixels) of the vertical split line, if the picture has one. */
  splitX?: number | undefined;
}

export interface Composed {
  /** RGBA, rows from the top, not premultiplied (what `ImageData` takes): opaque inside the picture, transparent elsewhere. */
  rgba: Uint8ClampedArray;
  /** The tiles (of any channel) that gave at least one pixel, as the names `touch` was given. */
  touched: number;
}

/** `m` after `n`: first `n`, then `m`. */
export function compose(m: Map2, n: Map2): Map2 {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

export function invert(m: Map2): Map2 {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (!(Math.abs(det) > 0) || !Number.isFinite(det)) throw new Error("a matrix that cannot be inverted");
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** What a channel adds for each level 0 to 255 of its window: red, green and blue (the scale's table, or black up to the channel's colour). */
function tableOf(channel: TileChannel): Uint8Array {
  if (channel.colormap !== null) return colormapBytes(channel.colormap);
  const [r, g, b] = parseColor(channel.color);
  return fadeBytes([r, g, b]);
}

/** One level a channel is looked up in, and the tile the last pixel fell in (neighbouring pixels mostly share it). */
interface Slot {
  level: number;
  width: number;
  height: number;
  tileW: number;
  tileH: number;
  tx: number;
  ty: number;
  tile: DecodedTile | null | undefined;
}

/** Called with each tile that gave pixels, once per tile and channel: `touch(level, x, y, channel)`. */
export type Touch = (level: number, x: number, y: number, channel: number) => void;

export function composeTiles(input: Composition, touch?: Touch): Composed {
  const { layer, source, width, height, toPicture, levels, channels, splitX } = input;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const [a, b, c, d, e, f] = toPicture;
  const top = layer.dtype === "u16" ? 255 / 65535 : 1;
  const W = layer.width;
  const H = layer.height;
  const touched = new Set<string>();
  for (const ch of channels) {
    const table = layer.rgb ? null : tableOf(ch);
    const range = ch.max - ch.min;
    const slots: Slot[] = levels.map((level) => {
      const lv = layer.levels[level] as TileLayer["levels"][number];
      return { level, width: lv.width, height: lv.height, tileW: lv.tileW, tileH: lv.tileH, tx: -1, ty: -1, tile: undefined };
    });
    const key: TileKey = { level: 0, x: 0, y: 0, z: layer.plane.z, t: layer.plane.t, channel: ch.index };
    for (let py = 0; py < height; py++) {
      const Y = py + 0.5;
      for (let px = 0; px < width; px++) {
        const X = px + 0.5;
        if (splitX !== undefined && ((ch.side === "left" && X >= splitX) || (ch.side === "right" && X < splitX))) continue;
        const u = a * X + c * Y + e;
        const v = b * X + d * Y + f;
        if (!(u >= 0 && v >= 0 && u < W && v < H)) continue;
        for (const slot of slots) {
          const ix = Math.floor((u * slot.width) / W);
          const iy = Math.floor((v * slot.height) / H);
          if (ix < 0 || iy < 0 || ix >= slot.width || iy >= slot.height) continue;
          const tx = Math.floor(ix / slot.tileW);
          const ty = Math.floor(iy / slot.tileH);
          if (tx !== slot.tx || ty !== slot.ty) {
            slot.tx = tx;
            slot.ty = ty;
            key.level = slot.level;
            key.x = tx;
            key.y = ty;
            slot.tile = source.get(layer.id, key);
            if (slot.tile != null) {
              const name = `${slot.level}|${tx}|${ty}|${ch.index}`;
              if (!touched.has(name)) {
                touched.add(name);
                touch?.(slot.level, tx, ty, ch.index);
              }
            }
          }
          const tile = slot.tile;
          if (tile === undefined) continue;
          if (tile === null) break;
          const lx = ix - tx * slot.tileW;
          const ly = iy - ty * slot.tileH;
          if (ly >= tile.height || lx >= tile.width) break;
          const at = (ly * tile.width + lx) * tile.samples;
          const o = (py * width + px) * 4;
          if (table === null) {
            rgba[o] = (rgba[o] as number) + Math.round((tile.data[at] as number) * top);
            rgba[o + 1] = (rgba[o + 1] as number) + Math.round((tile.data[at + 1] as number) * top);
            rgba[o + 2] = (rgba[o + 2] as number) + Math.round((tile.data[at + 2] as number) * top);
          } else {
            const w = ((tile.data[at] as number) - ch.min) / range;
            const k = Math.floor((w < 0 ? 0 : w > 1 ? 1 : w) * 255 + 0.5) * 4;
            rgba[o] = (rgba[o] as number) + (table[k] as number);
            rgba[o + 1] = (rgba[o + 1] as number) + (table[k + 1] as number);
            rgba[o + 2] = (rgba[o + 2] as number) + (table[k + 2] as number);
          }
          rgba[o + 3] = 255;
          break;
        }
      }
    }
  }
  return { rgba, touched: touched.size };
}
