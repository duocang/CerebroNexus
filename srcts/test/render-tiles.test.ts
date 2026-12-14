// VIV-13d: the WebGL2 drawing of tiled, multi-channel pictures in a real browser (software WebGL2); skipped when this
// machine has no Chrome. Each scene is drawn by the renderer, read back with `snapshot`, and compared pixel by pixel
// with `renderReference` (test/helpers/tile-reference.ts), which goes from the pixel to the sample on the CPU and shares
// no code with the renderer. The criteria are those of docs/rebuild/contracts.md "Tile layer".
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { visibleTiles } from "@cnx/derive";
import { COLORMAP_NAMES } from "@cnx/render";
import type { TileChannel, TileDtype, TileKey, TileLayer } from "@cnx/render";
import { dataToPanel, fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import { sourceOf } from "./browser/tile-scene";
import type { Ramp, SceneInput, SceneResult, Source } from "./browser/tile-scene";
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

interface Case {
  source: Source;
  layer?: Partial<TileLayer>;
  panel?: { width: number; height: number };
  dpr?: number;
  /** Panel pixels (CSS) for one pixel of level 0. */
  scale: number;
  center: [number, number];
  rotation?: number;
  bounds?: Bounds;
  background?: string;
}

const BOUNDS_FIXTURE: Bounds = [[0, 600], [0, 400]];

/** Everything a test needs to know about a case from the Node side: the camera, the tiles to give, the reference picture. */
function plan(c: Case, held?: (key: TileKey) => boolean) {
  const fx = sourceOf(c.source);
  const layer: TileLayer = { ...fx.layer, ...c.layer };
  const panel = c.panel ?? { width: 256, height: 192 };
  const dpr = c.dpr ?? 1;
  const bounds = c.bounds ?? BOUNDS_FIXTURE;
  const camera: Camera2D = { kind: "2d", cx: c.center[0], cy: c.center[1], zoom: c.scale / fitScale(bounds, panel), rotation_degrees: c.rotation ?? 0, flip_x: false, flip_y: false };
  const shown = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera, bounds, rect: panel, yDown: true, dpr, maxTiles: 256 });
  const channels = layer.channels.filter((ch) => ch.visible);
  const refs = [...shown.tiles, ...shown.coarse];
  const keys: TileKey[] = channels.flatMap((ch) => refs.map((r) => ({ ...r, z: layer.plane.z, t: layer.plane.t, channel: ch.index })));
  const input: SceneInput = { source: c.source, layer: c.layer ?? {}, panel, dpr, camera, bounds, ...(c.background === undefined ? {} : { background: c.background }) };
  return { fx, layer, panel, dpr, bounds, camera, shown, keys, input, reference: (layerNow: TileLayer, lookup?: (key: TileKey) => "put" | "absent" | "missing") => reference(c, fx, layerNow, panel, dpr, bounds, camera, shown.level, lookup ?? ((k) => (held === undefined || held(k) ? "put" : "missing"))) };
}

function panelFromSpace(camera: Camera2D, bounds: Bounds, panel: { width: number; height: number }, dpr: number): Affine {
  const at = (x: number, y: number): [number, number] => dataToPanel(camera, bounds, panel, true, x, y);
  const [x0, y0] = at(0, 0);
  const [x1, y1] = at(1, 0);
  const [x2, y2] = at(0, 1);
  return [(x1 - x0) * dpr, (y1 - y0) * dpr, (x2 - x0) * dpr, (y2 - y0) * dpr, x0 * dpr, y0 * dpr];
}

function reference(c: Case, fx: ReturnType<typeof sourceOf>, layer: TileLayer, panel: { width: number; height: number }, dpr: number, bounds: Bounds, camera: Camera2D, level: number, lookup: (key: TileKey) => "put" | "absent" | "missing"): Uint8Array {
  const last = layer.levels.length - 1;
  const bg = c.background === undefined ? undefined : hexRgba(c.background);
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
    const what = lookup(key);
    return what === "absent" ? null : what === "missing" ? undefined : tileOf(key);
  }, {
    width: panel.width * dpr,
    height: panel.height * dpr,
    panelFromSpace: panelFromSpace(camera, bounds, panel, dpr),
    levels: level === last ? [level] : [level, last],
    ...(bg === undefined ? {} : { background: bg }),
  });
}

/** `#rrggbbaa` as premultiplied bytes. */
function hexRgba(color: string): [number, number, number, number] {
  const n = (i: number): number => parseInt(color.slice(i, i + 2), 16);
  const a = n(7) / 255;
  return [Math.round(n(1) * a), Math.round(n(3) * a), Math.round(n(5) * a), n(7)];
}

interface Diff {
  /** Largest difference in any of the four bytes. */
  max: number;
  /** Pixels with a byte that differs by more than 2. */
  over2: number;
  total: number;
  /** Of those, how many are not within 2 device pixels of a tile edge or the picture's edge. */
  offEdge: number;
}

function compare(got: ArrayLike<number>, want: Uint8Array, near?: (x: number, y: number) => boolean, width = 0): Diff {
  let max = 0;
  let over2 = 0;
  let offEdge = 0;
  const total = want.length / 4;
  for (let i = 0; i < total; i++) {
    let worst = 0;
    for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs((got[i * 4 + k] as number) - (want[i * 4 + k] as number)));
    max = Math.max(max, worst);
    if (worst > 2) {
      over2 += 1;
      if (near !== undefined && !near(i % width, Math.floor(i / width))) offEdge += 1;
    }
  }
  return { max, over2, total, offEdge };
}

/** Whether the centre of a device pixel is within 2 device pixels of a tile edge of `level` or an edge of the picture. */
function nearEdge(layer: TileLayer, level: number, affine: Affine): (x: number, y: number) => boolean {
  const [a, b, c, d, e, f] = affine;
  const det = a * d - b * c;
  const lv = layer.levels[level] as TileLayer["levels"][number];
  const m = layer.matrix;
  // device pixel -> space -> pixel of level 0 -> pixel of the level
  const inv = (x: number, y: number): [number, number] => {
    const sx = (d * (x - e) - c * (y - f)) / det;
    const sy = (-b * (x - e) + a * (y - f)) / det;
    const md = m[0] * m[3] - m[1] * m[2];
    const u = (m[3] * (sx - m[4]) - m[2] * (sy - m[5])) / md;
    const v = (-m[1] * (sx - m[4]) + m[0] * (sy - m[5])) / md;
    return [(u * lv.width) / layer.width, (v * lv.height) / layer.height];
  };
  // device pixels for one pixel of the level, the larger way
  const stretch = Math.max(Math.hypot(a * m[0] + c * m[1], b * m[0] + d * m[1]), Math.hypot(a * m[2] + c * m[3], b * m[2] + d * m[3])) * (layer.width / lv.width);
  const reach = 2 / stretch;
  const edge = (p: number, size: number, tile: number): boolean => {
    const r = p % tile;
    return Math.min(r, tile - r) <= reach || Math.abs(p - size) <= reach;
  };
  return (x, y) => {
    const [px, py] = inv(x + 0.5, y + 0.5);
    return edge(px, lv.width, lv.tileW) || edge(py, lv.height, lv.tileH) || px <= reach || py <= reach;
  };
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

function channelsOf(layer: TileLayer, patch: (ch: TileChannel) => Partial<TileChannel>): TileChannel[] {
  return layer.channels.map((ch) => ({ ...ch, ...patch(ch) }));
}

describe("tile drawing (WebGL2)", () => {
  // the four-channel fixture over panels of 256 x 192: DPR 1 and 2, 1:1 and 2:1, no rotation and 30 degrees, no shear and shear
  const SHEAR: Affine = [1, 0.2, 0.15, 1, 12, 7];
  for (const dpr of [1, 2]) {
    for (const scale of [1, 2]) {
      for (const rotation of [0, 30]) {
        for (const shear of [false, true]) {
          const exact = rotation === 0 && !shear;
          maybe(`composes four u16 channels: DPR ${dpr}, scale ${scale}:1, rotation ${rotation}${shear ? ", shear" : ""}`, async () => {
            const c: Case = { source: { fixture: "u16x4" }, dpr, scale, center: [500.13, 330.29], rotation, ...(shear ? { layer: { matrix: SHEAR } } : {}) };
            const p = plan(c);
            const got = await draw(p.input, p.keys);
            const want = p.reference(p.layer);
            const diff = compare(got.pixels, want, nearEdge(p.layer, p.shown.level, panelFromSpace(p.camera, p.bounds, p.panel, dpr)), p.panel.width * dpr);
            if (exact) expect(diff.max).toBeLessThanOrEqual(1);
            // channel 2 is a checkerboard: where a texel edge falls within rounding of a pixel centre the two pictures differ
            // by a whole step, which is why the share allowed is not 0
            else expect(diff.over2 / diff.total).toBeLessThanOrEqual(0.005);
            // the picture really was drawn, from tiles: not an empty comparison
            expect(got.tilesDrawn).toBeGreaterThanOrEqual(4);
            expect(got.pixels.filter((_, i) => i % 4 === 3 && got.pixels[i] === 255).length).toBeGreaterThan(p.panel.width * p.panel.height * dpr * dpr * 0.2);
          });
        }
      }
    }
  }

  for (const dpr of [1, 2]) {
    maybe(`puts the differences of a rotated, sheared view at tile edges and the picture's edge only (DPR ${dpr}, no checkerboard channel)`, async () => {
      const base = sourceOf({ fixture: "u16x4" }).layer;
      const c: Case = { source: { fixture: "u16x4" }, dpr, scale: 2, center: [500.13, 330.29], rotation: 30, layer: { matrix: [1, 0.2, 0.15, 1, 12, 7], channels: base.channels.map((ch, i) => (i === 2 ? { ...ch, visible: false } : ch)) } };
      const p = plan(c);
      const got = await draw(p.input, p.keys);
      const diff = compare(got.pixels, p.reference(p.layer), nearEdge(p.layer, p.shown.level, panelFromSpace(p.camera, p.bounds, p.panel, dpr)), p.panel.width * dpr);
      expect(diff.over2 / diff.total).toBeLessThanOrEqual(0.005);
      expect(diff.offEdge).toBe(0);
    });
  }

  maybe("draws the finer levels the view picks: scale 0.5:1 (level 1), 0.25:1 (level 2) and the whole picture (level 1)", async () => {
    const out: Array<{ level: number; max: number; share: number }> = [];
    for (const [scale, center] of [[0.5, [300.13, 200.29]], [0.25, [300.13, 200.29]], [0.384, [300, 200]]] as const) {
      const p = plan({ source: { fixture: "u16x4" }, scale, center: [...center] });
      const got = await draw(p.input, p.keys);
      const diff = compare(got.pixels, p.reference(p.layer));
      out.push({ level: p.shown.level, max: diff.max, share: diff.over2 / diff.total });
    }
    expect(out.map((o) => o.level)).toEqual([1, 2, 1]);
    // the first two are whole-pixel steps over the levels; the third is not (the checkerboard channel shows rounding)
    expect(out[0]?.max).toBeLessThanOrEqual(1);
    expect(out[1]?.max).toBeLessThanOrEqual(1);
    expect(out[2]?.share).toBeLessThanOrEqual(0.005);
  });

  // one channel of each sample type, a window that cuts the ramp short at both ends
  const TYPES: Array<{ dtype: TileDtype; lo: number; hi: number; min: number; max: number }> = [
    { dtype: "u8", lo: 0, hi: 255, min: 20, max: 230 },
    { dtype: "i8", lo: -128, hi: 127, min: -100, max: 100 },
    { dtype: "u16", lo: 0, hi: 65535, min: 5000, max: 60000 },
    { dtype: "i16", lo: -32768, hi: 32767, min: -20000, max: 25000 },
    { dtype: "u32", lo: 0, hi: 4000000000, min: 300000000, max: 3500000000 },
    { dtype: "i32", lo: -2000000000, hi: 2000000000, min: -1500000000, max: 1500000000 },
    { dtype: "f32", lo: -3, hi: 5, min: -2, max: 4 },
  ];
  for (const t of TYPES) {
    maybe(`draws ${t.dtype} samples through the window: black below it, full colour above it`, async () => {
      const ramp: Ramp = { dtype: t.dtype, width: 128, height: 64, lo: t.lo, hi: t.hi };
      const base = sourceOf({ ramp }).layer;
      const layer = { channels: channelsOf(base, () => ({ min: t.min, max: t.max, color: "#ffcc33" })) };
      const p = plan({ source: { ramp }, layer, panel: { width: 128, height: 64 }, scale: 1, center: [64, 32], bounds: [[0, 128], [0, 64]] });
      const got = await draw(p.input, p.keys);
      expect(compare(got.pixels, p.reference(p.layer)).max).toBeLessThanOrEqual(1);
      const px = (x: number): number[] => got.pixels.slice((32 * 128 + x) * 4, (32 * 128 + x) * 4 + 4);
      expect(px(0)).toEqual([0, 0, 0, 255]);
      expect(px(127)).toEqual([255, 204, 51, 255]);
      const mid = px(64);
      expect(mid[0]).toBeGreaterThan(60);
      expect(mid[0]).toBeLessThan(200);
    });
  }

  maybe("draws every one of the nine colour scales at all 256 levels", async () => {
    const worst: Record<string, number> = {};
    const ramp: Ramp = { dtype: "u8", width: 256, height: 8, lo: 0, hi: 255 };
    for (const name of COLORMAP_NAMES) {
      const base = sourceOf({ ramp }).layer;
      const layer = { channels: channelsOf(base, () => ({ min: 0, max: 255, colormap: name })) };
      const p = plan({ source: { ramp }, layer, panel: { width: 256, height: 8 }, scale: 1, center: [128, 4], bounds: [[0, 256], [0, 8]] });
      const got = await draw(p.input, p.keys, name);
      worst[name] = compare(got.pixels, p.reference(p.layer)).max;
      if (name === "greys") {
        expect(got.pixels.slice(0, 4)).toEqual([0, 0, 0, 255]);
        expect(got.pixels.slice(255 * 4, 255 * 4 + 4)).toEqual([255, 255, 255, 255]);
      }
      if (name === "viridis") expect(got.pixels.slice(0, 4)).toEqual([68, 1, 84, 255]);
    }
    expect(Object.keys(worst).length).toBe(9);
    for (const [name, max] of Object.entries(worst)) expect(max, name).toBeLessThanOrEqual(1);
  });

  maybe("changing visible, color, min, max or colormap draws one frame and uploads no tile", async () => {
    const c: Case = { source: { fixture: "u16x4" }, scale: 1, center: [500.13, 330.29] };
    const p = plan(c);
    const base = p.layer.channels;
    const edits: Array<[string, TileChannel[]]> = [
      ["visible", base.map((ch, i) => (i === 1 ? { ...ch, visible: false } : ch))],
      ["color", base.map((ch, i) => (i === 0 ? { ...ch, color: "#ff8000" } : ch))],
      ["min", base.map((ch, i) => (i === 2 ? { ...ch, min: 20000 } : ch))],
      ["max", base.map((ch, i) => (i === 3 ? { ...ch, max: 30000 } : ch))],
      ["colormap", base.map((ch, i) => (i === 0 ? { ...ch, colormap: "magma" as const } : ch))],
    ];
    const steps = await page().evaluate(
      ({ input, keys, edits }) => {
        L.openScene("edits", { ...input, puts: keys.map((key) => ({ key })) });
        const first = L.drawScene("edits");
        const out = [{ what: "first", ...first }];
        for (const [what, channels] of edits) out.push({ what, ...L.drawScene("edits", { layer: { channels } }) });
        return out;
      },
      { input: p.input, keys: p.keys, edits },
    );
    expect(steps.length).toBe(6);
    const uploads = steps[0]?.tileUploads as number;
    expect(uploads).toBe(p.keys.length);
    for (let i = 1; i < steps.length; i++) {
      const step = steps[i] as SceneResult & { what: string };
      expect(step.tileUploads, step.what).toBe(uploads);
      expect(step.flushed, step.what).toBe(1);
      expect(step.frames, step.what).toBe(1);
      const want = p.reference({ ...p.layer, channels: edits[i - 1]?.[1] as TileChannel[] });
      expect(compare(step.pixels, want).max, step.what).toBeLessThanOrEqual(1);
    }
  });

  maybe("shows the coarsest level where a finer tile has not arrived, and nothing where the file has no tile", async () => {
    const c: Case = { source: { fixture: "u16x4" }, scale: 1, center: [256, 200.29] };
    const p = plan(c);
    const fine = p.keys.filter((k) => k.level === 0);
    const coarse = p.keys.filter((k) => k.level !== 0);
    expect(fine.length).toBeGreaterThanOrEqual(8);
    expect(coarse.length).toBeGreaterThan(0);
    // every fine tile of channels 0 and 2 is missing, and of channel 1 the file says it has none
    const lookup = (k: TileKey): "put" | "absent" | "missing" => (k.level === 0 && (k.channel === 0 || k.channel === 2) ? "missing" : k.level === 0 && k.channel === 1 ? "absent" : "put");
    const puts = p.keys.filter((k) => lookup(k) !== "missing").map((key) => ({ key, absent: lookup(key) === "absent" }));
    const got = await page().evaluate(
      ({ input, puts }) => {
        L.openScene("holes", { ...input, puts });
        return L.drawScene("holes");
      },
      { input: p.input, puts },
    );
    const want = p.reference(p.layer, lookup);
    expect(compare(got.pixels, want).max).toBeLessThanOrEqual(1);
    // the reference differs from the all-tiles picture, so the comparison says something
    expect(compare(p.reference(p.layer), want).over2).toBeGreaterThan(1000);
  });

  maybe("draws a picture with opacity below 1 over a background, and with a background at full opacity", async () => {
    const results: Array<{ what: string; max: number }> = [];
    for (const [what, opacity, background] of [["half over blue", 0.5, "#336699ff"], ["opaque over blue", 1, "#336699ff"], ["half over nothing", 0.5, undefined]] as const) {
      const c: Case = { source: { fixture: "u16x4" }, scale: 1, center: [500.13, 330.29], layer: { opacity }, ...(background === undefined ? {} : { background }) };
      const p = plan(c);
      const got = await draw(p.input, p.keys);
      results.push({ what, max: compare(got.pixels, p.reference(p.layer)).max });
    }
    for (const r of results) expect(r.max, r.what).toBeLessThanOrEqual(2);
  });

  maybe("does not draw the pad of an edge tile, and draws a strip level", async () => {
    const edge = plan({ source: { fixture: "u16x4" }, scale: 2, center: [580, 380] });
    const gotEdge = await draw(edge.input, edge.keys);
    // the picture ends at x = 600, y = 400: past it the pixels are empty, not the pad value
    const [px, py] = (() => {
      const m = panelFromSpace(edge.camera, edge.bounds, edge.panel, 1);
      return [Math.round(m[0] * 610 + m[4]), Math.round(m[3] * 410 + m[5])];
    })();
    expect(px).toBeLessThan(edge.panel.width);
    expect(py).toBeLessThan(edge.panel.height);
    expect(gotEdge.pixels.slice((py * edge.panel.width + px) * 4, (py * edge.panel.width + px) * 4 + 4)).toEqual([0, 0, 0, 0]);
    expect(compare(gotEdge.pixels, edge.reference(edge.layer)).max).toBeLessThanOrEqual(1);
    // a level kept as strips is one tile wide, its last virtual tile has fewer rows
    const strips = plan({ source: { fixture: "strips" }, scale: 1, center: [100, 35], panel: { width: 200, height: 70 }, bounds: [[0, 200], [0, 70]] });
    const gotStrips = await draw(strips.input, strips.keys, "strips");
    expect(compare(gotStrips.pixels, strips.reference(strips.layer)).max).toBeLessThanOrEqual(1);
  });

  maybe("draws the same pictures again after tiles are taken out to stay in the budget and put back", async () => {
    const one = (layer: TileLayer): TileLayer => ({ ...layer, channels: [layer.channels[0] as TileChannel] });
    const fx = sourceOf({ fixture: "u16x4" });
    const layer1 = one(fx.layer);
    const A: Case = { source: { fixture: "u16x4" }, layer: { channels: layer1.channels }, scale: 1, center: [256, 256] };
    const B: Case = { ...A, center: [512, 330] };
    const pa = plan(A);
    const pb = plan(B);
    // 4 fine tiles of 256 x 256 u16 and 2 coarse ones are a view; the budget holds eight fine tiles: view A and the two
    // new tiles of view B fit, and two more (level 1) tiles do not, so what neither view draws has to go
    const budget = 8 * 256 * 256 * 2;
    const run = await page().evaluate(
      ({ input, aKeys, bKeys, bCamera, extra, budget }) => {
        const name = "evict";
        L.openScene(name, { ...input, options: { tileBudgetBytes: budget }, puts: aKeys.map((key) => ({ key })) });
        const r = L.sceneRenderer(name);
        const a1 = L.drawScene(name);
        const bNew = bKeys.filter((k) => !L.heldTiles(name, [k])[0]);
        L.putScene(name, bNew.map((key) => ({ key })));
        const b = L.drawScene(name, { camera: bCamera });
        // one more tile: what no panel draws is taken out, oldest first
        L.putScene(name, extra.map((key) => ({ key })));
        const afterB = { ...r.tileStats(), held: L.heldTiles(name, aKeys) };
        const a2 = L.drawScene(name, { camera: input.camera });
        const heldA2 = L.heldTiles(name, aKeys);
        L.putScene(name, aKeys.filter((_, i) => !heldA2[i]).map((key) => ({ key })));
        const a3 = L.drawScene(name);
        return { a1, b, afterB, a2, heldA2, a3, final: r.tileStats() };
      },
      { input: pa.input, aKeys: pa.keys, bKeys: pb.keys, bCamera: pb.camera, extra: [{ level: 1, x: 0, y: 0, z: 0, t: 0, channel: 0 }, { level: 1, x: 1, y: 0, z: 0, t: 0, channel: 0 }] as TileKey[], budget },
    );
    expect(run.afterB.bytes).toBeLessThanOrEqual(budget);
    expect(run.afterB.evictions).toBeGreaterThanOrEqual(1);
    // what view B shows is still there; of what only view A showed, the one used longest ago is gone
    const aOnly = pa.keys.filter((k) => !pb.keys.some((q) => q.level === k.level && q.x === k.x && q.y === k.y && q.channel === k.channel));
    expect(aOnly.length).toBeGreaterThan(0);
    expect(run.afterB.held[pa.keys.indexOf(aOnly[0] as TileKey)]).toBe(false);
    for (const k of pb.keys) {
      const i = pa.keys.findIndex((q) => q.level === k.level && q.x === k.x && q.y === k.y && q.channel === k.channel);
      if (i >= 0) expect(run.afterB.held[i], `${k.level}/${k.x}/${k.y}`).toBe(true);
    }
    // first view A, view B, view A with tiles missing (the coarse level shows through), view A with them put back
    expect(compare(run.a1.pixels, pa.reference(pa.layer)).max).toBeLessThanOrEqual(1);
    expect(compare(run.b.pixels, pb.reference(pb.layer)).max).toBeLessThanOrEqual(1);
    const heldNow = (k: TileKey): boolean => run.heldA2[pa.keys.findIndex((q) => q.level === k.level && q.x === k.x && q.y === k.y && q.channel === k.channel)] === true;
    expect(run.heldA2.some((h) => !h)).toBe(true);
    expect(compare(run.a2.pixels, pa.reference(pa.layer, (k) => (heldNow(k) ? "put" : "missing"))).max).toBeLessThanOrEqual(1);
    expect(compare(run.a3.pixels, pa.reference(pa.layer)).max).toBeLessThanOrEqual(1);
  });

  maybe("refuses a view that needs more than 256 tiles at the coarsest level, with a RenderError", async () => {
    const message = await page().evaluate(() => {
      L.openScene("many", {
        source: { fixture: "u16x4" },
        layer: { levels: [{ width: 600, height: 400, tileW: 4, tileH: 4 }] },
        panel: { width: 256, height: 192 },
        dpr: 1,
        camera: { kind: "2d", cx: 300, cy: 200, zoom: 2.6, rotation_degrees: 0, flip_x: false, flip_y: false },
        bounds: [[0, 600], [0, 400]],
      });
      try {
        L.drawScene("many");
        return "no error";
      } catch (e) {
        return `${(e as Error).name}: ${(e as Error).message}`;
      }
    });
    expect(message).toMatch(/^RenderError: tile layer "u16x4": more than 256 tiles/);
  });

  maybe("records the CPU time of a flush of four channels and about thirty tiles each", async () => {
    const ramp: Ramp = { dtype: "u16", width: 2048, height: 1024, lo: 0, hi: 60000, tileH: 64, channels: 4 };
    const base = sourceOf({ ramp }).layer;
    const layer = { channels: channelsOf(base, (ch) => ({ color: ["#ff0000", "#00ff00", "#0000ff", "#ffffff"][ch.index] as string, min: 0, max: 60000 })) };
    const p = plan({ source: { ramp }, layer, panel: { width: 320, height: 224 }, scale: 1, center: [1000.3, 500.2], bounds: [[0, 2048], [0, 1024]] });
    const times = await page().evaluate(
      ({ input, keys }) => {
        L.openScene("perf", { ...input, puts: keys.map((key) => ({ key })) });
        L.drawScene("perf");
        const out: number[] = [];
        for (let i = 0; i < 21; i++) out.push(L.drawScene("perf").flushMs);
        return out;
      },
      { input: p.input, keys: p.keys },
    );
    const sorted = [...times].sort((a, b) => a - b);
    const median = sorted[10] as number;
    const perChannel = p.shown.tiles.length;
    console.log(`flush of 4 channels x ${perChannel} tiles (${perChannel * 4} tile draws), CPU time, software WebGL2 under load: median ${median.toFixed(2)} ms, min ${sorted[0]?.toFixed(2)}, max ${sorted[20]?.toFixed(2)}`);
    expect(perChannel).toBeGreaterThanOrEqual(20);
    expect(perChannel).toBeLessThanOrEqual(40);
    expect(Number.isFinite(median)).toBe(true);
  });
});
