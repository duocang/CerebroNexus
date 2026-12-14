// VIV-13c: the WebGL2 tile cache in a real browser (software WebGL2); skipped when this machine has no Chrome.
// Textures are read back with a small program that writes each texel's bits to an RGBA32UI target (`tile-readback.ts`).
// Drawing the tiles is VIV-13d's: here the cache is looked at through the renderer's `putTile` family and through
// `TileCache` itself, with a context of its own.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";

type L = typeof Lib;
declare const L: L;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
});
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

describe("tile cache (WebGL2)", () => {
  maybe("keeps each of the seven sample types and reads the values back as they were", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const key = { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 };
      // 5 x 3: a row of u8 is 5 bytes, not a multiple of 4, which a wrong unpack alignment would shear
      const n = 15;
      const make = <T extends { length: number; [i: number]: number }>(array: T, f: (i: number) => number): T => {
        for (let i = 0; i < n; i++) array[i] = f(i);
        return array;
      };
      const cases: Record<string, { data: Uint8Array | Int8Array | Uint16Array | Int16Array | Uint32Array | Int32Array | Float32Array; sampler: string }> = {
        u8: { data: make(new Uint8Array(n), (i) => (i === 0 ? 0 : i === 14 ? 255 : (i * 37 + 3) % 256)), sampler: "uint" },
        i8: { data: make(new Int8Array(n), (i) => (i === 0 ? -128 : i === 14 ? 127 : ((i * 37 + 3) % 256) - 128)), sampler: "int" },
        u16: { data: make(new Uint16Array(n), (i) => (i === 0 ? 0 : i === 14 ? 65535 : (i * 4369 + 7) % 65536)), sampler: "uint" },
        i16: { data: make(new Int16Array(n), (i) => (i === 0 ? -32768 : i === 14 ? 32767 : ((i * 9973 + 7) % 65536) - 32768)), sampler: "int" },
        u32: { data: make(new Uint32Array(n), (i) => (i === 0 ? 0 : i === 14 ? 4294967295 : (i * 286331153 + 2147483648) % 4294967296)), sampler: "uint" },
        i32: { data: make(new Int32Array(n), (i) => (i === 0 ? -2147483648 : i === 14 ? 2147483647 : ((i * 286331153) % 4294967296) - 2147483648)), sampler: "int" },
        f32: { data: make(new Float32Array(n), (i) => (i === 0 ? -1.5 : i === 14 ? 1e9 : Math.fround(i * 0.37 - 2.1))), sampler: "float" },
      };
      const out: Record<string, { want: number[]; got: number[]; sampler: string; width: number; height: number }> = {};
      for (const [dtype, c] of Object.entries(cases)) {
        const cache = new L.TileCache(gl);
        cache.put(dtype, key, { width: 5, height: 3, samples: 1, data: c.data });
        const tex = cache.get(dtype, key) as NonNullable<ReturnType<typeof cache.get>>;
        out[dtype] = { want: Array.from(c.data), got: L.readTile(gl, tex), sampler: tex.sampler, width: tex.width, height: tex.height };
        cache.dispose();
      }
      return out;
    });
    for (const [dtype, c] of Object.entries(got)) {
      expect(c.got, dtype).toEqual(c.want);
      expect([c.width, c.height]).toEqual([5, 3]);
    }
    expect(Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.sampler]))).toEqual({ u8: "uint", i8: "int", u16: "uint", i16: "int", u32: "uint", i32: "int", f32: "float" });
  });

  maybe("keeps the pictures of the fixtures: u16 channels, negative i16, fractional f32, strips", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const out: Record<string, { want: number[]; got: number[] }> = {};
      const fixtures = { u16: L.fourChannelU16(), i16: L.signedPicture(), f32: L.floatPicture(), strips: L.stripPicture() };
      for (const [name, fx] of Object.entries(fixtures)) {
        const cache = new L.TileCache(gl, undefined, { layerOf: () => fx.layer });
        // the first tile of the finest level, the last (an edge tile), and for a strip level the short last strip
        const keys = fx.keys(0);
        for (const key of [keys[0], keys[keys.length - 1]] as NonNullable<(typeof keys)[number]>[]) {
          const tile = fx.tile(key);
          cache.put(fx.layer.id, key, tile);
          const tex = cache.get(fx.layer.id, key) as NonNullable<ReturnType<typeof cache.get>>;
          out[`${name}:${key.x},${key.y}`] = { want: Array.from(tile.data), got: L.readTile(gl, tex) };
        }
        cache.dispose();
      }
      return out;
    });
    expect(Object.keys(got).length).toBe(8);
    for (const [name, c] of Object.entries(got)) expect(c.got, name).toEqual(c.want);
    // the short last strip of the strip picture really is stored with fewer rows than the others
    expect(got["strips:0,4"]?.want.length).toBe(200 * 6);
    expect(got["i16:0,0"]?.want.some((v) => v < 0)).toBe(true);
  });

  maybe("keeps colour tiles as RGB8 and RGBA8 (8 bit) and RGB16UI and RGBA16UI (16 bit)", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const out: Record<string, { want: number[]; got: number[]; sampler: string; samples: number }> = {};
      for (const [dtype, samples] of [["u8", 3], ["u8", 4], ["u16", 3], ["u16", 4]] as const) {
        const fx = L.rgbPicture(dtype, samples);
        const cache = new L.TileCache(gl, undefined, { layerOf: () => fx.layer });
        const key = fx.keys(0)[1] as NonNullable<ReturnType<typeof fx.keys>[number]>;
        const tile = fx.tile(key);
        cache.put(fx.layer.id, key, tile);
        const tex = cache.get(fx.layer.id, key) as NonNullable<ReturnType<typeof cache.get>>;
        out[`${dtype}x${samples}`] = { want: Array.from(tile.data), got: L.readTile(gl, tex), sampler: tex.sampler, samples: tex.samples };
        cache.dispose();
      }
      return out;
    });
    for (const [name, c] of Object.entries(got)) {
      expect(c.got, name).toEqual(c.want);
      expect(c.samples).toBe(name.endsWith("x3") ? 3 : 4);
    }
    expect(got["u8x3"]?.sampler).toBe("float");
    expect(got["u16x4"]?.sampler).toBe("uint");
    // the fourth sample of the fixture is 0: it is stored as it is, not read as opacity
    expect(got["u8x4"]?.got.filter((_, i) => i % 4 === 3).every((v) => v === 0)).toBe(true);
  });

  maybe("stays in the budget: 10 tiles into room for 3 leaves the newest, keeps what a panel names, and a tile taken out can be put again", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const size = 32;
      const tileBytes = size * size * 2;
      const tile = (k: number) => ({ width: size, height: size, samples: 1 as const, data: Uint16Array.from({ length: size * size }, (_, i) => (i * 7 + k * 1000) % 65536) });
      const key = (k: number) => ({ level: 0, x: k, y: 0, z: 0, t: 0, channel: 0 });
      const cache = new L.TileCache(gl, undefined, { budgetBytes: 3 * tileBytes });
      const held = () => Array.from({ length: 10 }, (_, k) => k).filter((k) => cache.has("p", key(k)));
      const steps: Record<string, unknown> = {};
      for (let k = 0; k < 10; k++) cache.put("p", key(k), tile(k));
      steps.afterTen = { held: held(), bytes: cache.stats.tileBytes, textures: cache.stats.tileTextures, evictions: cache.stats.tileEvictions, uploads: cache.stats.tileUploads };
      // a panel names tiles 7, 8 and 9: another arrives and none of them goes; the budget is then exceeded by that one tile
      cache.pin("panel", "p", [key(7), key(8), key(9)]);
      cache.put("p", key(10), tile(10));
      steps.pinned = { held: [...held(), ...(cache.has("p", key(10)) ? [10] : [])], bytes: cache.stats.tileBytes, textures: cache.stats.tileTextures };
      // the panel moves on: the old ones go in their turn
      cache.pin("panel", "p", [key(10)]);
      cache.put("p", key(11), tile(11));
      steps.moved = { held: [7, 8, 9, 10, 11].filter((k) => cache.has("p", key(k))), bytes: cache.stats.tileBytes };
      // a tile that was taken out is put again and reads back the same
      const again = tile(2);
      cache.put("p", key(2), again);
      const tex = cache.get("p", key(2)) as NonNullable<ReturnType<typeof cache.get>>;
      steps.again = { same: L.readTile(gl, tex).every((v, i) => v === (again.data[i] as number)), has: cache.has("p", key(2)) };
      steps.tileBytes = tileBytes;
      steps.summary = cache.summary();
      return steps as {
        afterTen: { held: number[]; bytes: number; textures: number; evictions: number; uploads: number };
        pinned: { held: number[]; bytes: number; textures: number };
        moved: { held: number[]; bytes: number };
        again: { same: boolean; has: boolean };
        tileBytes: number;
        summary: { images: number; tiles: number; bytes: number; uploads: number; evictions: number; drawn: number };
      };
    });
    // 10 tiles of the same size into room for 3: the 3 put last are there
    expect(got.afterTen.held).toEqual([7, 8, 9]);
    expect(got.afterTen.bytes).toBe(3 * got.tileBytes);
    expect(got.afterTen.textures).toBe(3);
    expect(got.afterTen.uploads).toBe(10);
    expect(got.afterTen.evictions).toBe(7);
    // 7, 8, 9 named: 10 is the newest and stays, so the room is exceeded by one tile and no more
    expect(got.pinned.held).toEqual([7, 8, 9, 10]);
    expect(got.pinned.bytes).toBe(4 * got.tileBytes);
    expect(got.pinned.textures).toBe(4);
    // only 10 is named now: 11 comes, and the oldest of the others (7, then 8) go until 3 tiles are left
    expect(got.moved.held).toEqual([9, 10, 11]);
    expect(got.moved.bytes).toBeLessThanOrEqual(3 * got.tileBytes);
    expect(got.again).toEqual({ same: true, has: true });
    expect(got.summary.images).toBe(1);
    expect(got.summary.bytes).toBeLessThanOrEqual(3 * got.tileBytes);
  });

  maybe("takes the least recently drawn first, and keeps the coarsest level while it takes at most half the budget", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const fx = L.fourChannelU16();
      const fine = (x: number, y: number) => ({ level: 0, x, y, z: 0, t: 0, channel: 0 });
      const coarse = { level: 2, x: 0, y: 0, z: 0, t: 0, channel: 0 };
      const fineBytes = 256 * 256 * 2;
      const coarseBytes = 128 * 128 * 2;
      const run = (budgetBytes: number) => {
        const cache = new L.TileCache(gl, undefined, { budgetBytes, layerOf: () => fx.layer });
        cache.put(fx.layer.id, coarse, fx.tile(coarse));
        const keys = [fine(0, 0), fine(1, 0), fine(2, 0), fine(0, 1), fine(1, 1)];
        keys.forEach((k, i) => {
          cache.put(fx.layer.id, k, fx.tile(k));
          // tile 0 is drawn again after tile 1 came: it is then more recent than 1
          if (i === 1) cache.pin("p", fx.layer.id, [keys[0] as (typeof keys)[number]]);
        });
        return { coarse: cache.has(fx.layer.id, coarse), fine: keys.map((k) => cache.has(fx.layer.id, k)), bytes: cache.stats.tileBytes };
      };
      // room for 2 fine tiles and the coarse one: the coarse tile (a quarter of a fine one's size...) is under half the room
      return { roomy: run(2 * fineBytes + coarseBytes), tight: run(coarseBytes * 1.5), fineBytes, coarseBytes };
    });
    // roomy: the coarse tile stays; of the fine ones the last put stay, and 0 (named at i=1) stays until the panel's set is replaced
    expect(got.roomy.coarse).toBe(true);
    expect(got.roomy.fine.filter(Boolean).length).toBe(2);
    expect(got.roomy.fine[4]).toBe(true);
    expect(got.roomy.bytes).toBeLessThanOrEqual(2 * got.fineBytes + got.coarseBytes);
    // tight: the coarse level alone is more than half the room, so it is taken out like any other tile
    expect(got.tight.coarse).toBe(false);
  });

  maybe("shares a tile between panels: put once, uploaded once, kept when a panel goes", async () => {
    const got = await page().evaluate(() => {
      const fx = L.fourChannelU16();
      const r = L.mount(256, 192);
      r.addSpace("s", { xy: new Float32Array([0, 0, 600, 400]), rank: new Uint32Array([0, 1]), bounds: [[0, 600], [0, 400]], yDown: true });
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 128, height: 192 },
        camera: { kind: "2d" as const, cx: 300, cy: 200, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const },
        size: 2,
        opacity: 1,
        share: 1,
        tiles: fx.layer,
      };
      r.setPanel("a", spec);
      r.setPanel("b", { ...spec, rect: { x: 128, y: 0, width: 128, height: 192 } });
      const key = fx.keys(0)[0] as NonNullable<ReturnType<typeof fx.keys>[number]>;
      const before = r.stats.tileUploads;
      r.putTile(fx.layer.id, key, fx.tile(key));
      const afterPut = { uploads: r.stats.tileUploads - before, stats: r.tileStats(), has: r.hasTile(fx.layer.id, key) };
      r.removePanel("a");
      r.removePanel("b");
      const afterRemove = { has: r.hasTile(fx.layer.id, key), stats: r.tileStats() };
      r.dispose();
      return { afterPut, afterRemove };
    });
    expect(got.afterPut.uploads).toBe(1);
    expect(got.afterPut.has).toBe(true);
    expect(got.afterPut.stats).toMatchObject({ images: 1, tiles: 1, uploads: 1, evictions: 0 });
    expect(got.afterRemove.has).toBe(true);
    expect(got.afterRemove.stats.tiles).toBe(1);
    expect(got.afterRemove.stats.bytes).toBe(got.afterPut.stats.bytes);
  });

  maybe("refuses a fifth picture with a plain error and leaves the four it has", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(64, 64);
      const key = { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 };
      const tile = { width: 4, height: 4, samples: 1 as const, data: new Uint16Array(16).fill(7) };
      for (const id of ["a", "b", "c", "d"]) r.putTile(id, key, tile);
      const before = r.tileStats();
      let error = "";
      let name = "";
      try {
        r.putTile("e", key, tile);
      } catch (e) {
        name = (e as Error).name;
        error = (e as Error).message;
      }
      const after = r.tileStats();
      // a picture that already has tiles takes more; one that was dropped makes room
      r.putTile("a", { ...key, x: 1 }, tile);
      r.dropTiles("b");
      r.putTile("e", key, tile);
      const fin = { stats: r.tileStats(), a: r.hasTile("a", key), b: r.hasTile("b", key), e: r.hasTile("e", key) };
      r.dispose();
      return { before, after, error, name, fin };
    });
    expect(got.name).toBe("RenderError");
    expect(got.error).toContain('picture "e"');
    expect(got.error).toContain("at most 4");
    expect(got.after).toEqual(got.before);
    expect(got.fin).toMatchObject({ a: true, b: false, e: true });
    expect(got.fin.stats.images).toBe(4);
    expect(got.fin.stats.tiles).toBe(5);
  });

  maybe("drops a picture's tiles and every texture goes (gl.isTexture), and dispose leaves none", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const fx = L.fourChannelU16();
      const cache = new L.TileCache(gl, undefined, { layerOf: (id) => (id === fx.layer.id ? fx.layer : undefined) });
      const other = { width: 4, height: 4, samples: 1 as const, data: new Uint8Array(16) };
      const okey = { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 };
      cache.put("other", okey, other);
      const keys = fx.keys(1, [0]);
      for (const k of keys) cache.put(fx.layer.id, k, fx.tile(k));
      const mine = keys.map((k) => (cache.get(fx.layer.id, k) as NonNullable<ReturnType<typeof cache.get>>).texture);
      const otherTex = (cache.get("other", okey) as NonNullable<ReturnType<typeof cache.get>>).texture;
      const before = { textures: cache.stats.tileTextures, tiles: cache.summary().tiles, n: keys.length };
      cache.drop(fx.layer.id);
      const afterDrop = {
        stats: { textures: cache.stats.tileTextures, bytes: cache.stats.tileBytes, tiles: cache.summary().tiles, images: cache.summary().images },
        alive: mine.filter((t) => gl.isTexture(t)).length,
        otherAlive: gl.isTexture(otherTex),
        has: cache.has(fx.layer.id, keys[0] as (typeof keys)[number]),
        evictions: cache.stats.tileEvictions,
      };
      cache.dispose();
      const afterDispose = { alive: gl.isTexture(otherTex), textures: cache.stats.tileTextures, bytes: cache.stats.tileBytes, tiles: cache.summary().tiles };
      return { before, afterDrop, afterDispose };
    });
    expect(got.before.n).toBe(2);
    expect(got.before.textures).toBe(3);
    expect(got.afterDrop.stats).toEqual({ textures: 1, bytes: 16, tiles: 1, images: 1 });
    expect(got.afterDrop.alive).toBe(0);
    expect(got.afterDrop.otherAlive).toBe(true);
    expect(got.afterDrop.has).toBe(false);
    // dropping is not the budget taking tiles out
    expect(got.afterDrop.evictions).toBe(0);
    expect(got.afterDispose).toEqual({ alive: false, textures: 0, bytes: 0, tiles: 0 });
  });

  maybe("counts a tile the file does not have as held, without a texture, and replaces tiles in both directions", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const cache = new L.TileCache(gl);
      const key = { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 };
      const tile = (v: number) => ({ width: 2, height: 2, samples: 1 as const, data: new Uint16Array(4).fill(v) });
      const snap = () => ({ textures: cache.stats.tileTextures, bytes: cache.stats.tileBytes, uploads: cache.stats.tileUploads, tiles: cache.summary().tiles });
      const steps: Record<string, unknown> = {};
      cache.put("p", key, null);
      steps.none = { ...snap(), has: cache.has("p", key), get: cache.get("p", key) };
      cache.put("p", key, tile(5));
      const first = cache.get("p", key) as NonNullable<ReturnType<typeof cache.get>>;
      steps.real = { ...snap(), read: L.readTile(gl, first) };
      cache.put("p", key, tile(9));
      const second = cache.get("p", key) as NonNullable<ReturnType<typeof cache.get>>;
      steps.replaced = { ...snap(), read: L.readTile(gl, second), sameTexture: second.texture === first.texture };
      cache.put("p", key, null);
      steps.noneAgain = { ...snap(), has: cache.has("p", key), get: cache.get("p", key), alive: gl.isTexture(first.texture) };
      steps.missing = { has: cache.has("p", { ...key, x: 3 }), get: cache.get("p", { ...key, x: 3 }) === undefined };
      return steps as Record<string, Record<string, unknown>>;
    });
    expect(got.none).toEqual({ textures: 0, bytes: 0, uploads: 0, tiles: 1, has: true, get: null });
    expect(got.real).toEqual({ textures: 1, bytes: 8, uploads: 1, tiles: 1, read: [5, 5, 5, 5] });
    expect(got.replaced).toEqual({ textures: 1, bytes: 8, uploads: 2, tiles: 1, read: [9, 9, 9, 9], sameTexture: true });
    expect(got.noneAgain).toEqual({ textures: 0, bytes: 0, uploads: 2, tiles: 1, has: true, get: null, alive: false });
    expect(got.missing).toEqual({ has: false, get: true });
  });

  maybe("refuses a tile that does not fit the picture, and a layer with a field missing, each with a message that says which", async () => {
    const got = await page().evaluate(() => {
      const fx = L.fourChannelU16();
      const r = L.mount(64, 64);
      const spec = {
        space: "s",
        rect: { x: 0, y: 0, width: 64, height: 64 },
        camera: { kind: "2d" as const, cx: 300, cy: 200, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false },
        coloring: { kind: "none" as const },
        size: 2,
        opacity: 1,
        share: 1,
      };
      r.addSpace("s", { xy: new Float32Array([0, 0, 600, 400]), rank: new Uint32Array([0, 1]), bounds: [[0, 600], [0, 400]], yDown: true });
      const attempt = (f: () => void): string => {
        try {
          f();
          return "no error";
        } catch (e) {
          return `${(e as Error).name}: ${(e as Error).message}`;
        }
      };
      const bare = (patch: Record<string, unknown>) => ({ ...fx.layer, ...patch }) as unknown as typeof fx.layer;
      const channel0 = fx.layer.channels[0] as (typeof fx.layer.channels)[number];
      const layers: Record<string, ReturnType<typeof bare>> = {
        noLevels: bare({ levels: undefined }),
        emptyLevels: bare({ levels: [] }),
        noChannels: bare({ channels: [] }),
        minNotBelowMax: bare({ channels: [{ ...channel0, min: 5, max: 5 }] }),
        noColor: bare({ channels: [{ ...channel0, color: "red" }] }),
        badColormap: bare({ channels: [{ ...channel0, colormap: "rainbow" }] }),
        rgbWithoutChannel0: bare({ rgb: true, dtype: "u8", channels: [{ ...channel0, index: 2 }] }),
        noPlane: bare({ plane: undefined }),
        badOpacity: bare({ opacity: 2 }),
        singular: bare({ matrix: [1, 2, 2, 4, 0, 0] }),
        wrongTop: bare({ width: 601 }),
      };
      const layerErrors = Object.fromEntries(Object.entries(layers).map(([k, v]) => [k, attempt(() => r.setPanel("p", { ...spec, tiles: v }))]));
      const fine = attempt(() => r.setPanel("p", { ...spec, tiles: fx.layer }));
      const good = fx.tile(fx.keys(0)[0] as NonNullable<ReturnType<typeof fx.keys>[number]>);
      const key = { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 };
      const tileErrors: Record<string, string> = {
        levelOut: attempt(() => r.putTile(fx.layer.id, { ...key, level: 3 }, good)),
        columnOut: attempt(() => r.putTile(fx.layer.id, { ...key, x: 3 }, good)),
        rowOut: attempt(() => r.putTile(fx.layer.id, { ...key, y: 2 }, good)),
        negative: attempt(() => r.putTile(fx.layer.id, { ...key, channel: -1 }, good)),
        wrongType: attempt(() => r.putTile(fx.layer.id, key, { ...good, data: new Float32Array(good.data.length) })),
        wrongSize: attempt(() => r.putTile(fx.layer.id, key, { ...good, width: 128, height: 512 })),
        wrongLength: attempt(() => r.putTile(fx.layer.id, key, { ...good, data: good.data.subarray(1) })),
        colourForGrey: attempt(() => r.putTile(fx.layer.id, key, { width: 256, height: 85, samples: 3, data: new Uint16Array(256 * 85 * 3) })),
        notSamples: attempt(() => r.putTile(fx.layer.id, key, { ...good, data: [1, 2, 3] as unknown as Uint16Array })),
      };
      const tiles = r.tileStats();
      r.dispose();
      return { layerErrors, fine, tileErrors, tiles };
    });
    expect(got.fine).toBe("no error");
    const need: Record<string, string> = {
      noLevels: "levels is missing",
      emptyLevels: "levels is missing or empty",
      noChannels: "channels is missing or empty",
      minNotBelowMax: "min must be a number below max",
      noColor: "color must be #rrggbb",
      badColormap: "colormap",
      rgbWithoutChannel0: "one channel, number 0",
      noPlane: "plane needs z and t",
      badOpacity: "opacity",
      singular: "singular",
      wrongTop: "level 0",
    };
    for (const [k, text] of Object.entries(need)) {
      expect(got.layerErrors[k], k).toMatch(/^RenderError: tile layer "u16x4": /);
      expect(got.layerErrors[k], k).toContain(text);
    }
    for (const [k, message] of Object.entries(got.tileErrors)) expect(message, k).toMatch(/^RenderError: tile u16x4\|/);
    expect(got.tileErrors.levelOut).toContain("none numbered 3");
    expect(got.tileErrors.columnOut).toContain("3 column(s)");
    expect(got.tileErrors.rowOut).toContain("2 row(s)");
    expect(got.tileErrors.negative).toContain("channel must be a whole number from 0");
    expect(got.tileErrors.wrongType).toContain("the picture is u16");
    expect(got.tileErrors.wrongSize).toContain("tiles of 256 x 256");
    expect(got.tileErrors.wrongLength).toContain("values for");
    expect(got.tileErrors.colourForGrey).toContain("one channel at a time");
    expect(got.tileErrors.notSamples).toContain("not a Uint8");
    // nothing was kept by the refused ones
    expect(got.tiles.tiles).toBe(0);
  });

  maybe("accepts every fixture's layer as it is", async () => {
    const got = await page().evaluate(() => {
      const names: string[] = [];
      for (const fx of [L.fourChannelU16(), L.signedPicture(), L.floatPicture(), L.stripPicture(), L.rgbPicture("u8", 3), L.rgbPicture("u8", 4), L.rgbPicture("u16", 3), L.rgbPicture("u16", 4)]) {
        L.checkTileLayer(fx.layer);
        names.push(fx.layer.id);
      }
      return names;
    });
    expect(got.length).toBe(8);
  });

  maybe("says a lost context plainly, and does not break", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const cache = new L.TileCache(gl);
      const key = { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 };
      const tile = { width: 2, height: 2, samples: 1 as const, data: new Uint16Array(4) };
      cache.put("p", key, tile);
      (gl.getExtension("WEBGL_lose_context") as WEBGL_lose_context).loseContext();
      let message = "";
      try {
        cache.put("p", { ...key, x: 1 }, tile);
      } catch (e) {
        message = `${(e as Error).name}: ${(e as Error).message}`;
      }
      let disposed = "ok";
      try {
        cache.dispose();
      } catch (e) {
        disposed = (e as Error).message;
      }
      return { message, disposed, tiles: cache.summary().tiles };
    });
    expect(got.message).toMatch(/^RenderError: the WebGL2 context is lost/);
    expect(got.disposed).toBe("ok");
    expect(got.tiles).toBe(0);
  });

  maybe("reports the tile counts in the gpu report once a tile was sent, and not before", async () => {
    const got = await page().evaluate(() => {
      const r = L.mount(64, 64, { tileBudgetBytes: 3 * 8 * 8 * 2 });
      const before = L.gpuReport(r);
      const tile = (v: number) => ({ width: 8, height: 8, samples: 1 as const, data: new Uint16Array(64).fill(v) });
      for (let x = 0; x < 5; x++) r.putTile("p", { level: 0, x, y: 0, z: 0, t: 0, channel: 0 }, tile(x));
      const after = L.gpuReport(r);
      const stats = r.tileStats();
      r.dispose();
      return { before, after, stats };
    });
    expect(got.before).toEqual({ webgl2: true, software: expect.any(Boolean), backend: "webgl2", capped: 0 });
    expect(got.after).toMatchObject({ tileTextures: 3, tileBytes: 3 * 128, tileUploads: 5, tileEvictions: 2 });
    expect(got.stats).toMatchObject({ images: 1, tiles: 3, bytes: 3 * 128, uploads: 5, evictions: 2 });
  });

  maybe("records the time to send one 1,024 x 1,024 u16 tile", async () => {
    const got = await page().evaluate(() => {
      const gl = L.makeContext();
      const cache = new L.TileCache(gl, undefined, { budgetBytes: 64 * 1024 * 1024 });
      const data = Uint16Array.from({ length: 1024 * 1024 }, (_, i) => i % 65536);
      const tile = { width: 1024, height: 1024, samples: 1 as const, data };
      const times: number[] = [];
      for (let k = 0; k < 12; k++) {
        const t0 = performance.now();
        cache.put("p", { level: 0, x: k, y: 0, z: 0, t: 0, channel: 0 }, tile);
        gl.finish();
        times.push(performance.now() - t0);
      }
      const sorted = [...times].sort((a, b) => a - b);
      const renderer = String(gl.getParameter(gl.RENDERER));
      cache.dispose();
      return { median: sorted[6] as number, max: sorted[11] as number, renderer };
    });
    console.log(`VIV-13c: one 1,024 x 1,024 u16 tile, put and finish, median ${got.median.toFixed(2)} ms, max ${got.max.toFixed(2)} ms (${got.renderer})`);
    // a record, not a bound that means anything on a software context: only that it is not absurd
    expect(got.median).toBeLessThan(2000);
  });
});
