// VIV-13a: the reference composition draws a worked example as it was worked out by hand, and the fixtures are what
// they say they are. The WebGL2 and Canvas 2D renderers are compared with the reference by 13d, 13f, 13g, 13h and 13i.
import { describe, expect, it } from "vitest";
import type { DecodedTile, TileChannel, TileKey, TileLayer } from "@cnx/render";
import { colormapBytes } from "@cnx/render";
import { fourChannelU16, floatPicture, rgbPicture, signedPicture, stripPicture } from "./helpers/tile-fixture";
import type { TileFixture } from "./helpers/tile-fixture";
import { level255, pixelOf, renderReference } from "./helpers/tile-reference";
import type { TileLookup } from "./helpers/tile-reference";

// tiles are made once: a lookup is called for every pixel
function cached(f: TileFixture, accept: (key: TileKey) => boolean): TileLookup {
  const made = new Map<string, DecodedTile>();
  return (key) => {
    if (!accept(key)) return undefined;
    const id = `${key.level}/${key.x}/${key.y}/${key.z}/${key.t}/${key.channel}`;
    let t = made.get(id);
    if (t === undefined) {
      t = f.tile(key);
      made.set(id, t);
    }
    return t;
  };
}
const all = (f: TileFixture, levels: number[]): TileLookup => cached(f, (key) => levels.includes(key.level));

// ---- a picture of 4 x 4 pixels in four tiles of 2 x 2, two channels, worked by hand ----
// Channel 0 is red with the window 10 to 265, so a sample's level is the sample minus 10, kept within 0 to 255.
// Channel 1 is yellow with the window 0 to 510: the level is the sample over 2 (rounded up at a half), kept within 0 to 255.
// Red of a pixel is level0 + level1 up to 255, green is level1, blue is 0.
const S0 = [0, 10, 74, 300, 138, 265, 5, 20, 60, 60, 60, 60, 100, 200, 250, 140];
const S1 = [0, 100, 200, 510, 600, 0, 20, 40, 0, 0, 200, 200, 100, 100, 100, 100];
const L0 = [0, 0, 64, 255, 128, 255, 0, 10, 50, 50, 50, 50, 90, 190, 240, 130];
const L1 = [0, 50, 100, 255, 255, 0, 10, 20, 0, 0, 100, 100, 50, 50, 50, 50];
const RED = [0, 50, 164, 255, 255, 255, 10, 30, 50, 50, 150, 150, 140, 240, 255, 180];
const GREEN = L1;

const channel = (index: number, color: string, min: number, max: number): TileChannel => ({ index, visible: true, color, min, max, colormap: null, side: "both" });

function byHand(opacity = 1): { layer: TileLayer; tile: TileLookup } {
  const layer: TileLayer = {
    id: "hand",
    matrix: [1, 0, 0, 1, 0, 0],
    opacity,
    width: 4,
    height: 4,
    dtype: "u16",
    rgb: false,
    levels: [{ width: 4, height: 4, tileW: 2, tileH: 2 }],
    channels: [channel(0, "#ff0000", 10, 265), channel(1, "#ffff00", 0, 510)],
    plane: { z: 0, t: 0 },
  };
  const samples = [S0, S1];
  const tile: TileLookup = (key) => {
    const data = new Uint16Array(4);
    for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) data[r * 2 + c] = (samples[key.channel] as number[])[(key.y * 2 + r) * 4 + key.x * 2 + c] as number;
    return { width: 2, height: 2, samples: 1, data };
  };
  return { layer, tile };
}

describe("the reference composition", () => {
  it("takes a sample through the window to a level, clamping at both ends", () => {
    expect([0, 10, 74, 265, 300].map((s) => level255(s, 10, 265))).toEqual([0, 0, 64, 255, 255]);
    expect(level255(255, 0, 510)).toBe(128);
    expect(level255(0.5, 0, 1)).toBe(128);
  });

  it("draws the worked example of two channels pixel for pixel (each picture pixel is 8 x 8 device pixels)", () => {
    const { layer, tile } = byHand();
    // the numbers above were checked against the level and the sum of each pixel
    for (let i = 0; i < 16; i++) {
      expect(Math.min(255, (L0[i] as number) + (L1[i] as number))).toBe(RED[i]);
      expect(Math.max(0, Math.min(255, (S0[i] as number) - 10))).toBe(L0[i]);
      expect(Math.min(255, Math.floor(((S1[i] as number) / 510) * 255 + 0.5))).toBe(L1[i]);
    }
    const out = renderReference(layer, tile, { width: 32, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0] });
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const i = Math.floor(y / 8) * 4 + Math.floor(x / 8);
        expect(pixelOf(out, 32, x, y), `${x},${y}`).toEqual([RED[i], GREEN[i], 0, 255]);
      }
    }
  });

  it("scales the result by the opacity and lays it over the background; outside the picture only the background is left", () => {
    const { layer, tile } = byHand(0.5);
    const out = renderReference(layer, tile, { width: 40, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0], background: [10, 20, 30, 255] });
    // pixel 3 of the picture: red 255, green 255, over (10, 20, 30, 255) at half
    expect(pixelOf(out, 40, 28, 4)).toEqual([Math.round(255 * 0.5 + 10 * 0.5), Math.round(255 * 0.5 + 20 * 0.5), Math.round(0 + 30 * 0.5), 255]);
    expect(pixelOf(out, 40, 36, 4)).toEqual([10, 20, 30, 255]);
    const bare = renderReference(layer, tile, { width: 32, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0] });
    expect(pixelOf(bare, 32, 28, 4)).toEqual([128, 128, 0, 128]);
    expect(pixelOf(bare, 32, 4, 4)).toEqual([0, 0, 0, 128]);
  });

  it("draws a sheared picture only inside its parallelogram, and its four corners hold their own pixels", () => {
    const { layer, tile } = byHand();
    const sheared: TileLayer = { ...layer, matrix: [1, 0, 0.5, 1, 0, 0], channels: [layer.channels[0] as TileChannel] };
    const out = renderReference(sheared, tile, { width: 56, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0] });
    // picture pixel (x, y) lands at the space point (x + y / 2, y), so its centre at device (8 (x + y / 2 + 0.5) + 0.5 - 0.5, 8 (y + 0.5))
    const corner = (x: number, y: number): number[] => pixelOf(out, 56, Math.round(8 * (x + 0.5 + y / 2)), Math.round(8 * (y + 0.5)));
    expect(corner(0, 0)).toEqual([L0[0], 0, 0, 255]);
    expect(corner(3, 0)).toEqual([L0[3], 0, 0, 255]);
    expect(corner(0, 3)).toEqual([L0[12], 0, 0, 255]);
    expect(corner(3, 3)).toEqual([L0[15], 0, 0, 255]);
    // just outside: left of the bottom left corner, right of the top right corner and of the bottom right corner
    expect(pixelOf(out, 56, 1, 28)[3]).toBe(0);
    expect(pixelOf(out, 56, 50, 4)[3]).toBe(0);
    expect(pixelOf(out, 56, 54, 28)[3]).toBe(0);
  });

  it("looks a colour scale up in its 256-entry table, and a channel with a scale is black-based at level 0 too", () => {
    const { layer, tile } = byHand();
    const mapped: TileLayer = { ...layer, channels: [{ ...(layer.channels[0] as TileChannel), colormap: "viridis" }] };
    const out = renderReference(mapped, tile, { width: 32, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0] });
    const table = colormapBytes("viridis");
    for (const i of [0, 1, 2, 3, 5, 12]) {
      const k = L0[i] as number;
      expect(pixelOf(out, 32, (i % 4) * 8 + 4, Math.floor(i / 4) * 8 + 4)).toEqual([...table.subarray(k * 4, k * 4 + 3), 255]);
    }
    // a sample below the window is the first colour of the scale, not black
    expect(pixelOf(out, 32, 4, 4)).toEqual([68, 1, 84, 255]);
    // no scale: nothing is added at the bottom of the window
    expect(pixelOf(renderReference(layer, tile, { width: 32, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0] }), 32, 4, 4)).toEqual([0, 0, 0, 255]);
  });

  it("leaves out a channel that is not shown, and draws nothing where no channel is shown", () => {
    const { layer, tile } = byHand();
    const hidden: TileLayer = { ...layer, channels: [{ ...(layer.channels[0] as TileChannel), visible: false }, layer.channels[1] as TileChannel] };
    const view = { width: 32, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0] } as const;
    expect(pixelOf(renderReference(hidden, tile, view), 32, 28, 4)).toEqual([255, 255, 0, 255]);
    expect(pixelOf(renderReference(hidden, tile, view), 32, 20, 4)).toEqual([L1[2], L1[2], 0, 255]);
    const none: TileLayer = { ...layer, channels: layer.channels.map((c) => ({ ...c, visible: false })) };
    expect(pixelOf(renderReference(none, tile, view), 32, 28, 4)).toEqual([0, 0, 0, 0]);
  });

  it("draws the channels of a side only on that side of the split line", () => {
    const { layer, tile } = byHand();
    const split: TileLayer = { ...layer, channels: [{ ...(layer.channels[0] as TileChannel), side: "left" }, { ...(layer.channels[1] as TileChannel), side: "right" }] };
    const out = renderReference(split, tile, { width: 32, height: 32, panelFromSpace: [8, 0, 0, 8, 0, 0], splitX: 16 });
    // the line is at device x 16: pixels 8 and 9 of the picture are left of it (red only), pixel 10 is right of it (yellow only)
    expect(pixelOf(out, 32, 12, 20)).toEqual([L0[9], 0, 0, 255]);
    expect(pixelOf(out, 32, 4, 20)).toEqual([L0[8], 0, 0, 255]);
    expect(pixelOf(out, 32, 20, 20)).toEqual([L1[10], L1[10], 0, 255]);
  });
});

describe("the fixtures", () => {
  const fixtures: Array<[string, TileFixture]> = [
    ["four channels", fourChannelU16()],
    ["rgb u8", rgbPicture("u8")],
    ["rgb u8 with a fourth sample", rgbPicture("u8", 4)],
    ["rgb u16", rgbPicture("u16")],
    ["i16", signedPicture()],
    ["f32", floatPicture()],
    ["strips", stripPicture()],
  ];

  it.each(fixtures)("%s: every tile holds its pixels' formula and, outside the level, a value no picture holds", (_name, f) => {
    f.layer.levels.forEach((lv, l) => {
      for (const key of f.keys(l)) {
        const t = f.tile(key);
        expect(t.samples).toBe(f.samples);
        expect(t.width).toBe(lv.tileW);
        expect(t.height).toBe(f.stripped ? Math.min(lv.tileH, lv.height - key.y * lv.tileH) : lv.tileH);
        for (let r = 0; r < t.height; r += 7) {
          for (let c = 0; c < t.width; c += 7) {
            const x = key.x * lv.tileW + c;
            const y = key.y * lv.tileH + r;
            const at = (r * t.width + c) * t.samples;
            if (x < lv.width && y < lv.height) expect([...t.data.subarray(at, at + t.samples)]).toEqual(f.pixel(key, x, y));
            else expect([...t.data.subarray(at, at + t.samples)]).toEqual(Array.from({ length: t.samples }, (_v, s) => f.pad(s)));
          }
        }
      }
    });
  });

  it("the four-channel pyramid has narrow tiles at the right and bottom edges of every level, and is told apart by level and channel", () => {
    const f = fourChannelU16();
    expect(f.keys(0, [0]).length).toBe(3 * 2);
    expect(f.keys(1, [0]).length).toBe(2 * 1);
    expect(f.keys(2, [0]).length).toBe(2 * 1);
    // level 0, tile 2,1 holds 88 columns and 144 rows of the picture
    const key: TileKey = { level: 0, x: 2, y: 1, z: 0, t: 0, channel: 0 };
    const t = f.tile(key);
    expect(t.data[(143 * 256 + 87) * 1]).toBe(f.pixel(key, 599, 399)[0]);
    expect(t.data[(143 * 256 + 88) * 1]).toBe(65535);
    expect(t.data[(144 * 256) * 1]).toBe(65535);
    // a pixel of level 2 is the pixel of level 0 four times further
    expect(f.pixel({ level: 2, z: 0, t: 0, channel: 0 }, 10, 5)).toEqual(f.pixel({ level: 0, z: 0, t: 0, channel: 0 }, 40, 20));
    expect(f.pixel({ level: 0, z: 0, t: 0, channel: 2 }, 5, 5)).not.toEqual(f.pixel({ level: 0, z: 1, t: 0, channel: 2 }, 5, 5));
    expect(f.pixel({ level: 0, z: 0, t: 0, channel: 3 }, 5, 5)).not.toEqual(f.pixel({ level: 0, z: 0, t: 1, channel: 3 }, 5, 5));
  });

  it("the strip picture's last virtual tile has the six rows that exist", () => {
    const f = stripPicture();
    expect(f.keys(0).length).toBe(5);
    expect(f.tile({ level: 0, x: 0, y: 4, z: 0, t: 0, channel: 0 }).height).toBe(6);
    expect(f.tile({ level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 }).height).toBe(16);
    expect(() => f.tile({ level: 0, x: 1, y: 0, z: 0, t: 0, channel: 0 })).toThrow(/no tile/);
  });
});

describe("the reference on the fixtures", () => {
  const ident = [1, 0, 0, 1, 0, 0] as const;

  it("never shows the part of an edge tile stored beyond the level", () => {
    const f = fourChannelU16();
    const out = renderReference(f.layer, all(f, [0]), { width: 640, height: 440, panelFromSpace: ident });
    expect(pixelOf(out, 640, 599, 399)[3]).toBe(255);
    for (const [x, y] of [[600, 100], [610, 399], [100, 400], [599, 410], [639, 439]] as const) expect(pixelOf(out, 640, x, y)).toEqual([0, 0, 0, 0]);
  });

  it("gives each pixel of a channel the sample of the finest level that has the tile, and falls back per channel", () => {
    const f = fourChannelU16();
    // level 0 has only channel 0's tile 0,0; the rest comes from level 2
    const lookup = cached(f, (key) => (key.level === 0 ? key.channel === 0 && key.x === 0 && key.y === 0 : key.level === 2));
    const layer: TileLayer = { ...f.layer, channels: f.layer.channels.slice(0, 1).map((c) => ({ ...c, color: "#ffffff" })) };
    const out = renderReference(layer, lookup, { width: 600, height: 400, panelFromSpace: ident, levels: [0, 2] });
    const white = (v: number): number => Math.round((255 * level255(v, 0, 60000)) / 255);
    // inside tile 0,0 of level 0: x 100 holds 10000
    expect(pixelOf(out, 600, 100, 50)[0]).toBe(white(10000));
    // outside it: level 2 pixel (floor(300/4) = 75): x0 = 300 -> sample of level 2 at 75 is x0 300 -> 30000
    expect(pixelOf(out, 600, 300, 50)[0]).toBe(white(30000));
    expect(pixelOf(out, 600, 303, 50)[0]).toBe(white(30000));
  });

  it("draws nothing where the file has no tile, even if a coarser level has it", () => {
    const f = fourChannelU16();
    const coarse = cached(f, (key) => key.level === 2);
    const lookup: TileLookup = (key) => (key.level === 0 ? null : coarse(key));
    const out = renderReference({ ...f.layer, channels: f.layer.channels.slice(0, 1) }, lookup, { width: 20, height: 20, panelFromSpace: ident, levels: [0, 2] });
    expect(pixelOf(out, 20, 5, 5)).toEqual([0, 0, 0, 0]);
  });

  it("draws an rgb picture's own colours, ignoring a fourth sample and scaling 16-bit ones to 8", () => {
    for (const [dtype, samples] of [["u8", 3], ["u8", 4], ["u16", 3]] as const) {
      const f = rgbPicture(dtype, samples);
      const out = renderReference(f.layer, all(f, [0]), { width: 300, height: 200, panelFromSpace: ident });
      for (const [x, y] of [[0, 0], [150, 100], [299, 199], [25, 60]] as const) {
        const [r, g, b] = f.pixel({ level: 0, z: 0, t: 0, channel: 0 }, x, y) as [number, number, number];
        const k = dtype === "u16" ? 257 : 1;
        expect(pixelOf(out, 300, x, y)).toEqual([r / k, g / k, b / k, 255]);
      }
    }
  });

  it("windows signed and floating-point samples", () => {
    const s = signedPicture();
    const out = renderReference(s.layer, all(s, [0]), { width: 200, height: 160, panelFromSpace: ident });
    // x 50 holds -500 (+ 0 on even rows): at the bottom of the window; x 100 holds 0: half way; x 150 holds 500: the top
    expect(pixelOf(out, 200, 50, 0)).toEqual([0, 0, 0, 255]);
    expect(pixelOf(out, 200, 100, 0)).toEqual([128, 128, 128, 255]);
    expect(pixelOf(out, 200, 150, 0)).toEqual([255, 255, 255, 255]);
    const f = floatPicture();
    const g = renderReference(f.layer, all(f, [0]), { width: 200, height: 160, panelFromSpace: ident });
    const want = level255(Math.fround(100 / 398 + 80 / 318), 0.2, 0.8);
    expect(pixelOf(g, 200, 100, 80)[0]).toBe(want);
  });

  it("puts a strip picture together from its virtual tiles, the short last one included", () => {
    const f = stripPicture();
    const out = renderReference(f.layer, all(f, [0]), { width: 200, height: 70, panelFromSpace: ident });
    for (const [x, y] of [[0, 0], [199, 15], [3, 16], [100, 64], [199, 69]] as const) {
      expect(pixelOf(out, 200, x, y)[0]).toBe(level255(900 * y + x, 0, 64000));
    }
  });

  it("refuses a matrix that cannot be turned round", () => {
    const f = stripPicture();
    expect(() => renderReference(f.layer, all(f, [0]), { width: 4, height: 4, panelFromSpace: [0, 0, 0, 0, 0, 0] })).toThrow(/not invertible/);
  });
});
