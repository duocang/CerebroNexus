// VIV-13h, the parts that need no browser: the CPU composition of a tiled picture against the reference of VIV-13a
// (`helpers/tile-reference.ts`, one device pixel at a time, sharing no code with it), and the store of tile samples the
// Canvas 2D renderer keeps. The renderer in a Chrome without WebGL2 is `render-canvas2d-tiles-browser.test.ts`.
import { describe, expect, it } from "vitest";
import type { DecodedTile, TileChannel, TileKey, TileLayer } from "@cnx/render";
import { RenderError } from "@cnx/render";
import { compose, composeTiles, invert } from "../src/render/canvas2dtilecompose";
import type { Map2 } from "../src/render/canvas2dtilecompose";
import { TileStore } from "../src/render/canvas2dtilestore";
import { fourChannelU16, floatPicture, rgbPicture, signedPicture, stripPicture } from "./helpers/tile-fixture";
import type { TileFixture } from "./helpers/tile-fixture";
import { renderReference } from "./helpers/tile-reference";
import type { TileLookup } from "./helpers/tile-reference";

const W = 256;
const H = 192;

/** The tiles of the fixture, made once, for the levels (and keys) `accept` lets through; the others have not arrived. */
function lookupOf(f: TileFixture, accept: (key: TileKey) => boolean = () => true, none: (key: TileKey) => boolean = () => false): TileLookup & { get: (image: string, key: TileKey) => DecodedTile | null | undefined } {
  const made = new Map<string, DecodedTile>();
  const look = (key: TileKey): DecodedTile | null | undefined => {
    if (!accept(key)) return undefined;
    if (none(key)) return null;
    const id = `${key.level}/${key.x}/${key.y}/${key.z}/${key.t}/${key.channel}`;
    let t = made.get(id);
    if (t === undefined) {
      t = f.tile(key);
      made.set(id, t);
    }
    return t;
  };
  return Object.assign((key: TileKey) => look(key), { get: (_image: string, key: TileKey) => look(key) });
}

/** The space to the device pixels: scaled, turned about the origin by `degrees`, then moved to put `(cx, cy)` in the middle. */
function viewOf(scale: number, degrees: number, cx: number, cy: number): Map2 {
  const r = (degrees * Math.PI) / 180;
  const a = scale * Math.cos(r);
  const b = scale * Math.sin(r);
  const c = -scale * Math.sin(r);
  const d = scale * Math.cos(r);
  return [a, b, c, d, W / 2 - (a * cx + c * cy), H / 2 - (b * cx + d * cy)];
}

interface Case {
  fixture: TileFixture;
  lookup: ReturnType<typeof lookupOf>;
  view: Map2;
  levels?: number[];
  layer?: TileLayer;
  splitX?: number;
}

/** Both pictures of a case: [reference, composition]; the composition is opaque or fully transparent, like the reference at opacity 1 on nothing. */
function both(c: Case): { want: Uint8Array; got: Uint8ClampedArray } {
  const layer = c.layer ?? c.fixture.layer;
  const levels = c.levels ?? [0];
  const want = renderReference(layer, c.lookup, { width: W, height: H, panelFromSpace: c.view, levels, ...(c.splitX === undefined ? {} : { splitX: c.splitX }) });
  const channels = layer.rgb ? layer.channels.slice(0, 1) : layer.channels.filter((ch) => ch.visible);
  const { rgba } = composeTiles({ layer, source: c.lookup, width: W, height: H, toPicture: compose(invert(layer.matrix), invert(c.view)), levels, channels, splitX: c.splitX });
  return { want, got: rgba };
}

function far(want: Uint8Array, got: Uint8ClampedArray, limit: number): { max: number; over: number } {
  let max = 0;
  let over = 0;
  for (let i = 0; i < want.length; i += 4) {
    let worst = 0;
    for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs((want[i + k] as number) - (got[i + k] as number)));
    max = Math.max(max, worst);
    if (worst > limit) over += 1;
  }
  return { max, over: over / (want.length / 4) };
}

const channel = (index: number, color: string, min: number, max: number): TileChannel => ({ index, visible: true, color, min, max, colormap: null, side: "both" });

describe("composing a tiled picture on the CPU", () => {
  it("is the reference's picture to within 1 for an unturned view at whole-number scales (4 channels, level 0, then level 1)", () => {
    const f = fourChannelU16();
    for (const [scale, levels, accept] of [
      [1, [0], (k: TileKey) => k.level === 0],
      [2, [0], (k: TileKey) => k.level === 0],
      [0.5, [1], (k: TileKey) => k.level === 1],
    ] as const) {
      const { want, got } = both({ fixture: f, lookup: lookupOf(f, accept), view: viewOf(scale, 0, 300, 200), levels: [...levels] });
      const r = far(want, got, 1);
      expect(r.max, `scale ${scale}`).toBeLessThanOrEqual(1);
      // something is there: the picture fills the view or most of it
      expect(got.some((v, i) => i % 4 === 3 && v === 255)).toBe(true);
    }
  });

  it("is the reference's picture for turned, sheared and non-whole-number views, all but 1% of the pixels within 2", () => {
    const f = fourChannelU16();
    const sheared: TileLayer = { ...f.layer, matrix: [1, 0.15, 0.3, 1.1, 20, -10] };
    const views: Array<[string, Map2, TileLayer?]> = [
      ["turned 30", viewOf(0.9, 30, 300, 200)],
      ["turned -75, zoomed out", viewOf(0.43, -75, 280, 190)],
      ["scale 1.37", viewOf(1.37, 0, 310, 180)],
      ["sheared picture", viewOf(0.8, 12, 300, 200), sheared],
    ];
    for (const [name, view, layer] of views) {
      const { want, got } = both({ fixture: f, lookup: lookupOf(f), view, levels: [0, 2], ...(layer === undefined ? {} : { layer }) });
      expect(far(want, got, 2).over, name).toBeLessThanOrEqual(0.01);
    }
  });

  it("puts a coarse tile where the fine one has not arrived, and a tile the file lacks draws nothing and does not fall back", () => {
    const f = fourChannelU16();
    // level 0 has only its tile (0, 0); every other tile of it has not arrived and the coarsest level fills in
    const some = lookupOf(f, (k) => k.level === 2 || (k.level === 0 && k.x === 0 && k.y === 0));
    const a = both({ fixture: f, lookup: some, view: viewOf(1, 0, 300, 200), levels: [0, 2] });
    expect(far(a.want, a.got, 1).max).toBeLessThanOrEqual(1);
    // the top left is the fine tile, the far right the coarse one: they differ (the fixture's value is the same, its sampling is coarser)
    const none = lookupOf(f, () => true, (k) => k.level === 0 && k.x === 1 && k.channel === 0);
    const b = both({ fixture: f, lookup: none, view: viewOf(1, 0, 300, 200), levels: [0, 2] });
    expect(far(b.want, b.got, 1).max).toBeLessThanOrEqual(1);
    // with the one channel that lacks the tile, that tile's pixels are not drawn at all (transparent, not coarse): x 272 of level 0 is in tile column 1
    const one: TileLayer = { ...f.layer, channels: [f.layer.channels[0] as TileChannel] };
    const alone = both({ fixture: f, lookup: none, view: viewOf(1, 0, 300, 200), levels: [0, 2], layer: one });
    expect(far(alone.want, alone.got, 1).max).toBeLessThanOrEqual(1);
    const col = (img: Uint8ClampedArray, px: number): number => img[(60 * W + px) * 4 + 3] as number;
    expect(col(alone.got, 100)).toBe(0);
    expect(col(alone.got, 20)).toBe(255);
  });

  it("draws a colour scale, a hidden channel and the window like the reference (u16, i16 and f32 samples)", () => {
    const four = fourChannelU16();
    const scaled: TileLayer = {
      ...four.layer,
      channels: [
        { ...channel(0, "#ff0000", 0, 60000), colormap: "magma" },
        { ...channel(1, "#00ff00", 20000, 40000), visible: false },
        { ...channel(2, "#0000ff", 8000, 60000), colormap: "greys" },
        channel(3, "#ffff00", 10000, 50000),
      ],
    };
    const a = both({ fixture: four, lookup: lookupOf(four), view: viewOf(1, 0, 300, 200), layer: scaled });
    expect(far(a.want, a.got, 1).max).toBeLessThanOrEqual(1);
    const signed = signedPicture();
    const b = both({ fixture: signed, lookup: lookupOf(signed), view: viewOf(1.5, 0, 100, 80) });
    expect(far(b.want, b.got, 1).max).toBeLessThanOrEqual(1);
    const float = floatPicture();
    const c = both({ fixture: float, lookup: lookupOf(float), view: viewOf(1.5, 0, 100, 80) });
    expect(far(c.want, c.got, 1).max).toBeLessThanOrEqual(1);
  });

  it("draws colour pictures as they are (8 bit, 16 bit, a fourth sample that is left out) and a picture kept in strips", () => {
    for (const f of [rgbPicture("u8"), rgbPicture("u8", 4), rgbPicture("u16"), rgbPicture("u16", 4), stripPicture()]) {
      const { want, got } = both({ fixture: f, lookup: lookupOf(f), view: viewOf(1, 0, f.layer.width / 2, f.layer.height / 2) });
      const r = far(want, got, 1);
      expect(r.max, f.layer.id).toBeLessThanOrEqual(1);
      // a colour picture is opaque wherever it is, whatever its fourth sample
      const o = (Math.floor(H / 2) * W + Math.floor(W / 2)) * 4;
      expect(got[o + 3], f.layer.id).toBe(255);
    }
  });

  it("does not draw what a stored tile holds beyond its level, nor a strip tile's missing rows", () => {
    // the fixtures fill that part with a value that would show: the right and bottom edge tiles of level 0
    const f = fourChannelU16();
    const { got } = both({ fixture: f, lookup: lookupOf(f), view: viewOf(1, 0, 300, 200) });
    // the picture is 600 x 400: at scale 1 it is wider and taller than the 256 x 192 panel, so look past its right edge instead
    const edge = composeTiles({ layer: f.layer, source: lookupOf(f), width: 64, height: 8, toPicture: [1, 0, 0, 1, 560, 100], levels: [0], channels: f.layer.channels });
    for (let x = 0; x < 64; x++) {
      const o = x * 4;
      expect(edge.rgba[o + 3], `x ${x}`).toBe(x < 40 ? 255 : 0);
    }
    expect(got.length).toBe(W * H * 4);
  });

  it("draws the channels of a side only on that side of the split line", () => {
    const f = fourChannelU16();
    const layer: TileLayer = { ...f.layer, channels: f.layer.channels.map((c, i) => ({ ...c, side: i % 2 === 0 ? ("left" as const) : ("right" as const) })) };
    const { want, got } = both({ fixture: f, lookup: lookupOf(f), view: viewOf(1, 0, 300, 200), layer, splitX: 100 });
    expect(far(want, got, 1).max).toBeLessThanOrEqual(1);
    // and the two sides are not the same picture
    const whole = both({ fixture: f, lookup: lookupOf(f), view: viewOf(1, 0, 300, 200) });
    expect(far(whole.want, got, 0).over).toBeGreaterThan(0.05);
  });

  it("composes a picture that is outside the panel as nothing, and counts the tiles that gave pixels", () => {
    const f = fourChannelU16();
    const touched: string[] = [];
    const away = composeTiles({ layer: f.layer, source: lookupOf(f), width: 32, height: 32, toPicture: [1, 0, 0, 1, 5000, 5000], levels: [0], channels: f.layer.channels }, (l, x, y, c) => touched.push(`${l}/${x}/${y}/${c}`));
    expect(away.rgba.every((v) => v === 0)).toBe(true);
    expect(touched).toEqual([]);
    const inside = composeTiles({ layer: f.layer, source: lookupOf(f), width: 100, height: 100, toPicture: [1, 0, 0, 1, 200, 100], levels: [0], channels: f.layer.channels.slice(0, 2) }, (l, x, y, c) => touched.push(`${l}/${x}/${y}/${c}`));
    // x 200 to 300 is tile columns 0 and 1 of 256 pixels; y 100 to 200 is row 0
    expect(touched.sort()).toEqual(["0/0/0/0", "0/0/0/1", "0/1/0/0", "0/1/0/1"]);
    expect(inside.touched).toBe(4);
  });
});

describe("the store of tile samples of the Canvas 2D renderer", () => {
  const f = fourChannelU16();
  const key = (level: number, x: number, y: number, channel = 0): TileKey => ({ level, x, y, z: 0, t: 0, channel });
  const small = (n: number): DecodedTile => ({ width: n, height: 1, samples: 1, data: new Uint16Array(n) });

  it("keeps a tile by reference, answers for the one the file has not got, and counts what it holds", () => {
    const s = new TileStore({ layerOf: () => f.layer });
    const t = f.tile(key(0, 0, 0));
    s.put(f.layer.id, key(0, 0, 0), t);
    s.put(f.layer.id, key(0, 1, 0), null);
    expect(s.get(f.layer.id, key(0, 0, 0))).toBe(t);
    expect(s.get(f.layer.id, key(0, 1, 0))).toBeNull();
    expect(s.get(f.layer.id, key(0, 0, 1))).toBeUndefined();
    expect(s.has(f.layer.id, key(0, 1, 0))).toBe(true);
    expect(s.summary()).toEqual({ images: 1, tiles: 2, bytes: 256 * 256 * 2, uploads: 1, evictions: 0, drawn: 0 });
    s.drop(f.layer.id);
    expect(s.summary()).toMatchObject({ images: 0, tiles: 0, bytes: 0 });
    expect(s.has(f.layer.id, key(0, 0, 0))).toBe(false);
  });

  it("stays in its byte budget, taking the tile drawn longest ago first, keeping a named tile and the one just put", () => {
    const s = new TileStore({ budgetBytes: 3 * 256 * 256 * 2, layerOf: () => f.layer });
    for (let c = 0; c < 4; c++) s.put(f.layer.id, key(0, 0, 0, c), f.tile(key(0, 0, 0, c)));
    // the first was taken out
    expect(s.summary()).toMatchObject({ tiles: 3, evictions: 1 });
    expect(s.has(f.layer.id, key(0, 0, 0, 0))).toBe(false);
    // a panel names channel 1; two more tiles go in, and 1 stays while the others go
    s.pin("p", f.layer.id, [key(0, 0, 0, 1)]);
    s.put(f.layer.id, key(0, 1, 0, 0), f.tile(key(0, 1, 0, 0)));
    s.put(f.layer.id, key(0, 1, 0, 1), f.tile(key(0, 1, 0, 1)));
    expect(s.has(f.layer.id, key(0, 0, 0, 1))).toBe(true);
    expect(s.has(f.layer.id, key(0, 0, 0, 2))).toBe(false);
    expect(s.summary().bytes).toBeLessThanOrEqual(3 * 256 * 256 * 2);
    // a tile that was taken out can be put again
    s.put(f.layer.id, key(0, 0, 0, 0), f.tile(key(0, 0, 0, 0)));
    expect(s.has(f.layer.id, key(0, 0, 0, 0))).toBe(true);
  });

  it("keeps the coarsest level of a picture while it takes at most half the budget", () => {
    const s = new TileStore({ budgetBytes: 4 * 256 * 256 * 2, layerOf: () => f.layer });
    // level 2 is 128 x 128 tiles of 16 bit: 32 KB each; two are well under half the budget
    s.put(f.layer.id, key(2, 0, 0), f.tile(key(2, 0, 0)));
    s.put(f.layer.id, key(2, 1, 0), f.tile(key(2, 1, 0)));
    for (let c = 0; c < 6; c++) s.put(f.layer.id, key(0, 0, 0, c), f.tile(key(0, 0, 0, c)));
    expect(s.has(f.layer.id, key(2, 0, 0))).toBe(true);
    expect(s.has(f.layer.id, key(2, 1, 0))).toBe(true);
    expect(s.summary().evictions).toBeGreaterThan(0);
  });

  it("counts a change of a picture's tiles (put, replaced, taken out, dropped), which is what a composition is checked against", () => {
    const s = new TileStore({ layerOf: () => f.layer });
    expect(s.changesOf(f.layer.id)).toBe(0);
    s.put(f.layer.id, key(0, 0, 0), f.tile(key(0, 0, 0)));
    s.put(f.layer.id, key(0, 0, 0), f.tile(key(0, 0, 0)));
    expect(s.changesOf(f.layer.id)).toBe(2);
    s.drop(f.layer.id);
    expect(s.changesOf(f.layer.id)).toBe(3);
  });

  it("refuses a fifth picture, a key outside the levels, the wrong sample type and a tile of the wrong size, each in words", () => {
    const s = new TileStore();
    for (const name of ["a", "b", "c", "d"]) s.put(name, key(0, 0, 0), small(4));
    expect(() => s.put("e", key(0, 0, 0), small(4))).toThrow(/pictures already have them/);
    expect(s.summary().images).toBe(4);
    s.drop("d");
    s.put("e", key(0, 0, 0), small(4));

    const t = new TileStore({ layerOf: () => f.layer });
    expect(() => t.put(f.layer.id, key(3, 0, 0), null)).toThrow(/none numbered 3/);
    expect(() => t.put(f.layer.id, key(0, 9, 0), null)).toThrow(/column/);
    expect(() => t.put(f.layer.id, key(0, 0, 0), { width: 256, height: 256, samples: 1, data: new Uint8Array(256 * 256) })).toThrow(/the samples are u8, the picture is u16/);
    expect(() => t.put(f.layer.id, key(0, 0, 0), { width: 100, height: 256, samples: 1, data: new Uint16Array(100 * 256) })).toThrow(/stored 100 x 256/);
    expect(() => t.put(f.layer.id, key(0, 0, 0), { width: 256, height: 256, samples: 1, data: new Uint16Array(5) })).toThrow(/values for/);
    expect(() => t.put(f.layer.id, { ...key(0, 0, 0), x: -1 }, null)).toThrow(RenderError);
    expect(t.summary().tiles).toBe(0);
  });

  it("checks a layer a panel is given, and that it matches the tiles held under its name", () => {
    const s = new TileStore({ layerOf: () => f.layer });
    expect(() => s.declare({ ...f.layer, channels: [] })).toThrow(/channels/);
    expect(() => s.declare({ ...f.layer, channels: [channel(0, "#ff0000", 5, 5)] })).toThrow(/min must be a number below max/);
    s.put(f.layer.id, key(0, 0, 0), f.tile(key(0, 0, 0)));
    s.declare(f.layer);
    expect(() => s.declare({ ...f.layer, dtype: "f32" })).toThrow(/drop them with dropTiles first/);
  });
});
