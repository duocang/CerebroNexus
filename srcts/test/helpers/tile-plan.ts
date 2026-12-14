// What the VIV-13g pixel tests share: a view of the four-channel fixture in a 256 x 192 panel (a camera, the tiles it
// needs, the reference picture of it) and the comparison of a panel's pixels with the reference. Node side only.
import { visibleTiles } from "@cnx/derive";
import type { TileChannel, TileKey, TileLayer } from "@cnx/render";
import { dataToPanel, fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { sourceOf } from "../browser/tile-scene";
import type { SceneInput } from "../browser/tile-scene";
import { renderReference } from "./tile-reference";
import type { Affine } from "./tile-reference";

export type Bounds = [[number, number], [number, number]];
export const BOUNDS: Bounds = [[0, 600], [0, 400]];
export const PANEL = { width: 256, height: 192 };
export const FIXTURE = sourceOf({ fixture: "u16x4" });
export const SHEAR: Affine = [1, 0.2, 0.15, 1, 12, 7];

export interface View {
  dpr: number;
  /** Panel (CSS) pixels for one pixel of level 0. */
  scale: number;
  center: [number, number];
  rotation?: number;
  flipX?: boolean;
  matrix?: Affine;
}

export const cameraOf = (v: View, bounds: Bounds = BOUNDS, panel = PANEL): Camera2D => ({
  kind: "2d",
  cx: v.center[0],
  cy: v.center[1],
  zoom: v.scale / fitScale(bounds, panel),
  rotation_degrees: v.rotation ?? 0,
  flip_x: v.flipX ?? false,
  flip_y: false,
});

/** A point of the space to the device pixel of the panel it lands on (from the panel's top left), by the state module's camera functions. */
export function panelFromSpace(camera: Camera2D, dpr: number, bounds: Bounds = BOUNDS, panel = PANEL): Affine {
  const at = (x: number, y: number): [number, number] => dataToPanel(camera, bounds, panel, true, x, y);
  const [x0, y0] = at(0, 0);
  const [x1, y1] = at(1, 0);
  const [x2, y2] = at(0, 1);
  return [(x1 - x0) * dpr, (y1 - y0) * dpr, (x2 - x0) * dpr, (y2 - y0) * dpr, x0 * dpr, y0 * dpr];
}

/** Where a split line at `x` is, in device pixels from the panel's left edge: the point (x, height / 2) of level 0 through the matrix and the panel. */
export function lineAt(layer: TileLayer, camera: Camera2D, dpr: number, x: number): number {
  const m = layer.matrix;
  const py = layer.height / 2;
  const sx = m[0] * x + m[2] * py + m[4];
  const sy = m[1] * x + m[3] * py + m[5];
  const p = panelFromSpace(camera, dpr);
  return p[0] * sx + p[2] * sy + p[4];
}

/** The fixture's channels with the sides given to the first three; `visible` says which are shown. */
export const sides = (a: TileChannel["side"], b: TileChannel["side"], c: TileChannel["side"] = "both", visible: readonly boolean[] = [true, true, false, false]): TileChannel[] =>
  FIXTURE.layer.channels.map((ch, i) => ({ ...ch, side: i === 0 ? a : i === 1 ? b : i === 2 ? c : "both", visible: visible[i] ?? false }));

export interface Plan {
  layer: TileLayer;
  camera: Camera2D;
  input: SceneInput;
  /** The tiles of the view (the chosen level and the coarsest) of every shown channel, in the layer's plane. */
  keys: TileKey[];
  level: number;
  /** The reference picture of `of` (default: the layer), the levels as the view picks them, with an optional split line and a lookup of which tiles have arrived. */
  reference(of?: TileLayer, splitX?: number, held?: (key: TileKey) => boolean): Uint8Array;
}

/** `#rrggbbaa` as premultiplied bytes. */
export function hexRgba(color: string): [number, number, number, number] {
  const n = (i: number): number => parseInt(color.slice(i, i + 2), 16);
  const a = n(7) / 255;
  return [Math.round(n(1) * a), Math.round(n(3) * a), Math.round(n(5) * a), n(7)];
}

const made = new Map<string, ReturnType<typeof FIXTURE.tile>>();
/** The fixture's tile, made once (the reference asks for it for every pixel). */
export function tileOnce(key: TileKey): ReturnType<typeof FIXTURE.tile> {
  const name = `${key.level}/${key.x}/${key.y}/${key.z}/${key.t}/${key.channel}`;
  let tile = made.get(name);
  if (tile === undefined) {
    tile = FIXTURE.tile(key);
    made.set(name, tile);
  }
  return tile;
}

export function plan(v: View, layer: Partial<TileLayer>, background?: string): Plan {
  const full: TileLayer = { ...FIXTURE.layer, ...(v.matrix === undefined ? {} : { matrix: v.matrix }), ...layer };
  const camera = cameraOf(v);
  const shown = visibleTiles({ matrix: full.matrix, levels: full.levels, camera, bounds: BOUNDS, rect: PANEL, yDown: true, dpr: v.dpr, maxTiles: 256 });
  const refs = [...shown.tiles, ...shown.coarse];
  const keys: TileKey[] = full.channels.filter((c) => c.visible).flatMap((c) => refs.map((r) => ({ ...r, z: full.plane.z, t: full.plane.t, channel: c.index })));
  const last = full.levels.length - 1;
  const bg = background === undefined ? undefined : hexRgba(background);
  return {
    layer: full,
    camera,
    level: shown.level,
    keys,
    input: { source: { fixture: "u16x4" }, layer: { ...(v.matrix === undefined ? {} : { matrix: v.matrix }), ...layer }, panel: PANEL, dpr: v.dpr, camera, bounds: BOUNDS, ...(background === undefined ? {} : { background }) },
    reference: (of = full, splitX, held) =>
      renderReference(of, (key) => (held === undefined || held(key) ? tileOnce(key) : undefined), {
        width: PANEL.width * v.dpr,
        height: PANEL.height * v.dpr,
        panelFromSpace: panelFromSpace(camera, v.dpr),
        levels: shown.level === last ? [shown.level] : [shown.level, last],
        ...(splitX === undefined ? {} : { splitX }),
        ...(bg === undefined ? {} : { background: bg }),
      }),
  };
}

export interface Diff {
  /** Largest difference in any of the four bytes. */
  max: number;
  /** Pixels with a byte that differs by more than 2. */
  over2: number;
  total: number;
}

/** Compares the columns of a panel picture that `use(x)` says count (the others are skipped). */
export function compare(got: ArrayLike<number>, want: Uint8Array, width: number, use: (x: number) => boolean = () => true): Diff {
  let max = 0;
  let over2 = 0;
  let total = 0;
  for (let i = 0; i < want.length / 4; i++) {
    if (!use(i % width)) continue;
    total += 1;
    let worst = 0;
    for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs((got[i * 4 + k] as number) - (want[i * 4 + k] as number)));
    max = Math.max(max, worst);
    if (worst > 2) over2 += 1;
  }
  return { max, over2, total };
}

/** The four bytes of the pixel `(x, y)` of a panel picture `width` wide. */
export const px = (pixels: ArrayLike<number>, width: number, x: number, y: number): number[] => [0, 1, 2, 3].map((k) => pixels[(y * width + x) * 4 + k] as number);
