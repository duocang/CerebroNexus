// VIV-15 with the real WebGL2 renderer (software WebGL2; skipped when this machine has no Chrome): the overview as the page
// builds it (`overviewOf`, `overviewLayer`) is drawn into a second panel with the main panel's textures and shows the whole
// picture turned as the main panel is; and the divider's line that `splitLine` gives the page for the white line over the
// panel is the line the channels are cut at, in views that are zoomed, turned and flipped, at device pixel ratio 1 and 2.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { overviewOf, splitLine, splitPixel, visibleTiles } from "@cnx/derive";
import type { PicturePlace } from "@cnx/derive";
import type { TileKey, TileLayer } from "@cnx/render";
import type { Camera2D } from "@cnx/state";
import { overviewLayer } from "../src/pages/spatial/pictureview";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import type { PanelsDraw } from "./browser/tile-panels";
import { BOUNDS, compare, FIXTURE, PANEL, panelFromSpace, px, sides, tileOnce } from "./helpers/tile-plan";
import { renderReference } from "./helpers/tile-reference";

type L = typeof Lib;
declare const L: L;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
});
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

const MAIN = { x: 8, y: 6, width: PANEL.width, height: PANEL.height };
const camera = (over: Partial<Camera2D> = {}): Camera2D => ({ kind: "2d", cx: 300, cy: 200, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false, ...over });
const placeOf = (cam: Camera2D): PicturePlace => ({ matrix: FIXTURE.layer.matrix, width: 600, height: 400, camera: cam, bounds: BOUNDS, rect: PANEL, yDown: true });

/** Every tile of every level of the channels given, in the plane given. */
const allKeys = (channels: readonly number[], plane = { z: 0, t: 0 }): TileKey[] => FIXTURE.layer.levels.flatMap((_, level) => FIXTURE.keys(level, channels, plane));

describe("the overview (WebGL2)", { timeout: 180_000 }, () => {
  const VIEWS: [string, Camera2D][] = [
    ["zoomed in on a corner", camera({ cx: 450, cy: 100, zoom: 4 })],
    ["turned 30 degrees", camera({ rotation_degrees: 30, zoom: 2.5 })],
    ["flipped in x", camera({ flip_x: true, cx: 380, zoom: 2 })],
    ["turned 200 degrees and flipped in y", camera({ flip_y: true, rotation_degrees: 200, zoom: 3 })],
  ];

  for (const [name, mainCamera] of VIEWS) {
    maybe(`draws the whole picture turned as the main panel is, from the main panel's textures: ${name}`, async () => {
      const ov = overviewOf(placeOf(mainCamera)) as NonNullable<ReturnType<typeof overviewOf>>;
      const rect = { x: MAIN.x + MAIN.width + 8, y: 6, width: ov.rect.width, height: ov.rect.height };
      const layer: TileLayer = { ...FIXTURE.layer, channels: sides("both", "both") };
      const ovLayer = overviewLayer(layer);
      const shown = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera: ov.camera, bounds: BOUNDS, rect: ov.rect, yDown: true, dpr: 1, maxTiles: 256 });
      const keys = allKeys([0, 1]);
      const run = (await page().evaluate(
        ({ keys, mainCamera, ovCamera, main, rect, canvas, ovLayer }) => {
          L.openPanels("overview", {
            source: { fixture: "u16x4" },
            canvas,
            dpr: 1,
            bounds: [[0, 600], [0, 400]],
            panels: [{ id: "main", rect: main, camera: mainCamera, layer: { channels: ovLayer.channels } }, { id: "ov", rect, camera: ovCamera, layer: { channels: ovLayer.channels } }],
          });
          L.putPanels("overview", keys);
          return L.drawPanels("overview");
        },
        { keys, mainCamera, ovCamera: ov.camera, main: MAIN, rect, canvas: { width: 440, height: 204 }, ovLayer },
      )) as PanelsDraw;
      // one set of textures for the two panels; the overview sent nothing of its own
      expect(run.images).toBe(1);
      expect(run.tileUploads).toBe(keys.length);
      const last = layer.levels.length - 1;
      const want = renderReference(ovLayer, tileOnce, { width: rect.width, height: rect.height, panelFromSpace: panelFromSpace(ov.camera, 1, BOUNDS, ov.rect), levels: shown.level === last ? [last] : [shown.level, last] });
      const diff = compare(run.pixels.ov as number[], want, rect.width);
      // turned and flipped pictures differ from the reference at their edges only
      expect(diff.over2 / diff.total, name).toBeLessThanOrEqual(0.005);
      // the picture is in the box, and the corners the box leaves are empty (a picture turned 30 degrees has them)
      let opaque = 0;
      for (let y = 0; y < rect.height; y++) for (let x = 0; x < rect.width; x++) if (px(run.pixels.ov as number[], rect.width, x, y)[3] === 255) opaque += 1;
      expect(opaque).toBeGreaterThan(rect.width * rect.height * 0.3);
    });
  }

  maybe("shows the left channels only, and no divider, for a divider that is up", async () => {
    const layer: TileLayer = { ...FIXTURE.layer, channels: sides("left", "right"), split: { x: splitPixel(0.5, 600) } };
    const ovLayer = overviewLayer(layer);
    const ov = overviewOf(placeOf(camera({ zoom: 3 }))) as NonNullable<ReturnType<typeof overviewOf>>;
    const rect = { x: MAIN.x + MAIN.width + 8, y: 6, width: ov.rect.width, height: ov.rect.height };
    const keys = allKeys([0, 1]);
    const run = (await page().evaluate(
      ({ keys, ovCamera, main, rect, ovLayer, mainLayer }) => {
        L.openPanels("overview-split", {
          source: { fixture: "u16x4" },
          canvas: { width: 440, height: 204 },
          dpr: 1,
          bounds: [[0, 600], [0, 400]],
          panels: [{ id: "main", rect: main, camera: ovCamera, layer: mainLayer }, { id: "ov", rect, camera: ovCamera, layer: { channels: ovLayer.channels } }],
        });
        L.putPanels("overview-split", keys);
        return L.drawPanels("overview-split");
      },
      { keys, ovCamera: ov.camera, main: MAIN, rect, ovLayer, mainLayer: { channels: layer.channels, split: { x: splitPixel(0.5, 600) } } },
    )) as PanelsDraw;
    const ovPixels = run.pixels.ov as number[];
    let red = 0;
    let green = 0;
    for (let i = 0; i < ovPixels.length; i += 4) {
      if ((ovPixels[i] as number) > 20) red += 1;
      if ((ovPixels[i + 1] as number) > 20) green += 1;
    }
    expect(red).toBeGreaterThan(500);
    expect(green).toBe(0);
  });
});

describe("the divider's line (WebGL2)", { timeout: 180_000 }, () => {
  const VIEWS: [string, Camera2D][] = [
    ["fitted", camera()],
    ["zoomed and panned", camera({ cx: 250, cy: 160, zoom: 2.4 })],
    ["turned 30 degrees", camera({ rotation_degrees: 30, zoom: 1.4 })],
    ["flipped in x", camera({ flip_x: true })],
  ];

  for (const [name, cam] of VIEWS) {
    for (const dpr of [1, 2]) {
      maybe(`cuts the channels where splitLine says: ${name}, device pixel ratio ${dpr}`, async () => {
        for (const share of [0.3, 0.62]) {
          const layer: TileLayer = { ...FIXTURE.layer, channels: sides("left", "right"), split: { x: splitPixel(share, 600) } };
          const line = splitLine(placeOf(cam), share);
          const keys = allKeys([0, 1]);
          const run = (await page().evaluate(
            ({ keys, cam, main, canvas, dpr, layer, share6 }) => {
              L.openPanels("divider", { source: { fixture: "u16x4" }, canvas, dpr, bounds: [[0, 600], [0, 400]], panels: [{ id: "main", rect: main, camera: cam, layer: { channels: layer.channels, split: { x: share6 } } }] });
              L.putPanels("divider", keys);
              const out = L.drawPanels("divider");
              L.closePanels("divider");
              return out;
            },
            { keys, cam, main: MAIN, canvas: { width: 280, height: 210 }, dpr, layer, share6: splitPixel(share, 600) },
          )) as PanelsDraw;
          const pixels = run.pixels.main as number[];
          const width = PANEL.width * dpr;
          const edge = line.x * dpr;
          // channel 0 is red and on the left, channel 1 is green and on the right: no green left of the line and no red right of it
          let greenLeft = 0;
          let redRight = 0;
          let redLeft = 0;
          let greenRight = 0;
          for (let y = 0; y < PANEL.height * dpr; y++) {
            for (let x = 0; x < width; x++) {
              const p = px(pixels, width, x, y);
              if (x + 0.5 < edge - 1.5) {
                if ((p[1] as number) > 0) greenLeft += 1;
                if ((p[0] as number) > 20) redLeft += 1;
              } else if (x + 0.5 > edge + 1.5) {
                if ((p[0] as number) > 0) redRight += 1;
                if ((p[1] as number) > 20) greenRight += 1;
              }
            }
          }
          expect(greenLeft, `${name} share ${share}: green left of the line`).toBe(0);
          expect(redRight, `${name} share ${share}: red right of the line`).toBe(0);
          // both sides do show their own channel (the picture is on both sides of the line in these views)
          expect(redLeft + greenRight, `${name} share ${share}`).toBeGreaterThan(200);
        }
      });
    }
  }
});
