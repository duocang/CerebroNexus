// VIV-13h: the Canvas 2D renderer draws a tiled picture, in a Chrome that cannot make a WebGL2 context
// (`--disable-3d-apis`, `openSessionWithoutWebgl`). The picture it reads back (`snapshot`) is compared with the reference
// of VIV-13a (`helpers/tile-reference.ts`), which is computed here, in node, from the same fixture. Skipped when this
// machine has no Chrome. The same comparison with the WebGL2 renderer (VIV-13d) is not here: see the todo's note.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { visibleTiles } from "@cnx/derive";
import type { TileChannel, TileKey, TileLayer } from "@cnx/render";
import { dataToPanel, fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { bundlePage, openSessionWithoutWebgl } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import { fourChannelU16, rgbPicture } from "./helpers/tile-fixture";
import type { TileFixture } from "./helpers/tile-fixture";
import { renderReference } from "./helpers/tile-reference";
import type { Affine } from "./helpers/tile-reference";

const script = await bundlePage();
const session = await openSessionWithoutWebgl(script);
afterAll(async () => {
  await session?.browser.close();
}, 120_000);
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

const PANEL = { w: 256, h: 192 };
const BOUNDS = [[0, 600], [0, 400]] as const;
const camera = (c: Partial<Camera2D> & { zoom: number }): Camera2D => ({ kind: "2d", cx: 300, cy: 200, rotation_degrees: 0, flip_x: false, flip_y: false, ...c });

/** The zoom that puts `scale` CSS pixels on one unit of the space in a panel of `w` x `h`. */
const zoomFor = (scale: number, w = PANEL.w, h = PANEL.h): number => scale / fitScale(BOUNDS, { width: w, height: h });

/** The space to the device pixels of the panel (its own top left is 0, 0), from the camera: what the reference needs. */
function panelFromSpace(cam: Camera2D, dpr: number, w = PANEL.w, h = PANEL.h): Affine {
  const size = { width: w, height: h };
  const o = dataToPanel(cam, BOUNDS, size, true, 0, 0);
  const x = dataToPanel(cam, BOUNDS, size, true, 1, 0);
  const y = dataToPanel(cam, BOUNDS, size, true, 0, 1);
  return [dpr * (x[0] - o[0]), dpr * (x[1] - o[1]), dpr * (y[0] - o[0]), dpr * (y[1] - o[1]), dpr * o[0], dpr * o[1]];
}

/** The tiles of a fixture for the reference, made once. */
function lookup(f: TileFixture, accept: (key: TileKey) => boolean = () => true): (key: TileKey) => ReturnType<TileFixture["tile"]> | undefined {
  const made = new Map<string, ReturnType<TileFixture["tile"]>>();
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

/** The levels the renderer tries for a view: the one the view needs, then the coarsest. */
function levelsOf(layer: TileLayer, cam: Camera2D, dpr: number, w = PANEL.w, h = PANEL.h): number[] {
  const { level } = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera: cam, bounds: BOUNDS, rect: { width: w, height: h }, yDown: true, dpr, maxTiles: 256 });
  const last = layer.levels.length - 1;
  return level < last ? [level, last] : [level];
}

function compare(want: Uint8Array, got: ArrayLike<number>, limit: number): { max: number; over: number } {
  let max = 0;
  let over = 0;
  for (let p = 0; p < want.length / 4; p++) {
    let worst = 0;
    for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs((want[p * 4 + k] as number) - (got[p * 4 + k] as number)));
    max = Math.max(max, worst);
    if (worst > limit) over += 1;
  }
  return { max, over: over / (want.length / 4) };
}

interface Drawn {
  pixels: number[];
  composes: number;
  uploads: number;
  evictions: number;
  channelsCapped: Record<string, { drawn: number; of: number }>;
  ms: number;
}

// helpers that live in the page: one renderer at a time
const OPEN = (): void => {
  type W = { __t?: unknown };
  const T = {
    r: null as null | ReturnType<typeof L.mount2d>,
    fx: null as null | TileFixture,
    dpr: 1,
    rect: { x: 20, y: 10, width: 256, height: 192 },
    open(o: { fixture: string; args?: unknown[]; dpr: number; width?: number; height?: number; budget?: number; settle?: number }) {
      document.querySelectorAll("canvas").forEach((c) => c.remove());
      const width = o.width ?? 300;
      const height = o.height ?? 220;
      this.r?.dispose();
      const r = L.mount2d(width, height, { settleMs: o.settle ?? 0, ...(o.budget === undefined ? {} : { tileBudgetBytes: o.budget }) });
      r.resize(width, height, o.dpr);
      r.addSpace("s", { xy: new Float32Array([300, 200]), rank: new Uint32Array([0]), bounds: [[0, 600], [0, 400]], yDown: true });
      this.r = r;
      this.dpr = o.dpr;
      this.rect = { x: 20, y: 10, width: o.width === undefined ? 256 : o.width - 44, height: o.height === undefined ? 192 : o.height - 28 };
      const make = (L as unknown as Record<string, ((...a: unknown[]) => TileFixture) | undefined>)[o.fixture];
      if (make === undefined) throw new Error(`no fixture ${o.fixture}`);
      this.fx = make(...(o.args ?? []));
      return this.fx.layer.id;
    },
    put(levels: number[], channels?: number[]) {
      const fx = this.fx as TileFixture;
      const r = this.r as ReturnType<typeof L.mount2d>;
      for (const level of levels) for (const key of fx.keys(level, channels)) r.putTile(fx.layer.id, key, fx.tile(key));
    },
    draw(o: { layer: TileLayer; camera: unknown; background?: string; points?: boolean; quiet?: boolean }): Drawn {
      const r = this.r as ReturnType<typeof L.mount2d> & { stats: { tileComposes: number; channelsCapped: Drawn["channelsCapped"] } };
      r.setPanel("p", {
        space: "s",
        rect: this.rect,
        camera: o.camera as never,
        coloring: { kind: "cat", codes: new Uint8Array([0]), colors: ["#ff00ff"] },
        size: 10,
        opacity: 1,
        share: o.points === true ? 1 : 0,
        background: o.background ?? "#00000000",
        tiles: o.layer,
      });
      const t0 = performance.now();
      r.flush();
      const ms = performance.now() - t0;
      const stats = r.tileStats();
      return { pixels: o.quiet === true ? [] : Array.from(r.snapshot(this.rect)), composes: r.stats.tileComposes, uploads: stats.uploads, evictions: stats.evictions, channelsCapped: { ...r.stats.channelsCapped }, ms };
    },
  };
  (window as unknown as W).__t = T;
};
type Remote = {
  open(o: { fixture: string; args?: unknown[]; dpr: number; width?: number; height?: number; budget?: number; settle?: number }): string;
  put(levels: number[], channels?: number[]): void;
  draw(o: { layer: TileLayer; camera: unknown; background?: string; points?: boolean; quiet?: boolean }): Drawn;
};
declare const L: typeof Lib;
declare const __t: Remote;

async function ready(): Promise<void> {
  if (await page().evaluate(() => (window as unknown as { __t?: unknown }).__t !== undefined)) return;
  await page().evaluate(OPEN);
}

const ch = (index: number, color: string, min: number, max: number): TileChannel => ({ index, visible: true, color, min, max, colormap: null, side: "both" });

describe("the Canvas 2D renderer draws a tiled picture", { timeout: 180_000 }, () => {
  maybe("matches the reference to within 1 at whole-number scales with 4 channels, DPR 1 and 2 (level 0, then level 1)", async () => {
    await ready();
    const f = fourChannelU16();
    for (const dpr of [1, 2]) {
      for (const scale of [1, 2, 0.5]) {
        const cam = camera({ zoom: zoomFor(scale) });
        await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr });
        await page().evaluate(() => __t.put([0, 1, 2]));
        const got = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam });
        const want = renderReference(f.layer, lookup(f), { width: PANEL.w * dpr, height: PANEL.h * dpr, panelFromSpace: panelFromSpace(cam, dpr), levels: levelsOf(f.layer, cam, dpr) });
        const r = compare(want, got.pixels, 1);
        expect(r.max, `dpr ${dpr} scale ${scale}`).toBeLessThanOrEqual(1);
        expect(got.pixels.length).toBe(PANEL.w * PANEL.h * 4 * dpr * dpr);
      }
    }
  });

  maybe("matches the reference for turned, sheared and non-whole-number views, all but 1% of the pixels within 2", async () => {
    await ready();
    const f = fourChannelU16();
    const sheared: TileLayer = { ...f.layer, matrix: [1, 0.15, 0.3, 1.1, 20, -10] };
    const views: Array<[string, Camera2D, TileLayer]> = [
      ["turned 30", camera({ zoom: zoomFor(0.9), rotation_degrees: 30 }), f.layer],
      ["turned -75 and flipped", camera({ zoom: zoomFor(0.43), rotation_degrees: -75, flip_x: true, cx: 280, cy: 190 }), f.layer],
      ["scale 1.37", camera({ zoom: zoomFor(1.37), cx: 310, cy: 180 }), f.layer],
      ["sheared picture", camera({ zoom: zoomFor(0.8), rotation_degrees: 12 }), sheared],
    ];
    for (const dpr of [1, 2]) {
      await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr });
      await page().evaluate(() => __t.put([0, 1, 2]));
      for (const [name, cam, layer] of views) {
        const got = await page().evaluate((o) => __t.draw(o), { layer, camera: cam });
        const want = renderReference(layer, lookup(f), { width: PANEL.w * dpr, height: PANEL.h * dpr, panelFromSpace: panelFromSpace(cam, dpr), levels: levelsOf(layer, cam, dpr) });
        expect(compare(want, got.pixels, 2).over, `${name}, dpr ${dpr}`).toBeLessThanOrEqual(0.01);
      }
    }
  });

  maybe("composes again, and only composes, when the window, a colour, a channel's visibility or a colour scale changes; the tiles are not asked for again", async () => {
    await ready();
    const f = fourChannelU16();
    const cam = camera({ zoom: zoomFor(1) });
    await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr: 1 });
    await page().evaluate(() => __t.put([0, 1, 2]));
    const base = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam });
    const variants: Array<[string, TileChannel[]]> = [
      ["window", [{ ...(f.layer.channels[0] as TileChannel), min: 10000, max: 30000 }, ...f.layer.channels.slice(1)]],
      ["colour", [{ ...(f.layer.channels[0] as TileChannel), color: "#ff8800" }, ...f.layer.channels.slice(1)]],
      ["visibility", [f.layer.channels[0] as TileChannel, { ...(f.layer.channels[1] as TileChannel), visible: false }, ...f.layer.channels.slice(2)]],
      ["colour scale", [{ ...(f.layer.channels[0] as TileChannel), colormap: "viridis" }, ...f.layer.channels.slice(1)]],
    ];
    let before = base;
    const seen = new Set<string>([base.pixels.join(",")]);
    for (const [name, channels] of variants) {
      const layer: TileLayer = { ...f.layer, channels };
      const got = await page().evaluate((o) => __t.draw(o), { layer, camera: cam });
      const want = renderReference(layer, lookup(f), { width: PANEL.w, height: PANEL.h, panelFromSpace: panelFromSpace(cam, 1), levels: levelsOf(layer, cam, 1) });
      expect(compare(want, got.pixels, 1).max, name).toBeLessThanOrEqual(1);
      expect(got.composes, name).toBe(before.composes + 1);
      expect(got.uploads, name).toBe(base.uploads);
      expect(got.evictions, name).toBe(0);
      // each is a new picture
      expect(seen.has(got.pixels.join(",")), name).toBe(false);
      seen.add(got.pixels.join(","));
      before = got;
    }
    // the same layer drawn again is not composed again, and a new opacity only redraws what was composed
    const again = await page().evaluate((o) => __t.draw(o), { layer: { ...f.layer, channels: variants[3]?.[1] as TileChannel[] }, camera: cam });
    expect(again.composes).toBe(before.composes);
    const half = await page().evaluate((o) => __t.draw(o), { layer: { ...f.layer, channels: variants[3]?.[1] as TileChannel[], opacity: 0.5 }, camera: cam, background: "#ffffffff" });
    expect(half.composes).toBe(before.composes);
    const want = renderReference({ ...f.layer, channels: variants[3]?.[1] as TileChannel[], opacity: 0.5 }, lookup(f), {
      width: PANEL.w,
      height: PANEL.h,
      panelFromSpace: panelFromSpace(cam, 1),
      levels: levelsOf(f.layer, cam, 1),
      background: [255, 255, 255, 255],
    });
    expect(compare(want, half.pixels, 2).max).toBeLessThanOrEqual(2);
  });

  maybe("draws the first 8 of 9 channels and says so in the panel", async () => {
    await ready();
    const f = fourChannelU16();
    const nine: TileChannel[] = Array.from({ length: 9 }, (_, i) => ch(i, ["#ff0000", "#00ff00", "#0000ff", "#ffffff", "#ffff00", "#00ffff", "#ff00ff", "#ff8800", "#0088ff"][i] as string, 0, 60000));
    const layer: TileLayer = { ...f.layer, channels: nine };
    const cam = camera({ zoom: zoomFor(1) });
    await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr: 1 });
    await page().evaluate(() => __t.put([0, 1, 2], [0, 1, 2, 3, 4, 5, 6, 7, 8]));
    const got = await page().evaluate((o) => __t.draw(o), { layer, camera: cam });
    expect(got.channelsCapped).toEqual({ p: { drawn: 8, of: 9 } });
    const first8: TileLayer = { ...layer, channels: nine.slice(0, 8) };
    const want = renderReference(first8, lookup(f), { width: PANEL.w, height: PANEL.h, panelFromSpace: panelFromSpace(cam, 1), levels: levelsOf(first8, cam, 1) });
    // the picture is the first 8 channels (the ninth would add blue, which saturates less); the words are at the bottom left
    const top = PANEL.h - 20;
    let wrong = 0;
    let inked = 0;
    for (let p = 0; p < PANEL.w * PANEL.h; p++) {
      const y = Math.floor(p / PANEL.w);
      const x = p % PANEL.w;
      const diff = [0, 1, 2, 3].some((k) => Math.abs((want[p * 4 + k] as number) - (got.pixels[p * 4 + k] as number)) > 1);
      if (y < top && diff) wrong += 1;
      if (y >= top && x < 150 && diff) inked += 1;
    }
    expect(wrong).toBe(0);
    expect(inked).toBeGreaterThan(100);
    // with 8 channels there is no notice and nothing differs anywhere
    const eight = await page().evaluate((o) => __t.draw(o), { layer: first8, camera: cam });
    expect(eight.channelsCapped).toEqual({});
    expect(compare(want, eight.pixels, 1).max).toBeLessThanOrEqual(1);
  });

  maybe("draws a colour picture, and puts points over the picture", async () => {
    await ready();
    const f = rgbPicture("u8");
    const cam = camera({ zoom: zoomFor(1.2), cx: 150, cy: 100 });
    await page().evaluate((o) => __t.open(o), { fixture: "rgbPicture", args: ["u8"], dpr: 1 });
    await page().evaluate(() => __t.put([0, 1]));
    const got = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam });
    const want = renderReference(f.layer, lookup(f), { width: PANEL.w, height: PANEL.h, panelFromSpace: panelFromSpace(cam, 1), levels: levelsOf(f.layer, cam, 1) });
    expect(compare(want, got.pixels, 1).max).toBeLessThanOrEqual(1);
    // the point at (300, 200) is off this view; look at it where it is on a view centred on it
    const cam2 = camera({ zoom: zoomFor(0.5), cx: 150, cy: 100 });
    const withPoint = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam2, points: true });
    const [px, py] = dataToPanel(cam2, BOUNDS, { width: PANEL.w, height: PANEL.h }, true, 300, 200);
    const o = (Math.floor(py) * PANEL.w + Math.floor(px)) * 4;
    expect(withPoint.pixels.slice(o, o + 4)).toEqual([255, 0, 255, 255]);
  });

  maybe("stays in its byte budget, keeps what the panel draws, and draws a tile that was taken out once it is put again", async () => {
    await ready();
    const f = fourChannelU16();
    const cam = camera({ zoom: zoomFor(1) });
    const tile = 256 * 256 * 2;
    // room for 18 of the 24 tiles of level 0 (6 per channel): putting the 24 takes the first 6, those of channel 0
    await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr: 1, budget: 18 * tile });
    await page().evaluate(() => __t.put([0], [0, 1, 2, 3]));
    const held = await page().evaluate(() => {
      const r = (__t as unknown as { r: { tileStats(): { bytes: number; tiles: number; evictions: number }; hasTile(i: string, k: unknown): boolean } }).r;
      const id = "u16x4";
      return { stats: r.tileStats(), channel0: r.hasTile(id, { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 }), channel3: r.hasTile(id, { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 3 }) };
    });
    expect(held.stats).toMatchObject({ tiles: 18, bytes: 18 * tile, evictions: 6 });
    expect([held.channel0, held.channel3]).toEqual([false, true]);
    // drawn without channel 0: the picture of the other three
    const gone = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam });
    const levels = levelsOf(f.layer, cam, 1);
    const without = renderReference(f.layer, lookup(f, (k) => k.level === 0 && k.channel !== 0), { width: PANEL.w, height: PANEL.h, panelFromSpace: panelFromSpace(cam, 1), levels });
    expect(compare(without, gone.pixels, 1).max).toBeLessThanOrEqual(1);
    // put again, the tiles the panel draws are named, so those stay and the budget gives way by the tiles put: the picture is whole
    await page().evaluate(() => __t.put([0], [0]));
    const back = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam });
    const whole = renderReference(f.layer, lookup(f, (k) => k.level === 0), { width: PANEL.w, height: PANEL.h, panelFromSpace: panelFromSpace(cam, 1), levels });
    expect(compare(whole, back.pixels, 1).max).toBeLessThanOrEqual(1);
    expect(compare(without, back.pixels, 1).over).toBeGreaterThan(0.1);
  });

  maybe("draws what the old composition was while the camera moves, and composes the new view once it stops", async () => {
    await ready();
    const f = fourChannelU16();
    const still = camera({ zoom: zoomFor(1) });
    const moved = camera({ zoom: zoomFor(1), cx: 340, cy: 210 });
    await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr: 1, settle: 200 });
    await page().evaluate(() => __t.put([0, 1, 2]));
    const first = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: still });
    const during = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: moved });
    // the same composition drawn at the new place: not composed again, and not the new view
    expect(during.composes).toBe(first.composes);
    const want = renderReference(f.layer, lookup(f), { width: PANEL.w, height: PANEL.h, panelFromSpace: panelFromSpace(moved, 1), levels: levelsOf(f.layer, moved, 1) });
    expect(compare(want, during.pixels, 2).over).toBeGreaterThan(0.01);
    // the old picture moved by (-40, -10) device pixels: a pixel that is inside both is the old one's pixel at the old place
    const at = (img: number[], x: number, y: number): number[] => img.slice((y * PANEL.w + x) * 4, (y * PANEL.w + x) * 4 + 4);
    expect(at(during.pixels, 100, 80)).toEqual(at(first.pixels, 140, 90));
    // and after the camera has been still, the next frame is the new view
    await page().evaluate(() => new Promise((done) => setTimeout(done, 400)));
    const after = await page().evaluate(() => {
      const r = (__t as unknown as { r: { flush(): number; snapshot(rect: unknown): Uint8Array; stats: { tileComposes: number } } }).r;
      const rect = (__t as unknown as { rect: unknown }).rect;
      r.flush();
      return { pixels: Array.from(r.snapshot(rect)), composes: r.stats.tileComposes };
    });
    expect(after.composes).toBe(first.composes + 1);
    expect(compare(want, after.pixels, 1).max).toBeLessThanOrEqual(1);
  });

  maybe("draws nothing for a picture none of whose tiles has arrived, and refuses a layer with a field missing", async () => {
    await ready();
    const f = fourChannelU16();
    const cam = camera({ zoom: zoomFor(1) });
    await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr: 1 });
    const got = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam });
    expect(got.pixels.every((v) => v === 0)).toBe(true);
    const message = await page().evaluate((o) => {
      try {
        __t.draw(o);
        return "no error";
      } catch (e) {
        return (e as Error).message;
      }
    }, { layer: { ...f.layer, channels: [] }, camera: cam });
    expect(message).toMatch(/channels is missing or empty/);
  });

  maybe("records the time to compose and to compose again: 4 channels, 800 x 600 canvas (a 756 x 572 panel the picture fills), DPR 1 and 2, no WebGL2", async () => {
    await ready();
    const f = fourChannelU16();
    // 1.5 pixels to a unit: the 600 x 400 picture is 900 x 600, more than the panel, so every pixel of it is composed
    const cam = camera({ zoom: zoomFor(1.5, 756, 572) });
    for (const dpr of [1, 2]) {
      await page().evaluate((o) => __t.open(o), { fixture: "fourChannelU16", dpr, width: 800, height: 600 });
      await page().evaluate(() => __t.put([0, 1, 2]));
      const first = await page().evaluate((o) => __t.draw(o), { layer: f.layer, camera: cam, quiet: true });
      const again: number[] = [];
      for (const max of [50000, 40000, 30000, 20000, 10000]) {
        const layer: TileLayer = { ...f.layer, channels: [{ ...(f.layer.channels[0] as TileChannel), max }, ...f.layer.channels.slice(1)] };
        again.push((await page().evaluate((o) => __t.draw(o), { layer, camera: cam, quiet: true })).ms);
      }
      again.sort((a, b) => a - b);
      console.log(`canvas2d tiles, 4 channels, 800 x 600 canvas, DPR ${dpr}: first composition ${first.ms.toFixed(0)} ms; recompose after a setting change: min ${again[0]?.toFixed(0)} ms, median ${again[2]?.toFixed(0)} ms, max ${again[4]?.toFixed(0)} ms (5 runs)`);
      // spec 10.5: the first tile visible in 10 s; a frame under a second is a guess, held as a loose bound here
      expect(first.ms).toBeLessThan(10_000);
      expect(again[2] as number).toBeLessThan(3_000);
    }
  }, 120_000);
});
