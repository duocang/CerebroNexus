// The reference for what a tiled picture looks like (VIV-13): one device pixel at a time, going backwards from the
// pixel to the sample it shows. It is the picture the WebGL2 and Canvas 2D renderers are compared with, so it shares
// no code with them (only the 256-entry colour scale table, which has its own test against the old Viewer's numbers).
// It draws what docs/rebuild/contracts.md "Tile layer" says:
//   - a pixel of the panel is looked up at its centre; the picture's matrix and the panel's matrix are inverted;
//   - the sample is the one whose pixel contains the point (nearest, no filtering), in the first level of `levels` that has
//     the tile, for each channel on its own; a level's pixels outside its width and height are not drawn, so the part of a
//     tile stored beyond them never shows;
//   - the sample goes through the window to 0 to 255 (`floor(v 255 + 0.5)`), then through the 256-entry table of the
//     colour scale, or, with no colour scale, through black to the channel's colour (a sample at or below `min` adds nothing);
//   - the channels add, each of red, green and blue stopping at 255; inside the picture the result is opaque;
//   - `opacity` scales that result and it lies over the background.
import { colormapBytes } from "@cnx/render";
import type { DecodedTile, TileChannel, TileKey, TileLayer } from "@cnx/render";

export type Affine = readonly [number, number, number, number, number, number];

export interface ReferenceView {
  /** Device pixels. */
  width: number;
  height: number;
  /** A point `(x, y)` of the space lands at the device pixel `(a x + c y + e, b x + d y + f)`, from the top left of the panel. */
  panelFromSpace: Affine;
  /** The levels to try for each pixel and channel, finest first; default `[0]`. */
  levels?: readonly number[];
  /** RGBA bytes, premultiplied, under the picture; default transparent. */
  background?: readonly [number, number, number, number];
  /** Device x of a vertical split line: a channel on the `left` side is not drawn from it on, one on the `right` side not before it. */
  splitX?: number;
}

/** `undefined`: the tile has not arrived (the next level is tried). `null`: the file has no tile (nothing is drawn). */
export type TileLookup = (key: TileKey) => DecodedTile | null | undefined;

export function invert(m: Affine): Affine {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (det === 0) throw new Error("a matrix that is not invertible");
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

export function apply(m: Affine, x: number, y: number): [number, number] {
  return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
}

const hex = (color: string): [number, number, number] => {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (m === null) throw new Error(`not a colour: ${color}`);
  return [parseInt(m[1] as string, 16), parseInt(m[2] as string, 16), parseInt(m[3] as string, 16)];
};

/** A sample taken to 0 to 255 through the window `[min, max]`. */
export function level255(sample: number, min: number, max: number): number {
  const v = (sample - min) / (max - min);
  return Math.floor((v < 0 ? 0 : v > 1 ? 1 : v) * 255 + 0.5);
}

/** The colour (red, green, blue, 0 to 255) of one sample of one channel; `null` where it adds nothing. */
export function channelColor(ch: TileChannel, sample: number, tables: Map<string, Uint8Array>): [number, number, number] | null {
  const k = level255(sample, ch.min, ch.max);
  if (ch.colormap !== null) {
    let table = tables.get(ch.colormap);
    if (table === undefined) {
      table = colormapBytes(ch.colormap);
      tables.set(ch.colormap, table);
    }
    return [table[k * 4] as number, table[k * 4 + 1] as number, table[k * 4 + 2] as number];
  }
  if ((sample - ch.min) / (ch.max - ch.min) <= 0) return null;
  const [r, g, b] = hex(ch.color);
  return [Math.round((r * k) / 255), Math.round((g * k) / 255), Math.round((b * k) / 255)];
}

/** RGBA bytes, premultiplied, rows from the top, of the panel. */
export function renderReference(layer: TileLayer, tile: TileLookup, view: ReferenceView): Uint8Array {
  const out = new Uint8Array(view.width * view.height * 4);
  const space = invert(view.panelFromSpace);
  const picture = invert(layer.matrix);
  const levels = view.levels ?? [0];
  const bg = view.background ?? [0, 0, 0, 0];
  const tables = new Map<string, Uint8Array>();
  const channels = layer.rgb ? layer.channels.slice(0, 1) : layer.channels.filter((c) => c.visible);
  const top = layer.dtype === "u16" ? 255 / 65535 : 1;
  for (let py = 0; py < view.height; py++) {
    for (let px = 0; px < view.width; px++) {
      const [sx, sy] = apply(space, px + 0.5, py + 0.5);
      const [u, v] = apply(picture, sx, sy);
      let color: [number, number, number] | null = null;
      if (u >= 0 && v >= 0 && u < layer.width && v < layer.height) {
        for (const ch of channels) {
          if (view.splitX !== undefined && ((ch.side === "left" && px + 0.5 >= view.splitX) || (ch.side === "right" && px + 0.5 < view.splitX))) continue;
          for (const l of levels) {
            const lv = layer.levels[l] as { width: number; height: number; tileW: number; tileH: number };
            const ix = Math.floor((u * lv.width) / layer.width);
            const iy = Math.floor((v * lv.height) / layer.height);
            if (ix < 0 || iy < 0 || ix >= lv.width || iy >= lv.height) continue;
            const t = tile({ level: l, x: Math.floor(ix / lv.tileW), y: Math.floor(iy / lv.tileH), z: layer.plane.z, t: layer.plane.t, channel: ch.index });
            if (t === undefined) continue;
            if (t === null) break;
            const lx = ix % lv.tileW;
            const ly = iy % lv.tileH;
            if (ly >= t.height || lx >= t.width) break;
            const at = (ly * t.width + lx) * t.samples;
            let add: [number, number, number] | null;
            if (layer.rgb) add = [Math.round((t.data[at] as number) * top), Math.round((t.data[at + 1] as number) * top), Math.round((t.data[at + 2] as number) * top)];
            else add = channelColor(ch, t.data[at] as number, tables);
            color ??= [0, 0, 0];
            if (add !== null) for (let k = 0; k < 3; k++) color[k] = Math.min(255, (color[k] as number) + (add[k] as number));
            break;
          }
        }
      }
      const o = (py * view.width + px) * 4;
      const a = layer.opacity;
      const rgba = color === null ? [0, 0, 0, 0] : [color[0], color[1], color[2], 255];
      for (let k = 0; k < 4; k++) out[o + k] = Math.round((rgba[k] as number) * a + (bg[k] as number) * (color === null ? 1 : 1 - a));
    }
  }
  return out;
}

/** The four bytes of the pixel `(x, y)` of a result. */
export function pixelOf(rgba: Uint8Array, width: number, x: number, y: number): number[] {
  const o = (y * width + x) * 4;
  return [rgba[o] as number, rgba[o + 1] as number, rgba[o + 2] as number, rgba[o + 3] as number];
}
