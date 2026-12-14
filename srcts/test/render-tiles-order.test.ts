// VIV-13i: the order of the layers of a panel and the opacity of `image` and of the tiled picture, in a real Chrome
// (software WebGL2 for the WebGL2 renderer, a 2D canvas for the Canvas 2D one); skipped when this machine has no Chrome.
// The order is background, `image`, `tiles`, the overlay under the points, the points, the overlay over them (spec 8.4,
// contracts "Tile layer"). The numbers a pixel must have are worked out from the layers (`helpers/tile-order-scene.ts`;
// the tiles' own pixel is `renderReference`'s, which shares no code with the renderers), not read from either renderer.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import type { ProbeAt } from "./browser/tile-order";
import { BACKGROUND, FILL, hex, IMAGE, input, LINE, over, P, panel, POINT, solid, tileReference, TOP } from "./helpers/tile-order-scene";
import type { Layers, Px } from "./helpers/tile-order-scene";

declare const L: typeof Lib;

const script = await bundlePage();
const session = await openSession(script);
const noted: string[] = [];
afterAll(async () => {
  await session?.browser.close();
  if (noted.length > 0) console.log(`Canvas 2D against WebGL2, whole panel, share of pixels more than 2 apart / largest byte difference:\n${noted.join("\n")}`);
}, 120_000);
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

interface Probe {
  name: string;
  at: [number, number];
  image?: boolean;
  poly?: boolean;
  line?: boolean;
  point?: boolean;
  top?: boolean;
}

const PROBES: Probe[] = [
  { name: "background only", at: [10, 10] },
  { name: "tile only (bright)", at: [195, 100] },
  { name: "image only", at: [30, 150], image: true },
  { name: "image and tile", at: [90, 120], image: true },
  { name: "polygon on tile", at: [85, 64], poly: true },
  { name: "line on tile", at: [150, 70], line: true },
  { name: "point on tile", at: [170, 60], point: true },
  { name: "point on the line", at: [162, 70], line: true, point: true },
  { name: "point centre", at: [170, 70], line: true, point: true, top: true },
];

/** What a pixel is, from the layers it is on (the order the contract gives) and the layer settings. */
function expected(p: Probe, l: Layers, tile: { pixel: (x: number, y: number) => Px } | null): Px {
  let px: Px = l.background === undefined ? [0, 0, 0, 0] : solid(l.background);
  if (p.image && l.imageOpacity !== undefined) px = over(solid(IMAGE, l.imageOpacity), px);
  if (tile !== null) px = over(tile.pixel(p.at[0], p.at[1]), px);
  if (l.full === false) return px;
  if (p.poly) px = over(solid(FILL, 0.5), px);
  if (p.line && l.lineBelow !== false) px = over(solid(LINE), px);
  if (p.point) px = over(solid(POINT), px);
  if (p.line && l.lineBelow === false) px = over(solid(LINE), px);
  if (p.top && l.lineBelow === false) px = over(solid(TOP), px);
  return px;
}

const probesOf = (list: Probe[], id = "a"): ProbeAt[] => list.map((p) => ({ panel: id, x: p.at[0], y: p.at[1] }));
const worst = (got: number[], want: Px): number => Math.max(...got.map((v, k) => Math.abs(v - (want[k] as number))));

async function both(layers: Layers, dpr: number, list: Probe[] = PROBES) {
  const panels = [panel(layers)];
  return page().evaluate(({ input, probes }) => L.drawBoth(input, probes), { input: input(panels, dpr), probes: probesOf(list) });
}

function check(got: Awaited<ReturnType<typeof both>>, layers: Layers, dpr: number, list: Probe[] = PROBES, panelShare = 0.01): void {
  const tile = layers.tileOpacity === undefined ? null : tileReference(layers.tileOpacity, dpr);
  for (const backend of ["webgl2", "canvas2d"] as const) {
    list.forEach((p, i) => {
      const want = expected(p, layers, tile);
      // a pixel that the topmost layer covers with all of its colour is that colour to a byte, the others add the rounding of a blend or two
      const opaque = p.top === true ? layers.lineBelow === false : p.point === true || (p.line === true && layers.lineBelow === false);
      const allowed = opaque && layers.full !== false ? 1 : 2;
      const have = (got[backend] as number[][])[i] as number[];
      expect(worst(have, want), `${backend}, dpr ${dpr}: ${p.name}: ${have.join(",")} should be ${want.map((v) => Math.round(v)).join(",")}`).toBeLessThanOrEqual(allowed);
    });
  }
  noted.push(`dpr ${dpr}, ${JSON.stringify(layers)}: ${((got.panels.a?.over2 ?? 1) * 100).toFixed(3)}% / ${got.panels.a?.max ?? 0}`);
  // the two renderers, whole panel: no more than a share of the pixels more than 2 apart (points and lines are anti-aliased differently)
  expect(got.panels.a?.over2 ?? 1, `dpr ${dpr}: Canvas 2D against WebGL2`).toBeLessThanOrEqual(panelShare);
}

describe("the order of the layers of a panel (WebGL2 and Canvas 2D)", { timeout: 180_000 }, () => {
  const bright = (dpr: number): void => {
    const tile = tileReference(1, dpr);
    const px = tile.pixel(P[0], P[1]);
    // the point lies on a bright part of the picture, and the point's colour is not the picture's there
    expect(px[0] + px[1] + px[2], "the picture under the point is bright").toBeGreaterThan(300);
    expect(Math.max(...[0, 1, 2].map((k) => Math.abs((px[k] as number) - (hex(POINT)[k] as number)))), "and not the point's colour").toBeGreaterThan(60);
  };

  for (const dpr of [1, 2]) {
    maybe(`draws background, image, tiles, outline under the points, points: opaque layers, DPR ${dpr}`, async () => {
      bright(dpr);
      const layers: Layers = { imageOpacity: 1, tileOpacity: 1 };
      check(await both(layers, dpr), layers, dpr);
    });

    maybe(`draws them with an opaque background and half-opaque pictures, DPR ${dpr}`, async () => {
      const layers: Layers = { background: BACKGROUND, imageOpacity: 0.5, tileOpacity: 0.5 };
      check(await both(layers, dpr), layers, dpr);
    });

    maybe(`draws the line over the points and the overlay's points last, DPR ${dpr}`, async () => {
      const layers: Layers = { imageOpacity: 1, tileOpacity: 1, lineBelow: false };
      check(await both(layers, dpr), layers, dpr);
    });

    maybe(`draws a tiled picture over the image only where the tiles are: the image shows round them, DPR ${dpr}`, async () => {
      // the tiles with no image (the order does not hide a layer that is not there)
      const layers: Layers = { tileOpacity: 1, full: false };
      check(await both(layers, dpr), layers, dpr, PROBES.filter((p) => !p.poly && !p.line && !p.point), 0.005);
    });
  }

  for (const background of [undefined, BACKGROUND]) {
    for (const tileOpacity of [0, 0.5, 1]) {
      for (const imageOpacity of [0, 0.5, 1]) {
        maybe(`reads the pixels a tile opacity of ${tileOpacity} and an image opacity of ${imageOpacity} give, over ${background === undefined ? "a transparent" : "an opaque"} background`, async () => {
          const layers: Layers = { ...(background === undefined ? {} : { background }), imageOpacity, tileOpacity, full: false };
          const list = PROBES.filter((p) => !p.poly && !p.line && !p.point);
          // a pixel the opacity makes empty is empty, whatever the picture
          check(await both(layers, 1, list), layers, 1, list, 0.005);
        });
      }
    }
  }
});
