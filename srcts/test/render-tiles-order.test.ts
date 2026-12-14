// VIV-13i: the order of the layers of a panel, the opacity of `image` and of the tiled picture, panels next to each
// other, and what is saved as a PNG, in a real Chrome (software WebGL2 for the WebGL2 renderer, the same page's 2D
// canvas for the Canvas 2D one); skipped when this machine has no Chrome. The order is background, `image`, `tiles`, the
// overlay under the points, the points, the overlay over them (spec 8.4, contracts "Tile layer"). The numbers a pixel
// must have are worked out here from the layers (the tiles' own pixel from `renderReference`, which shares no code with
// the renderers), not read from either renderer.
import { afterAll, describe, expect, it } from "vitest";
import type { Page } from "playwright-core";
import { visibleTiles } from "@cnx/derive";
import type { TileKey, TileLayer } from "@cnx/render";
import { dataToPanel, fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { bundlePage, openSession } from "./browser/harness";
import type * as Lib from "./browser/page-lib";
import type { OrderInput, OrderPanel, ProbeAt } from "./browser/tile-order";
import { fourChannelU16 } from "./helpers/tile-fixture";
import { renderReference } from "./helpers/tile-reference";
import type { Affine } from "./helpers/tile-reference";

declare const L: typeof Lib;

const script = await bundlePage();
const session = await openSession(script);
afterAll(async () => {
  await session?.browser.close();
}, 120_000);
const page = (): Page => (session as NonNullable<typeof session>).page;
const maybe = session === null ? it.skip : it;

type Px = [number, number, number, number];
const BOUNDS = [[0, 600], [0, 400]] as const;
const SIZE = { width: 256, height: 192 };
/** 0.25 CSS pixels for a pixel of the picture: it shows as 150 x 100 CSS pixels, so a panel has room for things beside it. */
const camera: Camera2D = { kind: "2d", cx: 300, cy: 200, zoom: 0.25 / fitScale(BOUNDS, SIZE), rotation_degrees: 0, flip_x: false, flip_y: false };
/** The panel's own pixel of a place in the space. */
const panelOf = (x: number, y: number): [number, number] => dataToPanel(camera, BOUNDS, SIZE, true, x, y);
/** The place in the space of a pixel of the panel (a scale of 0.25, no turning). */
const spaceOf = (px: number, py: number): [number, number] => [300 + (px - 128) * 4, 200 + (py - 96) * 4];

const hex = (c: string): [number, number, number, number] => {
  const n = (i: number): number => (c.length > i + 1 ? parseInt(c.slice(i, i + 2), 16) : 255);
  return [n(1), n(3), n(5), n(7)];
};
const solid = (c: string | [number, number, number], opacity = 1): Px => {
  const [r, g, b, a] = typeof c === "string" ? hex(c) : [...c, 255];
  const k = (a / 255) * opacity;
  return [r * k, g * k, b * k, 255 * k];
};
/** `top` over `bottom`, both premultiplied bytes. */
const over = (top: Px, bottom: Px): Px => [0, 1, 2, 3].map((k) => (top[k] as number) + (bottom[k] as number) * (1 - top[3] / 255)) as Px;

const POINT = "#00a0ff";
const LINE = "#22cc22";
const FILL = "#ffee00";
const TOP = "#ff00ff";
const IMAGE: [number, number, number] = [200, 40, 160];
const BACKGROUND = "#304050";
/** The picture's pixels in the panel, at DPR `dpr`, premultiplied, by `renderReference`, for the layer with this opacity. */
function tileReference(opacity: number, dpr: number): { pixel: (x: number, y: number) => Px } {
  const fx = fourChannelU16();
  const layer: TileLayer = { ...fx.layer, opacity };
  const shown = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera, bounds: BOUNDS as never, rect: SIZE, yDown: true, dpr, maxTiles: 256 });
  const at = (x: number, y: number): [number, number] => panelOf(x, y);
  const [x0, y0] = at(0, 0);
  const [x1, y1] = at(1, 0);
  const [x2, y2] = at(0, 1);
  const from: Affine = [(x1 - x0) * dpr, (y1 - y0) * dpr, (x2 - x0) * dpr, (y2 - y0) * dpr, x0 * dpr, y0 * dpr];
  const made = new Map<string, ReturnType<typeof fx.tile>>();
  const last = layer.levels.length - 1;
  const w = SIZE.width * dpr;
  const rgba = renderReference(
    layer,
    (key: TileKey) => {
      const name = `${key.level}/${key.x}/${key.y}/${key.channel}`;
      let t = made.get(name);
      if (t === undefined) {
        t = fx.tile(key);
        made.set(name, t);
      }
      return t;
    },
    { width: w, height: SIZE.height * dpr, panelFromSpace: from, levels: shown.level === last ? [shown.level] : [shown.level, last] },
  );
  return {
    pixel(x, y) {
      const at = (Math.floor(y * dpr + dpr / 2) * w + Math.floor(x * dpr + dpr / 2)) * 4;
      return [rgba[at] as number, rgba[at + 1] as number, rgba[at + 2] as number, rgba[at + 3] as number];
    },
  };
}

const RECT = { x: 8, y: 6, ...SIZE };
const CANVAS = { width: 272, height: 204 };
// the points of the panel (its pixel), and where each layer is
const P = [170, 70] as const;
const [PX, PY] = spaceOf(P[0], P[1]);
const line = (below: boolean): NonNullable<OrderPanel["overlay"]>["lines"] => ({
  below,
  xy: [...spaceOf(140, 70), ...spaceOf(200, 70)],
  segments: [0, 1],
  color: LINE,
  opacity: 1,
  width: 6,
});
const polygon = (): NonNullable<NonNullable<OrderPanel["overlay"]>["polygons"]>[number] => ({
  xy: [...spaceOf(60, 52), ...spaceOf(110, 52), ...spaceOf(85, 88)],
  ring: [0, 1, 1, 2, 2, 0],
  fill: FILL,
  fillOpacity: 0.5,
  line: "#000000",
  lineOpacity: 0.8,
  lineWidth: 1,
});

interface Layers {
  background?: string;
  imageOpacity?: number;
  tileOpacity?: number;
  /** Where the line goes: under the points or over them. */
  lineBelow?: boolean;
  /** Everything (outline, points, overlay points) or only the two pictures. */
  full?: boolean;
}

function panel(l: Layers, id = "a", rect = RECT): OrderPanel {
  const full = l.full !== false;
  return {
    id,
    rect,
    camera,
    ...(l.background === undefined ? {} : { background: l.background }),
    ...(l.imageOpacity === undefined ? {} : { image: { color: IMAGE, opacity: l.imageOpacity, matrix: [250, 0, 0, 200, -200, 200] as [number, number, number, number, number, number] } }),
    ...(l.tileOpacity === undefined ? {} : { tiles: { opacity: l.tileOpacity } }),
    ...(full
      ? {
          points: { color: POINT, size: 24 },
          overlay: {
            polygons: [polygon()],
            lines: line(l.lineBelow !== false) as NonNullable<NonNullable<OrderPanel["overlay"]>["lines"]>,
            ...(l.lineBelow === false ? { points: { xy: [PX, PY], color: TOP, size: 8, opacity: 1 } } : {}),
          },
        }
      : {}),
  };
}

const input = (panels: OrderPanel[], dpr: number, canvas = CANVAS): Omit<OrderInput, "backend"> => ({ dpr, canvas, space: [PX, PY], panels });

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
