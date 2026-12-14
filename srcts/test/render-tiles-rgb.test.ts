// VIV-13f: the WebGL2 drawing of a colour (`rgb`) tiled picture, and of a picture kept as strips, in a real browser
// (software WebGL2); skipped when this machine has no Chrome. Each scene is drawn by the renderer, read back with
// `snapshot`, and compared with `renderReference` (test/helpers/tile-reference.ts), which goes from the pixel to the
// sample on the CPU and shares no code with the renderer. Where a test says a pixel is "the original colour" it is
// compared with the fixture's own sample numbers, not with the reference. What a tile is that came out of the real
// decoders (JPEG strips, raw tiles) is in render-tiles-rgb-decoded.test.ts.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { visibleTiles } from "@cnx/derive";
import type { TileKey, TileLayer } from "@cnx/render";
import { dataToPanel, fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import { sourceOf } from "./browser/tile-scene";
import type { SceneInput, SceneResult, Source } from "./browser/tile-scene";
import { renderReference } from "./helpers/tile-reference";
import type { Affine } from "./helpers/tile-reference";

type L = typeof Lib;
declare const L: L;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
});
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

type Bounds = [[number, number], [number, number]];
type Size = { width: number; height: number };

const PICTURE: Bounds = [[0, 300], [0, 200]];
const STRIPS: Bounds = [[0, 200], [0, 600]];

interface Case {
  source: Source;
  layer?: Partial<TileLayer>;
  panel?: Size;
  dpr?: number;
  /** Panel pixels (CSS) for one pixel of level 0. */
  scale: number;
  center: [number, number];
  rotation?: number;
  bounds?: Bounds;
  background?: string;
}

/** The camera, the tiles to give, and the reference picture of a case. A colour picture has the one channel 0, whatever its settings say. */
function plan(c: Case, held?: (key: TileKey) => boolean) {
  const fx = sourceOf(c.source);
  const layer: TileLayer = { ...fx.layer, ...c.layer };
  const panel = c.panel ?? { width: 300, height: 200 };
  const dpr = c.dpr ?? 1;
  const bounds = c.bounds ?? PICTURE;
  const camera: Camera2D = { kind: "2d", cx: c.center[0], cy: c.center[1], zoom: c.scale / fitScale(bounds, panel), rotation_degrees: c.rotation ?? 0, flip_x: false, flip_y: false };
  const shown = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera, bounds, rect: panel, yDown: true, dpr, maxTiles: 256 });
  const refs = [...shown.tiles, ...shown.coarse];
  const keys: TileKey[] = refs.map((r) => ({ ...r, z: layer.plane.z, t: layer.plane.t, channel: 0 }));
  const input: SceneInput = { source: c.source, layer: c.layer ?? {}, panel, dpr, camera, bounds, ...(c.background === undefined ? {} : { background: c.background }) };
  const reference = (lookup?: (key: TileKey) => "put" | "absent" | "missing"): Uint8Array => {
    const last = layer.levels.length - 1;
    const bg = c.background === undefined ? undefined : hexRgba(c.background);
    const what = lookup ?? ((k: TileKey) => (held === undefined || held(k) ? "put" : "missing"));
    // a tile is made once: the reference asks for it for every pixel
    const made = new Map<string, ReturnType<typeof fx.tile>>();
    const tileOf = (key: TileKey): ReturnType<typeof fx.tile> => {
      const name = `${key.level}/${key.x}/${key.y}/${key.z}/${key.t}/${key.channel}`;
      let tile = made.get(name);
      if (tile === undefined) {
        tile = fx.tile(key);
        made.set(name, tile);
      }
      return tile;
    };
    return renderReference(layer, (key) => {
      const w = what(key);
      return w === "absent" ? null : w === "missing" ? undefined : tileOf(key);
    }, {
      width: panel.width * dpr,
      height: panel.height * dpr,
      panelFromSpace: panelFromSpace(camera, bounds, panel, dpr),
      levels: shown.level === last ? [shown.level] : [shown.level, last],
      ...(bg === undefined ? {} : { background: bg }),
    });
  };
  return { fx, layer, panel, dpr, camera, bounds, shown, keys, input, reference };
}

function panelFromSpace(camera: Camera2D, bounds: Bounds, panel: Size, dpr: number): Affine {
  const at = (x: number, y: number): [number, number] => dataToPanel(camera, bounds, panel, true, x, y);
  const [x0, y0] = at(0, 0);
  const [x1, y1] = at(1, 0);
  const [x2, y2] = at(0, 1);
  return [(x1 - x0) * dpr, (y1 - y0) * dpr, (x2 - x0) * dpr, (y2 - y0) * dpr, x0 * dpr, y0 * dpr];
}

/** `#rrggbbaa` as premultiplied bytes. */
function hexRgba(color: string): [number, number, number, number] {
  const n = (i: number): number => parseInt(color.slice(i, i + 2), 16);
  const a = n(7) / 255;
  return [Math.round(n(1) * a), Math.round(n(3) * a), Math.round(n(5) * a), n(7)];
}

/** The largest byte difference, and how many pixels differ by more than 2 in any byte. */
function compare(got: ArrayLike<number>, want: Uint8Array): { max: number; over2: number; total: number } {
  let max = 0;
  let over2 = 0;
  const total = want.length / 4;
  for (let i = 0; i < total; i++) {
    let worst = 0;
    for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs((got[i * 4 + k] as number) - (want[i * 4 + k] as number)));
    max = Math.max(max, worst);
    if (worst > 2) over2 += 1;
  }
  return { max, over2, total };
}

async function draw(input: SceneInput, keys: readonly TileKey[], name = "scene"): Promise<SceneResult> {
  return page().evaluate(
    ({ name, input, keys }) => {
      L.openScene(name, { ...input, puts: keys.map((key) => ({ key })) });
      return L.drawScene(name);
    },
    { name, input, keys: [...keys] },
  );
}

const at = (pixels: ArrayLike<number>, width: number, x: number, y: number): number[] => Array.from({ length: 4 }, (_, k) => pixels[(y * width + x) * 4 + k] as number);

/** The 8-bit colour of pixel `(x, y)` of level 0 of a colour fixture, from its own sample numbers. */
const original = (c: Case, x: number, y: number): number[] => {
  const fx = sourceOf(c.source);
  const div = fx.layer.dtype === "u16" ? 257 : 1;
  return fx.pixel({ level: 0, z: 0, t: 0, channel: 0 }, x, y).slice(0, 3).map((v) => Math.round(v / div));
};

const FORMATS: Array<{ name: string; source: Source }> = [
  { name: "RGB8 (u8, 3 samples)", source: { fixture: "rgb-u8-3" } },
  { name: "RGBA8 (u8, 4 samples)", source: { fixture: "rgb-u8-4" } },
  { name: "RGB16UI (u16, 3 samples)", source: { fixture: "rgb-u16-3" } },
  { name: "RGBA16UI (u16, 4 samples)", source: { fixture: "rgb-u16-4" } },
];

describe("colour tile drawing (WebGL2)", () => {
  for (const f of FORMATS) {
    for (const dpr of [1, 2]) {
      maybe(`draws ${f.name} in the colours it holds: DPR ${dpr}, 1:1`, async () => {
        const c: Case = { source: f.source, dpr, scale: 1, center: [150, 100] };
        const p = plan(c);
        const got = await draw(p.input, p.keys);
        const w = p.panel.width * dpr;
        expect(compare(got.pixels, p.reference()).max).toBeLessThanOrEqual(1);
        // the pixels of the picture are the picture's own colours (a pixel of the panel is `dpr` pixels of the canvas)
        for (const [x, y] of [[0, 0], [37, 11], [150, 100], [211, 143], [299, 199], [20, 20], [40, 20]] as const) {
          const px = at(got.pixels, w, Math.floor(x * dpr + dpr / 2), Math.floor(y * dpr + dpr / 2));
          const want = original(c, x, y);
          for (let k = 0; k < 3; k++) expect(Math.abs((px[k] as number) - (want[k] as number)), `${x},${y} channel ${k}`).toBeLessThanOrEqual(1);
          // opaque: a fourth sample (0 in the fixture) is not an opacity
          expect(px[3]).toBe(255);
        }
        expect(got.tilesDrawn).toBeGreaterThanOrEqual(4);
      });
    }
  }

  maybe("ignores the channel settings of a colour picture: hidden, a window that would be refused, a colour scale, a colour", async () => {
    const base: Case = { source: { fixture: "rgb-u8-3" }, scale: 1, center: [150, 100] };
    const plain = plan(base);
    const settings = plan({ ...base, layer: { channels: [{ index: 0, visible: false, color: "#ff0000", min: 5, max: 5, colormap: "viridis", side: "left" }] } });
    const run = await page().evaluate(
      ({ input, keys, edited }) => {
        L.openScene("settings", { ...input, puts: keys.map((key) => ({ key })) });
        const first = L.drawScene("settings");
        // the same scene with the settings changed afterwards: a frame, no upload
        const after = L.drawScene("settings", { layer: { channels: edited } });
        return { first, after };
      },
      { input: plain.input, keys: plain.keys, edited: settings.layer.channels },
    );
    expect(compare(run.first.pixels, plain.reference()).max).toBeLessThanOrEqual(1);
    // (a count, not a diff of two arrays of 240 000 numbers)
    expect(run.after.pixels.filter((v, i) => v !== run.first.pixels[i]).length).toBe(0);
    expect(run.after.tileUploads).toBe(run.first.tileUploads);
    expect(run.after.flushed).toBe(1);
    // given at the start too
    const direct = await draw(settings.input, settings.keys, "direct");
    expect(direct.pixels.filter((v, i) => v !== run.first.pixels[i]).length).toBe(0);
    // not an empty comparison: the picture is there
    expect(at(run.first.pixels, 300, 150, 100)).toEqual([...original(base, 150, 100), 255]);
  });

  for (const scale of [1, 2]) {
    maybe(`does not draw the pad of an edge tile or stretch a narrow one: picture edge at 300 x 200, ${scale}:1`, async () => {
      const wide = scale === 1;
      const c: Case = { source: { fixture: "rgb-u8-3" }, scale, center: wide ? [150, 100] : [270, 170], ...(wide ? { panel: { width: 360, height: 260 } } : { panel: { width: 256, height: 192 } }) };
      const p = plan(c);
      const got = await draw(p.input, p.keys);
      expect(compare(got.pixels, p.reference()).max).toBeLessThanOrEqual(1);
      const m = panelFromSpace(p.camera, p.bounds, p.panel, 1);
      const w = p.panel.width;
      const edgeX = Math.round(m[0] * 300 + m[4]);
      const edgeY = Math.round(m[3] * 200 + m[5]);
      // the last column and row of the picture have their own colours (a stretched edge tile would show an earlier one)
      // (a row and a column that are on the panel in both views)
      const row = wide ? 100 : 170;
      const col = wide ? 100 : 280;
      const last = at(got.pixels, w, edgeX - 1, Math.round(m[3] * (row + 0.5) + m[5]));
      const want = original(c, 299, row);
      expect(Math.abs((last[0] as number) - (want[0] as number))).toBeLessThanOrEqual(1);
      expect(Math.abs((last[1] as number) - (want[1] as number))).toBeLessThanOrEqual(1);
      // past the picture: nothing (the pad of the stored tile is magenta)
      expect(at(got.pixels, w, edgeX + 2, Math.round(m[3] * (row + 0.5) + m[5]))).toEqual([0, 0, 0, 0]);
      expect(at(got.pixels, w, Math.round(m[0] * (col + 0.5) + m[4]), edgeY + 2)).toEqual([0, 0, 0, 0]);
      expect(edgeX + 2).toBeLessThan(w);
      expect(edgeY + 2).toBeLessThan(p.panel.height);
    });
  }

  for (const f of FORMATS.filter((_, i) => i === 0 || i === 3)) {
    maybe(`draws ${f.name} rotated 30 degrees and sheared: a few pixels only at tile and picture edges differ`, async () => {
      const c: Case = { source: f.source, scale: 1.3, center: [160.3, 90.2], rotation: 30, layer: { matrix: [1, 0.2, 0.15, 1, 12, 7] }, panel: { width: 256, height: 192 } };
      const p = plan(c);
      const got = await draw(p.input, p.keys);
      const diff = compare(got.pixels, p.reference());
      expect(diff.over2 / diff.total).toBeLessThanOrEqual(0.005);
      expect(got.pixels.filter((_, i) => i % 4 === 3 && got.pixels[i] === 255).length).toBeGreaterThan(p.panel.width * p.panel.height * 0.3);
    });
  }

  maybe("draws the level the view picks and lets a finer tile hide the coarser one instead of adding to it", async () => {
    // 0.5:1 picks level 1 (150 x 100), whose tiles are the coarsest level too
    const half = plan({ source: { fixture: "rgb-u8-3" }, scale: 0.5, center: [150, 100] });
    expect(half.shown.level).toBe(1);
    const gotHalf = await draw(half.input, half.keys, "half");
    expect(compare(gotHalf.pixels, half.reference()).max).toBeLessThanOrEqual(1);
    // 1:1 picks level 0; both levels are given. Added, the picture would be near white: it is the fine tiles' colours
    const full = plan({ source: { fixture: "rgb-u8-3" }, scale: 1, center: [150, 100] });
    expect(full.shown.level).toBe(0);
    const coarse = full.keys.filter((k) => k.level === 1);
    expect(coarse.length).toBeGreaterThan(0);
    const gotFull = await draw(full.input, full.keys, "full");
    expect(compare(gotFull.pixels, full.reference()).max).toBeLessThanOrEqual(1);
    expect(at(gotFull.pixels, 300, 150, 100)).toEqual([...original({ source: { fixture: "rgb-u8-3" }, scale: 1, center: [150, 100] }, 150, 100), 255]);
    // the finer tiles have not arrived: the coarse level shows; and a tile the file does not have shows nothing under it
    const holes = (k: TileKey): "put" | "absent" | "missing" => (k.level === 0 ? (k.x === 0 && k.y === 0 ? "absent" : "missing") : "put");
    const puts = full.keys.filter((k) => holes(k) !== "missing").map((key) => ({ key, absent: holes(key) === "absent" }));
    const got = await page().evaluate(
      ({ input, puts }) => {
        L.openScene("holes", { ...input, puts });
        return L.drawScene("holes");
      },
      { input: full.input, puts },
    );
    const want = full.reference(holes);
    expect(compare(got.pixels, want).max).toBeLessThanOrEqual(1);
    expect(compare(full.reference(), want).over2).toBeGreaterThan(1000);
    // the first fine tile (128 x 128) is empty, the rest shows the coarse level (level 1 colours, which differ from level 0's by rounding only)
    expect(at(got.pixels, 300, 10, 10)).toEqual([0, 0, 0, 0]);
    expect(at(got.pixels, 300, 200, 100)[3]).toBe(255);
  });

  maybe("draws a colour picture with opacity below 1 over a background", async () => {
    const results: Array<{ what: string; max: number }> = [];
    for (const [what, opacity, background] of [["half over blue", 0.5, "#336699ff"], ["opaque over blue", 1, "#336699ff"], ["half over nothing", 0.5, undefined]] as const) {
      const p = plan({ source: { fixture: "rgb-u16-3" }, scale: 1, center: [150, 100], layer: { opacity }, ...(background === undefined ? {} : { background }) });
      const got = await draw(p.input, p.keys);
      results.push({ what, max: compare(got.pixels, p.reference()).max });
    }
    for (const r of results) expect(r.max, r.what).toBeLessThanOrEqual(2);
  });

  // 200 x 600 in virtual tiles of 256 rows: the third is stored with 88 rows
  for (const dpr of [1, 2]) {
    maybe(`draws a strip level: virtual tiles of 256 rows, the last with 88, nothing stretched (DPR ${dpr})`, async () => {
      const c: Case = { source: { fixture: "rgb-strips" }, dpr, scale: 1, center: [100, 400], panel: { width: 200, height: 420 }, bounds: STRIPS };
      const p = plan(c);
      expect(p.shown.level).toBe(0);
      // the rows 190 to 610 are on the view: all three virtual tiles
      expect(new Set(p.keys.filter((k) => k.level === 0).map((k) => k.y))).toEqual(new Set([0, 1, 2]));
      // the stored tile is the short one the store gives, not a padded 256 rows
      expect(p.fx.tile({ level: 0, x: 0, y: 2, z: 0, t: 0, channel: 0 }).height).toBe(88);
      const got = await draw(p.input, p.keys);
      expect(compare(got.pixels, p.reference()).max).toBeLessThanOrEqual(1);
      const m = panelFromSpace(p.camera, p.bounds, p.panel, dpr);
      const w = p.panel.width * dpr;
      const x = Math.floor(m[0] * 120.5 + m[4]);
      // the last row of the picture (599) has its own colour, and the row under it is empty
      const rowOf = (y0: number): number => Math.floor(m[3] * (y0 + 0.5) + m[5]);
      for (const y0 of [200, 255, 256, 511, 512, 560, 599]) {
        const px = at(got.pixels, w, x, rowOf(y0));
        const want = original(c, 120, y0);
        for (let k = 0; k < 3; k++) expect(Math.abs((px[k] as number) - (want[k] as number)), `row ${y0} channel ${k}`).toBeLessThanOrEqual(1);
      }
      expect(at(got.pixels, w, x, rowOf(599) + 3 * dpr)).toEqual([0, 0, 0, 0]);
    });
  }

  maybe("draws the coarser level of a strip picture (100 x 300, the last virtual tile 44 rows) at 0.5:1", async () => {
    const c: Case = { source: { fixture: "rgb-strips" }, scale: 0.5, center: [100, 300], panel: { width: 100, height: 320 }, bounds: STRIPS };
    const p = plan(c);
    expect(p.shown.level).toBe(1);
    expect(p.fx.tile({ level: 1, x: 0, y: 1, z: 0, t: 0, channel: 0 }).height).toBe(44);
    const got = await draw(p.input, p.keys);
    expect(compare(got.pixels, p.reference()).max).toBeLessThanOrEqual(1);
    const m = panelFromSpace(p.camera, p.bounds, p.panel, 1);
    expect(at(got.pixels, 100, 50, Math.round(m[3] * 600 + m[5]) - 1)[3]).toBe(255);
    expect(at(got.pixels, 100, 50, Math.round(m[3] * 600 + m[5]) + 2)).toEqual([0, 0, 0, 0]);
  });

  maybe("keeps a colour picture and a single-channel picture apart: tiles of the wrong kind are refused", async () => {
    const message = await page().evaluate(() => {
      const fx = L.fourChannelU16();
      const colour = L.rgbPicture("u16", 3);
      const canvas = document.createElement("canvas");
      document.body.append(canvas);
      const r = L.createRenderer(canvas);
      r.resize(300, 200, 1);
      r.addSpace("s", { xy: new Float32Array([0, 0, 300, 200]), rank: new Uint32Array([0, 1]), bounds: [[0, 300], [0, 200]], yDown: true });
      r.setPanel("p", { space: "s", rect: { x: 0, y: 0, width: 300, height: 200 }, camera: { kind: "2d", cx: 150, cy: 100, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false }, coloring: { kind: "none" }, size: 1, opacity: 1, share: 0, tiles: colour.layer });
      try {
        r.putTile(colour.layer.id, { level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 }, fx.tile({ level: 0, x: 0, y: 0, z: 0, t: 0, channel: 0 }));
        return "no error";
      } catch (e) {
        return `${(e as Error).name}: ${(e as Error).message}`;
      }
    });
    expect(message).toMatch(/^RenderError: .*1 sample\(s\) for a picture that is a colour picture/);
  });
});
