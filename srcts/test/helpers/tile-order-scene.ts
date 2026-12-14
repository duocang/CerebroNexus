// The scene of the VIV-13i pixel tests: a camera that shows the fixture's picture at a quarter of a CSS pixel for one of
// its pixels, so that the panel has room beside it for an `image`, an outline, points and a line, and what a pixel of
// each layer must be (the tiles' own pixel by `renderReference`, which shares no code with the renderers).
import { visibleTiles } from "@cnx/derive";
import type { TileKey, TileLayer } from "@cnx/render";
import { dataToPanel, fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import type { OrderInput, OrderPanel } from "../browser/tile-order";
import { fourChannelU16 } from "./tile-fixture";
import { renderReference } from "./tile-reference";
import type { Affine } from "./tile-reference";

export type Px = [number, number, number, number];
export const BOUNDS = [[0, 600], [0, 400]] as const;
export const SIZE = { width: 256, height: 192 };
/** 0.25 CSS pixels for a pixel of the picture: it shows as 150 x 100 CSS pixels, so a panel has room for things beside it. */
export const camera: Camera2D = { kind: "2d", cx: 300, cy: 200, zoom: 0.25 / fitScale(BOUNDS, SIZE), rotation_degrees: 0, flip_x: false, flip_y: false };
/** The panel's own pixel of a place in the space. */
export const panelOf = (x: number, y: number): [number, number] => dataToPanel(camera, BOUNDS, SIZE, true, x, y);
/** The place in the space of a pixel of the panel (a scale of 0.25, no turning). */
export const spaceOf = (px: number, py: number): [number, number] => [300 + (px - 128) * 4, 200 + (py - 96) * 4];

export const hex = (c: string): [number, number, number, number] => {
  const n = (i: number): number => (c.length > i + 1 ? parseInt(c.slice(i, i + 2), 16) : 255);
  return [n(1), n(3), n(5), n(7)];
};
export const solid = (c: string | [number, number, number], opacity = 1): Px => {
  const [r, g, b, a] = typeof c === "string" ? hex(c) : [...c, 255];
  const k = (a / 255) * opacity;
  return [r * k, g * k, b * k, 255 * k];
};
/** `top` over `bottom`, both premultiplied bytes. */
export const over = (top: Px, bottom: Px): Px => [0, 1, 2, 3].map((k) => (top[k] as number) + (bottom[k] as number) * (1 - top[3] / 255)) as Px;

export const POINT = "#00a0ff";
export const LINE = "#22cc22";
export const FILL = "#ffee00";
export const TOP = "#ff00ff";
export const IMAGE: [number, number, number] = [200, 40, 160];
export const BACKGROUND = "#304050";
/** The picture's pixels in the panel, at DPR `dpr`, premultiplied, by `renderReference`, for the layer with this opacity. */
export function tileReference(opacity: number, dpr: number): { pixel: (x: number, y: number) => Px } {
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

export const RECT = { x: 8, y: 6, ...SIZE };
export const CANVAS = { width: 272, height: 204 };
// the points of the panel (its pixel), and where each layer is
export const P = [170, 70] as const;
export const [PX, PY] = spaceOf(P[0], P[1]);
export const line = (below: boolean): NonNullable<OrderPanel["overlay"]>["lines"] => ({
  below,
  xy: [...spaceOf(140, 70), ...spaceOf(200, 70)],
  segments: [0, 1],
  color: LINE,
  opacity: 1,
  width: 6,
});
export const polygon = (): NonNullable<NonNullable<OrderPanel["overlay"]>["polygons"]>[number] => ({
  xy: [...spaceOf(60, 52), ...spaceOf(110, 52), ...spaceOf(85, 88)],
  ring: [0, 1, 1, 2, 2, 0],
  fill: FILL,
  fillOpacity: 0.5,
  line: "#000000",
  lineOpacity: 0.8,
  lineWidth: 1,
});

export interface Layers {
  /** The panel's camera (default: `camera`). */
  camera?: Camera2D;
  background?: string;
  imageOpacity?: number;
  tileOpacity?: number;
  /** Where the line goes: under the points or over them. */
  lineBelow?: boolean;
  /** Everything (outline, points, overlay points) or only the two pictures. */
  full?: boolean;
}

export function panel(l: Layers, id = "a", rect = RECT): OrderPanel {
  const full = l.full !== false;
  return {
    id,
    rect,
    camera: l.camera ?? camera,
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

export const input = (panels: OrderPanel[], dpr: number, canvas = CANVAS, space: number[] = [PX, PY]): Omit<OrderInput, "backend"> => ({ dpr, canvas, space, panels });

