// VIV-14, derive: the channels as shown (preset and the user's choices), the sliders of the window, the automatic
// contrast and histogram (against the old Viewer's 8.8.0 code, on the same tiles), and the value under the pointer
// (against the values the R side reads out of the same tile bytes).
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  channelStats,
  cssPerPixel,
  dragWindow,
  dtypeRange,
  histogramBars,
  niceLength,
  pointerOnPicture,
  resolveChannels,
  scaleBar,
  shownChannels,
  sliderRange,
  sliderStep,
  tilesAt,
  valuesAt,
  valueText,
  windowMarks,
  windowText,
} from "@cnx/derive";
import type { ChannelDtype, ChannelPreset, ChannelStats } from "@cnx/derive";
import { dataToPanel, initialState, setChannel } from "@cnx/state";
import { parseTileResponse } from "@cnx/store";
import type { TileSpec } from "@cnx/store";
import { decodeTile } from "../src/store/tile-decode";
import { oldAuto } from "./helpers/viv-old-contrast";
import type { OldTile } from "./helpers/viv-old-contrast";
import { readData } from "./helpers/tile-encoders";

const PRESET: ChannelPreset[] = [
  { name: "DAPI", color: "#0000ff", visible: true, min: 10, max: 900, colormap: null },
  { name: "CD3", color: "#00ff00", visible: true, min: 0, max: 400, colormap: "viridis" },
  { name: "CD8", color: "#ff0000", visible: false, min: 5, max: 50, colormap: null },
];

describe("the channels as shown", () => {
  it("are the preset when the user changed nothing", () => {
    const c = resolveChannels(PRESET, undefined);
    expect(c.map((x) => [x.index, x.name, x.visible, x.color, x.min, x.max, x.colormap, x.range, x.side])).toEqual([
      [0, "DAPI", true, "#0000ff", 10, 900, null, "data", "both"],
      [1, "CD3", true, "#00ff00", 0, 400, "viridis", "data", "both"],
      [2, "CD8", false, "#ff0000", 5, 50, null, "data", "both"],
    ]);
    expect(shownChannels(c).map((x) => x.index)).toEqual([0, 1]);
  });

  it("take what the user chose over the preset, field by field, including no colour scale at all", () => {
    let s = initialState("fp", "spatial");
    s = setChannel(s, "a/b", 1, { colormap: null, window: [3, 30] });
    s = setChannel(s, "a/b", 2, { visible: true, color: "#123456", range: "full" });
    const c = resolveChannels(PRESET, s.imageViews["a/b"]);
    expect(c[0]).toMatchObject({ visible: true, min: 10, max: 900, colormap: null });
    expect(c[1]).toMatchObject({ color: "#00ff00", min: 3, max: 30, colormap: null });
    expect(c[2]).toMatchObject({ visible: true, color: "#123456", min: 5, max: 50, range: "full" });
  });

  it("are the same array for the same inputs, and a new one when the view is a new object", () => {
    const s = setChannel(initialState("fp", "spatial"), "a/b", 0, { visible: false });
    const v = s.imageViews["a/b"];
    expect(resolveChannels(PRESET, v)).toBe(resolveChannels(PRESET, v));
    expect(resolveChannels(PRESET, undefined)).toBe(resolveChannels(PRESET, undefined));
    expect(resolveChannels(PRESET, setChannel(s, "a/b", 0, { visible: true }).imageViews["a/b"])).not.toBe(resolveChannels(PRESET, v));
  });

  it("say so when a choice is for a channel that is not there, or a preset window is not a window", () => {
    const s = setChannel(initialState("fp", "spatial"), "a/b", 7, { visible: true });
    expect(() => resolveChannels(PRESET, s.imageViews["a/b"])).toThrow(/channel 7.*3 channels/);
    expect(() => resolveChannels([{ ...PRESET[0]!, min: 5, max: 5 }], undefined)).toThrow(/channel 0 \(DAPI\).*low end below/);
  });
});

describe("the sliders of the window", () => {
  const ch = (over: Partial<{ min: number; max: number; range: "data" | "full" }> = {}) => ({ min: 10, max: 900, range: "data" as const, ...over });

  it("span the type's whole range until the data is read, then the data's, widened to hold the window", () => {
    expect(sliderRange("u16", ch(), undefined)).toEqual([0, 65535]);
    expect(sliderRange("u16", ch(), { dataMin: 3, dataMax: 5000 })).toEqual([3, 5000]);
    expect(sliderRange("u16", ch({ min: 1, max: 9000 }), { dataMin: 3, dataMax: 5000 })).toEqual([1, 9000]);
    expect(sliderRange("u16", ch({ range: "full" }), { dataMin: 3, dataMax: 5000 })).toEqual([0, 65535]);
    expect(sliderRange("i16", ch({ range: "full" }), undefined)).toEqual([-32768, 32767]);
    expect(sliderRange("f32", ch({ min: 0.25, max: 0.75 }), { dataMin: 0.1, dataMax: 0.9 })).toEqual([0.1, 0.9]);
    expect(sliderRange("u8", ch({ min: 4, max: 5 }), { dataMin: 4.2, dataMax: 4.7 })).toEqual([4, 5]);
    expect(sliderRange("u8", ch({ min: 7, max: 8 }), { dataMin: 7, dataMax: 7 })).toEqual([7, 8]);
  });

  it("have a whole step for an integer type and a thousandth of the range for a float", () => {
    expect(sliderStep("u16", [0, 65535])).toBe(1);
    expect(sliderStep("f32", [0, 2])).toBe(0.002);
    expect((["u8", "i8", "u16", "i16", "u32", "i32", "f32"] as ChannelDtype[]).map((d) => dtypeRange(d)[1])).toEqual([255, 127, 65535, 32767, 4294967295, 2147483647, 1]);
  });

  it("keep the low end under the high end: the end that is dragged stops one step short of the other", () => {
    expect(dragWindow([10, 100], "min", 50, 1)).toEqual([50, 100]);
    expect(dragWindow([10, 100], "min", 100, 1)).toEqual([99, 100]);
    expect(dragWindow([10, 100], "min", 400, 1)).toEqual([99, 100]);
    expect(dragWindow([10, 100], "max", 10, 1)).toEqual([10, 11]);
    expect(dragWindow([0.1, 0.9], "max", 0.05, 0.002)).toEqual([0.1, 0.1 + 0.002]);
  });

  it("are written with four significant digits", () => {
    expect(windowText([12.3456, 65535])).toBe("12.35–65535");
    expect(windowText([0, 1])).toBe("0–1");
  });
});

// ---- the automatic contrast, against the old Viewer's code ---------------------------------------------------------

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Grid {
  level: { width: number; height: number; tileW: number; tileH: number };
  /** `[y][x]`. */
  tiles: (OldTile | null)[][];
}

/** A level of tiles with a black background and a lit disc of noise, like a slide of tissue. */
function slide(width: number, height: number, tile: number, make: (r: () => number, lit: boolean) => number, seed: number, missing: [number, number][] = []): Grid {
  const r = rng(seed);
  const cols = Math.ceil(width / tile);
  const rows = Math.ceil(height / tile);
  const tiles: (OldTile | null)[][] = [];
  for (let ty = 0; ty < rows; ty++) {
    const row: (OldTile | null)[] = [];
    for (let tx = 0; tx < cols; tx++) {
      if (missing.some(([x, y]) => x === tx && y === ty)) {
        row.push(null);
        continue;
      }
      const data = new Float64Array(tile * tile);
      for (let y = 0; y < tile; y++) {
        for (let x = 0; x < tile; x++) {
          const gx = tx * tile + x;
          const gy = ty * tile + y;
          const lit = (gx - width / 2) ** 2 + (gy - height / 2) ** 2 < (Math.min(width, height) / 2.4) ** 2;
          data[y * tile + x] = make(r, lit);
        }
      }
      row.push({ width: tile, rows: tile, values: data });
    }
    tiles.push(row);
  }
  return { level: { width, height, tileW: tile, tileH: tile }, tiles };
}

const asOld = (g: Grid) => ({ width: g.level.width, height: g.level.height, tw: g.level.tileW, th: g.level.tileH });
const tileOf = (g: Grid) => (x: number, y: number) => {
  const t = g.tiles[y]?.[x];
  return t === undefined || t === null ? null : { width: t.width, height: t.rows, data: t.values };
};

function same(a: ChannelStats | null, b: ReturnType<typeof oldAuto>): void {
  expect(a === null).toBe(b === null);
  if (a === null || b === null) return;
  expect(a.auto).toEqual(b.auto);
  expect(a.dataMin).toBe(b.dataMin);
  expect(a.dataMax).toBe(b.dataMax);
  expect([...a.hist.counts]).toEqual([...b.hist.counts]);
  expect([a.hist.lo, a.hist.hi]).toEqual([b.hist.lo, b.hist.hi]);
}

describe("the automatic contrast", () => {
  const u16 = (r: () => number, lit: boolean) => (lit ? Math.floor(200 + r() * 3000 + (r() < 0.0002 ? 60000 : 0)) : 0);

  it("is the 0.05th to the 99.95th percentile of the samples above zero, the same as the old Viewer's", () => {
    // 1100 x 700 in tiles of 512: the tiles are read every 2nd pixel (512 x 512 / 65536 = 4), the edge ones with their own step
    const g = slide(1100, 700, 512, u16, 11);
    const stats = channelStats(g.level, "u16", tileOf(g));
    same(stats, oldAuto(asOld(g), g.tiles, false));
    expect(stats?.auto[0]).toBeGreaterThan(190);
    expect(stats?.auto[1]).toBeLessThan(3300);
    expect(stats?.dataMin).toBe(0);
    expect(stats?.dataMax).toBeGreaterThan(60000);
  });

  it("is the same on tiles read every pixel, every third pixel, and on a level cut short at the edge", () => {
    for (const [w, h, t, seed] of [[300, 200, 128, 1], [90, 70, 32, 2], [1500, 1500, 768, 3], [257, 255, 256, 4]] as const) {
      const g = slide(w, h, t, u16, seed);
      same(channelStats(g.level, "u16", tileOf(g)), oldAuto(asOld(g), g.tiles, false));
    }
  });

  it("leaves out the tiles the file does not have, and is nothing when it has none", () => {
    const g = slide(600, 600, 256, u16, 5, [[1, 1], [2, 0]]);
    same(channelStats(g.level, "u16", tileOf(g)), oldAuto(asOld(g), g.tiles, false));
    const none = slide(600, 600, 256, u16, 5, [[0, 0], [1, 0], [2, 0], [0, 1], [1, 1], [2, 1], [0, 2], [1, 2], [2, 2]]);
    expect(channelStats(none.level, "u16", tileOf(none))).toBeNull();
    expect(oldAuto(asOld(none), none.tiles, false)).toBeNull();
  });

  it("does not fail on a channel that is all zeros: the window is 0 to 1 and the counts are in the first bin", () => {
    const g = slide(300, 300, 128, () => 0, 6);
    const stats = channelStats(g.level, "u16", tileOf(g));
    same(stats, oldAuto(asOld(g), g.tiles, false));
    expect(stats?.auto).toEqual([0, 1]);
    expect(stats?.hist.counts[0]).toBe(300 * 300);
    const f = slide(300, 300, 128, () => 0, 6);
    expect(channelStats(f.level, "f32", tileOf(f))?.auto).toEqual([0, 1e-6]);
  });

  it("does not count a sample that is not above zero as a lit one, but keeps it for the range of the data", () => {
    const signed = (r: () => number, lit: boolean) => (lit ? Math.floor(r() * 2000 - 600) : -3);
    const g = slide(400, 300, 128, signed, 7);
    const stats = channelStats(g.level, "i16", tileOf(g));
    same(stats, oldAuto(asOld(g), g.tiles, false));
    expect(stats?.dataMin).toBeLessThan(0);
    expect(stats?.auto[0]).toBeGreaterThan(0);
  });

  it("works on a float, and leaves out a sample that is not a number", () => {
    const floats = (r: () => number, lit: boolean) => (lit ? r() * 0.8 + 0.1 : 0);
    const g = slide(300, 300, 128, floats, 8);
    same(channelStats(g.level, "f32", tileOf(g)), oldAuto(asOld(g), g.tiles, true));
    const dirty = slide(128, 128, 128, (r, lit) => (lit ? (r() < 0.1 ? NaN : 5 + r() * 90) : 0), 9);
    const stats = channelStats(dirty.level, "f32", tileOf(dirty));
    expect(Number.isFinite(stats?.auto[0])).toBe(true);
    expect(Number.isFinite(stats?.auto[1])).toBe(true);
    expect(stats?.dataMin).toBe(0);
  });

  it("has a histogram that counts every sample above zero once (a level read every pixel)", () => {
    const g = slide(250, 250, 128, u16, 10);
    const stats = channelStats(g.level, "u16", tileOf(g)) as ChannelStats;
    // the tiles at the right and bottom edge are cut at the level's edge: count what is inside
    let inside = 0;
    for (let y = 0; y < 250; y++) {
      for (let x = 0; x < 250; x++) {
        const t = g.tiles[Math.floor(y / 128)]![Math.floor(x / 128)] as OldTile;
        if ((t.values[(y % 128) * 128 + (x % 128)] as number) > 0) inside++;
      }
    }
    expect(stats.hist.counts.reduce((a, b) => a + b, 0)).toBe(inside);
  });
});

describe("the histogram as drawn", () => {
  const hist = { counts: Uint32Array.from([0, 1, 9, 99, 999]), lo: 100, hi: 600 };

  it("has bars by the logarithm of the count over that of the largest bin", () => {
    const bars = histogramBars(hist, 28);
    expect(bars[0]).toBe(0);
    expect(bars[4]).toBeCloseTo(26, 10);
    expect(bars[3]).toBeCloseTo((Math.log(100) / Math.log(1000)) * 26, 10);
    expect(histogramBars({ counts: new Uint32Array(4), lo: 0, hi: 1 }, 28)).toEqual([0, 0, 0, 0]);
  });

  it("puts the two ends of the window on it, kept inside its edges", () => {
    expect(windowMarks(hist, [100, 350], 200)).toEqual([1, 100]);
    expect(windowMarks(hist, [-500, 9999], 200)).toEqual([1, 199]);
    expect(windowMarks(hist, [225, 475], 100)).toEqual([25, 75]);
  });
});

// ---- the value under the pointer, against R ------------------------------------------------------------------------

const TILES = path.resolve(import.meta.dirname, "fixtures", "tiles");
const noCodec = () => Promise.reject(new Error("no JPEG here"));
interface Case {
  spec: TileSpec;
  expected: number[][];
}

describe("the value under the pointer", () => {
  // the tiles of the R test helper (make-tiles.R): which tile of the 40 x 30 level each file holds
  const at: Record<string, [number, number]> = { "u16-none": [2, 1], "u16-none-big": [1, 0], "u16-deflate": [2, 1], "i16-deflate-big": [1, 1], "f32-none": [0, 1], "u8-none": [2, 0] };
  const level = { width: 40, height: 30, tileW: 16, tileH: 16 };

  for (const [name, [tx, ty]] of Object.entries(at)) {
    it(`is what R reads from the same bytes, at every pixel of the tile (${name})`, async () => {
      const body = new Uint8Array(await readFile(path.join(TILES, `${name}.bin`)));
      const c = await readData<Case>(path.join(TILES, `${name}.json`));
      const tiles = await decodeTile(parseTileResponse(body), c.spec, { jpeg: noCodec, j2k: noCodec });
      let checked = 0;
      for (let r = 0; r < Math.min(16, 30 - ty * 16); r++) {
        for (let col = 0; col < Math.min(16, 40 - tx * 16); col++) {
          const u = (tx * 16 + col + 0.5) / 40;
          const v = (ty * 16 + r + 0.5) / 30;
          const got = valuesAt([level], [0, 1], u, v, (ch, lv, x, y) => (lv === 0 && x === tx && y === ty ? tiles[ch] : null));
          expect(got.map((g) => g.value)).toEqual([c.expected[0]![r * 16 + col], c.expected[1]![r * 16 + col]]);
          checked++;
        }
      }
      expect(checked).toBeGreaterThan(100);
    });
  }

  it("comes from the finest level that has the place, and is null while none has", () => {
    const levels = [level, { width: 20, height: 15, tileW: 16, tileH: 16 }, { width: 10, height: 8, tileW: 16, tileH: 16 }];
    const tile = (n: number) => ({ width: 16, height: 16, data: Float32Array.from({ length: 256 }, (_, i) => n * 1000 + i) });
    const held: Record<string, ReturnType<typeof tile> | null | undefined> = { "1/0/0": tile(1), "2/0/0": tile(2) };
    const read = (ch: number, lv: number, x: number, y: number) => held[`${lv}/${x}/${y}`] ?? (ch === 5 ? tile(9) : undefined);
    // level 0 has not been read at (0, 0): level 1's pixel (row 3, col 5) answers: u = 5.5/20, v = 3.5/15
    expect(valuesAt(levels, [0], 5.5 / 20, 3.5 / 15, read)).toEqual([{ channel: 0, value: 1000 + 3 * 16 + 5 }]);
    // a channel with its finest level read answers from it
    expect(valuesAt(levels, [5], 5.5 / 20, 3.5 / 15, read)[0]?.value).toBe(9000 + 7 * 16 + 11);
    // nothing read at all: null
    expect(valuesAt(levels, [0, 1], 0.5, 0.5, () => undefined).map((v) => v.value)).toEqual([null, null]);
    // the file has no tile there: null (the same as not read)
    expect(valuesAt(levels, [0], 0.5, 0.5, () => null)[0]?.value).toBeNull();
    expect(tilesAt(levels, 0.5, 0.5).map((t) => t.level)).toEqual([0, 1, 2]);
  });

  it("stays inside the last tile at the far edge, and ignores rows a short tile does not have", () => {
    const levels = [{ width: 40, height: 30, tileW: 16, tileH: 16 }];
    const short = { width: 16, height: 14, data: Uint16Array.from({ length: 16 * 14 }, (_, i) => i) };
    expect(valuesAt(levels, [0], 0.9999, 0.9999, () => short)[0]?.value).toBe(13 * 16 + 7);
    expect(valuesAt(levels, [0], 0.5, 0.99, () => ({ ...short, height: 12 }))[0]?.value).toBeNull();
  });

  it("is written with six digits, and an ellipsis while it is not there", () => {
    expect(valueText(null)).toBe("…");
    expect(valueText(1234.56789)).toBe("1234.57");
    expect(valueText(0.1 + 0.2)).toBe("0.3");
    expect(valueText(-7)).toBe("-7");
  });
});

describe("the pointer on the picture", () => {
  const camera = { kind: "2d" as const, cx: 50, cy: 25, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
  const bounds: [[number, number], [number, number]] = [[0, 100], [0, 50]];
  const rect = { width: 400, height: 200 };
  // a 200 x 100 pixel picture placed over the 100 x 50 data space, half a data unit per pixel
  const place = { matrix: [0.5, 0, 0, 0.5, 0, 0] as const, width: 200, height: 100, camera, bounds, rect, yDown: false };

  it("finds the place in the picture under a panel pixel, and nothing outside it", () => {
    const mid = pointerOnPicture(place, 200, 100);
    expect(mid?.u).toBeCloseTo(0.5, 9);
    expect(mid?.v).toBeCloseTo(0.5, 9);
    // the data point (25, 12.5) is the picture's pixel (50, 25): a quarter across and a quarter down
    const [qx, qy] = dataToPanel(camera, bounds, rect, false, 25, 12.5);
    const q = pointerOnPicture(place, qx, qy);
    expect(q?.u).toBeCloseTo(0.25, 9);
    expect(q?.v).toBeCloseTo(0.25, 9);
    // just past the picture's far corner is outside it
    const [ox, oy] = dataToPanel(camera, bounds, rect, false, 100.5, 0);
    expect(pointerOnPicture(place, ox, oy)).toBeNull();
    expect(pointerOnPicture({ ...place, camera: { ...camera, cx: 500 } }, 200, 100)).toBeNull();
    expect(pointerOnPicture({ ...place, matrix: [0, 0, 0, 0, 0, 0] }, 200, 100)).toBeNull();
  });

  it("follows the picture's matrix, shear and a flipped y included", () => {
    const sheared = { ...place, matrix: [0.5, 0, 0.1, 0.5, 3, 4] as const };
    // data point of pixel (100, 40) of the picture is (0.5*100 + 0.1*40 + 3, 0.5*40 + 4) = (57, 24); the panel pixel is
    const [px, py] = dataToPanel(camera, bounds, rect, false, 57, 24);
    const hit = pointerOnPicture(sheared, px, py);
    expect(hit?.u).toBeCloseTo(100 / 200, 9);
    expect(hit?.v).toBeCloseTo(40 / 100, 9);
  });
});

describe("the scale bar", () => {
  it("is a nice length, in micrometres up to 1000 and then in millimetres", () => {
    expect([niceLength(137), niceLength(99), niceLength(1), niceLength(0.37), niceLength(5000)]).toEqual([100, 50, 1, 0.2, 5000]);
    const bar = scaleBar({ x: 0.5, unit: "µm" }, 2);
    // 2 css pixels per 0.5 µm pixel: 0.25 µm per css pixel; 110 css pixels span 27.5 µm: the bar is 20 µm, 80 css pixels
    expect(bar).toEqual({ label: "20 µm", widthPx: 80 });
    expect(scaleBar({ x: 0.5, unit: "µm" }, 0.02)).toEqual({ label: "2 mm", widthPx: 80 });
    expect(scaleBar({ x: 2, unit: "nm" }, 1)?.label).toBe("200 nm");
  });

  it("is half as long in numbers after zooming in twice as far, and there is none for a picture of unknown pixel size", () => {
    const a = scaleBar({ x: 1, unit: "µm" }, 1) as { label: string };
    const b = scaleBar({ x: 1, unit: "µm" }, 2) as { label: string };
    expect([a.label, b.label]).toEqual(["100 µm", "50 µm"]);
    expect(scaleBar(null, 1)).toBeNull();
    expect(scaleBar({ x: 0, unit: "µm" }, 1)).toBeNull();
    expect(scaleBar({ x: 1, unit: "µm" }, 0)).toBeNull();
  });

  it("reads the screen size of a picture pixel from the camera and the matrix", () => {
    const camera = { kind: "2d" as const, cx: 50, cy: 25, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
    const base = { matrix: [0.5, 0, 0, 0.5, 0, 0] as const, camera, bounds: [[0, 100], [0, 50]] as [[number, number], [number, number]], rect: { width: 400, height: 200 } };
    const one = cssPerPixel(base);
    expect(cssPerPixel({ ...base, camera: { ...camera, zoom: 2 } })).toBeCloseTo(2 * one, 9);
    expect(cssPerPixel({ ...base, matrix: [1, 0, 0, 1, 0, 0] })).toBeCloseTo(2 * one, 9);
  });
});
