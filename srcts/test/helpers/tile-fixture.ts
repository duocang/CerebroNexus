// Synthetic pyramids for the tile rendering tests (VIV-13). Every sample has a formula of its position in level 0, so a
// level, a tile edge, a channel and a Z or T plane can each be told from the others by eye and by number, and a test
// can compute what any pixel should hold without reading a tile. The tiles are made on demand.
import type { DecodedTile, TileChannel, TileDtype, TileKey, TileLayer, TileLevel, TileSamples } from "@cnx/render";

export interface TileFixture {
  layer: TileLayer;
  /** Samples per pixel: 1, or 3 or 4 for an `rgb` picture. */
  samples: 1 | 3 | 4;
  /** True for a level kept as strips: its tiles are one tile wide and the last has only the rows that exist. */
  stripped: boolean;
  /** The samples of one pixel of a level (the same numbers as in the tile). */
  pixel(key: { level: number; z: number; t: number; channel: number }, x: number, y: number): number[];
  /** What a stored tile holds past its level's width and height, for sample `s`. */
  pad(s: number): number;
  /** The tile as the store would give it; `null` for a key the picture has no tile for (none here, but a test may ask). */
  tile(key: TileKey): DecodedTile;
  /** Every tile key of a level, channels in the order given (default: all). */
  keys(level: number, channels?: readonly number[], plane?: { z: number; t: number }): TileKey[];
}

const CHANNEL_COLORS = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"];

type Maker = (n: number) => TileSamples;
const MAKERS: Record<TileDtype, Maker> = {
  u8: (n) => new Uint8Array(n),
  u16: (n) => new Uint16Array(n),
  u32: (n) => new Uint32Array(n),
  i8: (n) => new Int8Array(n),
  i16: (n) => new Int16Array(n),
  i32: (n) => new Int32Array(n),
  f32: (n) => new Float32Array(n),
};

interface Spec {
  id: string;
  dtype: TileDtype;
  samples: 1 | 3 | 4;
  rgb: boolean;
  width: number;
  height: number;
  levels: readonly TileLevel[];
  channels: readonly TileChannel[];
  stripped?: boolean;
  /** The sample `s` of the pixel `(x0, y0)` of level 0 (the same for every level that covers it), in a plane. */
  value: (channel: number, s: number, x0: number, y0: number, z: number, t: number) => number;
  /** What the part of a stored tile outside its level holds: wrong on purpose, so that drawing it shows. */
  pad: (s: number) => number;
}

function build(spec: Spec): TileFixture {
  const layer: TileLayer = {
    id: spec.id,
    matrix: [1, 0, 0, 1, 0, 0],
    opacity: 1,
    width: spec.width,
    height: spec.height,
    dtype: spec.dtype,
    rgb: spec.rgb,
    levels: spec.levels,
    channels: spec.channels,
    plane: { z: 0, t: 0 },
  };
  const stripped = spec.stripped === true;
  const level = (l: number): TileLevel => {
    const lv = spec.levels[l];
    if (lv === undefined) throw new Error(`the fixture has no level ${l}`);
    return lv;
  };
  const pixel: TileFixture["pixel"] = (key, x, y) => {
    const lv = level(key.level);
    const x0 = Math.floor((x * spec.width) / lv.width);
    const y0 = Math.floor((y * spec.height) / lv.height);
    const out: number[] = [];
    for (let s = 0; s < spec.samples; s++) out.push(spec.value(key.channel, s, x0, y0, key.z, key.t));
    return out;
  };
  return {
    layer,
    samples: spec.samples,
    stripped,
    pixel,
    pad: spec.pad,
    tile(key) {
      const lv = level(key.level);
      const columns = Math.ceil(lv.width / lv.tileW);
      const rows = Math.ceil(lv.height / lv.tileH);
      if (key.x < 0 || key.x >= columns || key.y < 0 || key.y >= rows) throw new Error(`level ${key.level} has no tile ${key.x},${key.y}`);
      const width = lv.tileW;
      const height = stripped ? Math.min(lv.tileH, lv.height - key.y * lv.tileH) : lv.tileH;
      const data = (MAKERS[spec.dtype] as Maker)(width * height * spec.samples);
      for (let r = 0; r < height; r++) {
        for (let c = 0; c < width; c++) {
          const x = key.x * lv.tileW + c;
          const y = key.y * lv.tileH + r;
          const inside = x < lv.width && y < lv.height;
          const at = inside ? pixel(key, x, y) : null;
          for (let s = 0; s < spec.samples; s++) data[(r * width + c) * spec.samples + s] = at === null ? spec.pad(s) : (at[s] as number);
        }
      }
      return { width, height, samples: spec.samples, data };
    },
    keys(l, channels, plane = { z: 0, t: 0 }) {
      const lv = level(l);
      const list = channels ?? spec.channels.map((c) => c.index);
      const out: TileKey[] = [];
      for (const channel of list) {
        for (let y = 0; y < Math.ceil(lv.height / lv.tileH); y++) {
          for (let x = 0; x < Math.ceil(lv.width / lv.tileW); x++) out.push({ level: l, x, y, z: plane.z, t: plane.t, channel });
        }
      }
      return out;
    },
  };
}

const channel = (index: number, color: string, min: number, max: number): TileChannel => ({ index, visible: true, color, min, max, colormap: null, side: "both" });

/**
 * Four u16 channels, 600 x 400 at level 0 and three levels (the last in 128-pixel tiles), so that every level has
 * narrow tiles at its right and bottom edges. Channel 0 ramps along x, 1 along y, 2 is a 32-pixel checkerboard whose
 * phase moves with Z, 3 is a diagonal ramp that moves with T. All values are below 65535, which is the pad.
 */
export function fourChannelU16(): TileFixture {
  return build({
    id: "u16x4",
    dtype: "u16",
    samples: 1,
    rgb: false,
    width: 600,
    height: 400,
    levels: [
      { width: 600, height: 400, tileW: 256, tileH: 256 },
      { width: 300, height: 200, tileW: 256, tileH: 256 },
      { width: 150, height: 100, tileW: 128, tileH: 128 },
    ],
    channels: [channel(0, CHANNEL_COLORS[0] as string, 0, 60000), channel(1, CHANNEL_COLORS[1] as string, 0, 60000), channel(2, CHANNEL_COLORS[2] as string, 0, 60000), channel(3, CHANNEL_COLORS[3] as string, 0, 60000)],
    value(c, _s, x0, y0, z, t) {
      if (c === 0) return x0 * 100;
      if (c === 1) return y0 * 150;
      if (c === 2) return (Math.floor(x0 / 32) + Math.floor(y0 / 32) + z) % 2 === 1 ? 60000 : 8000;
      return ((x0 + y0) * 50 + t * 20000) % 65536;
    },
    pad: () => 65535,
  });
}

/** An 8-bit (`samples` 3 or 4 of them) or 16-bit colour picture, 300 x 200 with two levels. A fourth sample is 0, which a drawing that took it for opacity would show. */
export function rgbPicture(dtype: "u8" | "u16", samples: 3 | 4 = 3): TileFixture {
  const top = dtype === "u8" ? 1 : 257;
  return build({
    id: `rgb-${dtype}-${samples}`,
    dtype,
    samples,
    rgb: true,
    width: 300,
    height: 200,
    levels: [
      { width: 300, height: 200, tileW: 128, tileH: 128 },
      { width: 150, height: 100, tileW: 128, tileH: 128 },
    ],
    channels: [channel(0, "#ffffff", 0, 255)],
    value(_c, s, x0, y0) {
      if (s === 0) return Math.round((x0 * 255) / 299) * top;
      if (s === 1) return Math.round((y0 * 255) / 199) * top;
      if (s === 2) return ((Math.floor(x0 / 20) + Math.floor(y0 / 20)) % 2) * 255 * top;
      return 0;
    },
    pad: (s) => (s === 1 ? 0 : 255 * top),
  });
}

/** One i16 channel, 200 x 160 with one level, values from -1000 to 990. */
export function signedPicture(): TileFixture {
  return build({
    id: "i16",
    dtype: "i16",
    samples: 1,
    rgb: false,
    width: 200,
    height: 160,
    levels: [{ width: 200, height: 160, tileW: 128, tileH: 128 }],
    channels: [channel(0, "#ffffff", -500, 500)],
    value: (_c, _s, x0, y0) => (x0 - 100) * 10 + (y0 % 2),
    pad: () => -32768,
  });
}

/** One f32 channel, 200 x 160 with one level, values from 0 to 1 that are not whole numbers. */
export function floatPicture(): TileFixture {
  return build({
    id: "f32",
    dtype: "f32",
    samples: 1,
    rgb: false,
    width: 200,
    height: 160,
    levels: [{ width: 200, height: 160, tileW: 128, tileH: 128 }],
    channels: [channel(0, "#ffffff", 0.2, 0.8)],
    value: (_c, _s, x0, y0) => Math.fround(x0 / 398 + y0 / 318),
    pad: () => 1e9,
  });
}

/**
 * A level kept as strips of one row each, put together into virtual tiles of 16 rows: 200 x 70, so the fifth virtual
 * tile has 6 rows and is stored with only those. One u16 channel, `900 y + x`.
 */
export function stripPicture(): TileFixture {
  return build({
    id: "strips",
    dtype: "u16",
    samples: 1,
    rgb: false,
    width: 200,
    height: 70,
    levels: [{ width: 200, height: 70, tileW: 200, tileH: 16 }],
    channels: [channel(0, "#ffffff", 0, 64000)],
    stripped: true,
    value: (_c, _s, x0, y0) => 900 * y0 + x0,
    pad: () => 65535,
  });
}

/**
 * A colour picture kept as strips of one row each (VIV-13f), 8-bit and 3 samples: 200 x 600 at level 0, put together
 * into virtual tiles of 256 rows, so the third has 88 rows and is stored with only those; level 1 is 100 x 300 in tiles
 * of 256 rows, so its second has 44. Red ramps along x, green along y, blue is a 25-pixel checkerboard.
 */
export function rgbStripPicture(): TileFixture {
  return build({
    id: "rgb-strips",
    dtype: "u8",
    samples: 3,
    rgb: true,
    width: 200,
    height: 600,
    levels: [
      { width: 200, height: 600, tileW: 200, tileH: 256 },
      { width: 100, height: 300, tileW: 100, tileH: 256 },
    ],
    channels: [channel(0, "#ffffff", 0, 255)],
    stripped: true,
    value(_c, s, x0, y0) {
      if (s === 0) return Math.round((x0 * 255) / 199);
      if (s === 1) return Math.round((y0 * 255) / 599);
      return (Math.floor(x0 / 25) + Math.floor(y0 / 25)) % 2 === 1 ? 255 : 40;
    },
    pad: (s) => (s === 1 ? 0 : 255),
  });
}
