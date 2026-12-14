// VIV-13g: Z and T planes and the whole-picture thumbnail, drawn by the real WebGL2 renderer (software WebGL2; skipped
// when this machine has no Chrome). The plane is in a tile's key, so changing it changes which tiles are drawn and
// nothing else: the tiles of the planes seen before stay on the device (until the budget takes the oldest out) and are
// drawn again without being sent. A second, small panel showing the whole picture uses the same textures.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { visibleTiles } from "@cnx/derive";
import type { TileKey, TileLayer } from "@cnx/render";
import { fitCamera, fitScale } from "@cnx/state";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import type { PanelsDraw } from "./browser/tile-panels";
import type { SceneResult } from "./browser/tile-scene";
import { BOUNDS, compare, FIXTURE, PANEL, plan, px, tileOnce } from "./helpers/tile-plan";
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

const VIEW = { dpr: 1, scale: 1, center: [330.3, 200.2] as [number, number] };
const inPlane = (keys: readonly TileKey[], z: number, t: number): TileKey[] => keys.map((k) => ({ ...k, z, t }));

describe("Z and T planes (WebGL2)", { timeout: 120_000 }, () => {
  maybe("draws the plane asked for from the tiles of that plane, and goes back to one seen before with no upload", async () => {
    const p = plan(VIEW, {});
    // z = 1 and 3 flip the checkerboard of channel 2, t moves the ramp of channel 3
    const planes: Array<[number, number]> = [[0, 0], [1, 0], [0, 1]];
    const keys = planes.flatMap(([z, t]) => inPlane(p.keys, z, t));
    const steps = await page().evaluate(
      ({ input, keys, planes }) => {
        L.openScene("planes", { ...input, puts: keys.map((key) => ({ key })) });
        const uploaded = L.sceneRenderer("planes").tileStats().uploads;
        const out: Array<SceneResult & { z: number; t: number }> = [];
        const order = [0, 1, 0, 2, 1, 2, 0];
        for (const i of order) {
          const [z, t] = planes[i] as [number, number];
          out.push({ ...L.drawScene("planes", { layer: { plane: { z, t } } }), z, t });
        }
        return { uploaded, out };
      },
      { input: p.input, keys, planes },
    );
    expect(steps.uploaded).toBe(keys.length);
    const seen = new Set<string>();
    // each plane's reference is made once; the pictures drawn on later visits are compared with the same one
    const wants = new Map<string, Uint8Array>(planes.map(([z, t]) => [`${z},${t}`, p.reference({ ...p.layer, plane: { z, t } })]));
    for (const s of steps.out) {
      expect(s.tileUploads, `plane ${s.z},${s.t}`).toBe(steps.uploaded);
      expect(s.flushed).toBe(1);
      expect(s.frames).toBe(1);
      expect(compare(s.pixels, wants.get(`${s.z},${s.t}`) as Uint8Array, PANEL.width).max, `plane ${s.z},${s.t}`).toBeLessThanOrEqual(1);
      seen.add(`${s.z},${s.t}`);
    }
    expect(seen.size).toBe(3);
    // the planes really differ: the reference of plane (1, 0) is not the reference of (0, 0)
    const origin = wants.get("0,0") as Uint8Array;
    expect(compare(wants.get("1,0") as Uint8Array, origin, PANEL.width).over2).toBeGreaterThan(500);
    expect(compare(wants.get("0,1") as Uint8Array, origin, PANEL.width).over2).toBeGreaterThan(500);
  });

  maybe("draws nothing for a plane none of whose tiles have arrived, not the tiles of another plane", async () => {
    const p = plan(VIEW, {});
    const got = await page().evaluate(
      ({ input, keys }) => {
        L.openScene("empty", { ...input, puts: keys.map((key) => ({ key })) });
        const first = L.drawScene("empty");
        const next = L.drawScene("empty", { layer: { plane: { z: 2, t: 0 } } });
        return { first: first.pixels, next: next.pixels, drawn: next.tilesDrawn };
      },
      { input: p.input, keys: p.keys },
    );
    expect(compare(got.first, p.reference(), PANEL.width).max).toBeLessThanOrEqual(1);
    expect(got.next.every((v) => v === 0)).toBe(true);
  });

  maybe("takes the planes out oldest first when they do not fit the budget, and the one drawn stays", async () => {
    const one = FIXTURE.layer.channels.map((c, i) => ({ ...c, visible: i === 0 }));
    const p = plan(VIEW, { channels: one });
    const bytes = (keys: readonly TileKey[]): number => keys.reduce((n, k) => n + FIXTURE.tile(k).data.byteLength, 0);
    const planeBytes = bytes(p.keys);
    // room for one plane and a bit more than half of another
    const budget = Math.round(planeBytes * 1.5);
    const run = await page().evaluate(
      ({ input, keys, budget }) => {
        L.openScene("budget", { ...input, options: { tileBudgetBytes: budget } });
        const planeOf = (z: number): TileKey[] => keys.map((k) => ({ ...k, z }));
        const r = L.sceneRenderer("budget");
        L.putScene("budget", planeOf(0).map((key) => ({ key })));
        L.drawScene("budget", { layer: { plane: { z: 0, t: 0 } } });
        // the page names the new plane first (a frame with nothing of it yet), then the tiles come in: the plane on show is named, the old one is not
        L.drawScene("budget", { layer: { plane: { z: 1, t: 0 } } });
        L.putScene("budget", planeOf(1).map((key) => ({ key })));
        const one = L.drawScene("budget");
        const heldOld = L.heldTiles("budget", planeOf(0));
        const heldNew = L.heldTiles("budget", planeOf(1));
        return { stats: r.tileStats(), pixels: one.pixels, heldOld, heldNew };
      },
      { input: p.input, keys: p.keys, budget },
    );
    expect(run.stats.bytes).toBeLessThanOrEqual(budget);
    expect(run.stats.evictions).toBeGreaterThan(0);
    // the plane on show is whole; of the one left, at least one tile has gone
    expect(run.heldNew.every((h) => h)).toBe(true);
    expect(run.heldOld.some((h) => !h)).toBe(true);
    expect(compare(run.pixels, p.reference({ ...p.layer, plane: { z: 1, t: 0 } }), PANEL.width).max).toBeLessThanOrEqual(1);
  });
});

describe("the whole picture in a small panel (WebGL2)", { timeout: 120_000 }, () => {
  const THUMB = { x: 8 + 256 + 8, y: 6, width: 160, height: 120 };
  const MAIN = { x: 8, y: 6, width: 256, height: 192 };

  maybe("draws the coarsest level only, sends no tile of its own and uses the main panel's textures", async () => {
    const mainPlan = plan({ dpr: 1, scale: 1, center: [300.3, 200.2] }, {});
    const thumbCamera = fitCamera(BOUNDS);
    const shown = visibleTiles({ matrix: FIXTURE.layer.matrix, levels: FIXTURE.layer.levels, camera: thumbCamera, bounds: BOUNDS, rect: THUMB, yDown: true, dpr: 1, maxTiles: 256 });
    const last = FIXTURE.layer.levels.length - 1;
    // the whole picture in 160 x 120 is shown at its smallest level, in as many tiles as that level has
    expect(shown.level).toBe(last);
    expect(shown.coarse).toEqual([]);
    const coarseKeys = mainPlan.keys.filter((k) => k.level === last);
    expect(shown.tiles.length * mainPlan.layer.channels.filter((c) => c.visible).length).toBe(coarseKeys.length);

    const channelsShown = mainPlan.layer.channels.filter((c) => c.visible).length;
    const cam = { ...thumbCamera, cx: thumbCamera.cx + 0.001 };
    const run = await page().evaluate(
      ({ keys, mainCamera, thumbCamera, cam, main, thumb }) => {
        L.openPanels("thumb", { source: { fixture: "u16x4" }, canvas: { width: 440, height: 204 }, dpr: 1, bounds: [[0, 600], [0, 400]], panels: [{ id: "main", rect: main, camera: mainCamera }, { id: "thumb", rect: thumb, camera: thumbCamera }] });
        L.putPanels("thumb", keys);
        const both = L.drawPanels("thumb");
        // only the small panel is drawn again (its camera moves a hair), and nothing is put
        const again = L.drawPanels("thumb", { thumb: { camera: cam } }, ["thumb"]);
        return { both, again };
      },
      { keys: mainPlan.keys, mainCamera: mainPlan.camera, thumbCamera, cam, main: MAIN, thumb: THUMB },
    );
    const both: PanelsDraw = run.both;
    // one set of textures for two panels: as many as the main panel put, one picture, nothing sent for the small panel
    expect(both.tiles).toBe(mainPlan.keys.length);
    expect(both.images).toBe(1);
    expect(both.tileUploads).toBe(mainPlan.keys.length);
    expect(run.again.tileUploads).toBe(mainPlan.keys.length);
    expect(run.again.tiles).toBe(mainPlan.keys.length);
    expect(run.again.flushed).toBe(1);
    // the small panel drew the tiles of its level and no other: that level's tiles times the channels
    expect(run.again.tilesDrawn).toBe(shown.tiles.length * channelsShown);

    // what it drew is the whole picture, from the coarsest level, as the reference has it
    const fit = fitScale(BOUNDS, THUMB);
    const ref = renderReference(mainPlan.layer as TileLayer, (key) => tileOnce(key), {
      width: THUMB.width,
      height: THUMB.height,
      panelFromSpace: thumbFromSpace(cam, fit),
      levels: [last],
    });
    const diff = compare(run.again.pixels.thumb as number[], ref, THUMB.width);
    expect(diff.over2 / diff.total).toBeLessThanOrEqual(0.005);
    // the picture really is in the panel
    let opaque = 0;
    for (let y = 0; y < THUMB.height; y++) for (let x = 0; x < THUMB.width; x++) if (px(run.again.pixels.thumb as number[], THUMB.width, x, y)[3] === 255) opaque += 1;
    expect(opaque).toBeGreaterThan(THUMB.width * THUMB.height * 0.7);
  });
});

/** The fitted camera of a panel of 160 x 120 (zoom 1: `fit` pixels per unit) as the map from the space to the panel's device pixels. */
function thumbFromSpace(camera: { cx: number; cy: number }, fit: number): Affine {
  return [fit, 0, 0, fit, 80 - fit * camera.cx, 60 - fit * camera.cy];
}
