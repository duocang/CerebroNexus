// Which level of a picture pyramid a panel needs, and which tiles of it (VIV-13b, spec 8.4, VIV-001, 007, 301, 305,
// 307, 1020). Pure geometry: the picture's matrix, the camera and the size of the panel go in, a list of tile
// positions comes out; fetching them is the scheduler's work and drawing them the renderer's.
//
// The picture is a stack of levels, level 0 the largest. A tile of a level is `tileW` by `tileH` pixels of that
// level; the tiles on the right and the bottom are stored whole, but only the part inside the level's `width` by
// `height` is picture. A level stored in strips is one column of tiles: `tileW` is the level's width and `tileH` the
// rows of a virtual tile (`strips` x `strip_h`, spec 4.8.1), so `x` is 0 there and nothing special is needed.
//
// `matrix` takes a pixel of level 0 to the section's coordinates, shear included. A pixel of level `i` is first
// scaled by `levels[0].width / levels[i].width` (and the same for the height), so levels need not be halvings.
// The camera is the page's (`axes2d`): the same numbers that draw the points, so tiles and points line up.
import { axes2d } from "@cnx/state";
import type { Bounds, Camera2D, Size } from "@cnx/state";
import type { Affine } from "./placement";

/** One level of a pyramid, as the manifest's `levels[]` says it (`tile_w`, `tile_h` renamed). */
export interface TileLevel {
  width: number;
  height: number;
  tileW: number;
  tileH: number;
}

/** A tile: the level, the column and the row, all counted from 0. */
export interface TileRef {
  level: number;
  x: number;
  y: number;
}

/** A tile's own pixels in its level, `[x0, x1) x [y0, y1)`, cut at the level's edge. */
export interface TileBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What decides the level: the picture, the panel and the camera. */
export interface TileView {
  /** Pixel of level 0 to section coordinates: `x' = a x + c y + e`, `y' = b x + d y + f`. */
  matrix: Affine;
  levels: readonly TileLevel[];
  camera: Camera2D;
  bounds: Bounds;
  /** The panel; only its size counts (the camera works in the panel's own pixels). A `Rect` of the renderer fits. */
  rect: Size;
  yDown: boolean;
  /** Device pixels to a CSS pixel (open question 4 of VIV-13: device pixels count, so a high-density screen gets a finer level; to be confirmed). */
  dpr: number;
}

export interface VisibleTilesInput extends TileView {
  /** The most tiles one draw may have (`MAX_TILES_PER_DRAW`, 256). */
  maxTiles: number;
}

export interface VisibleTiles {
  /** The level the tiles are of. */
  level: number;
  /** The tiles that show in the panel, nearest to the middle of the panel first. */
  tiles: TileRef[];
  /**
   * Every tile of the coarsest level, nearest to the middle first: drawn first, so that there is something under the
   * fine tiles that have not arrived. Empty when nothing shows or when `level` already is the coarsest.
   */
  coarse: TileRef[];
  /** True when even the coarsest level needs more than `maxTiles` tiles and the farthest from the middle were left out. */
  truncated: boolean;
}

export class TilesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TilesError";
  }
}

/** `[a, b, c, d, e, f]` as in `Affine`: `X = a u + c v + e`, `Y = b u + d v + f`. */
type Map2 = readonly [number, number, number, number, number, number];

/** `m` after `n`: first `n`, then `m`. */
function compose(m: Map2, n: Map2): Map2 {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function check(input: TileView): void {
  const { matrix, levels, rect, dpr } = input;
  if (!Array.isArray(matrix) || matrix.length !== 6 || matrix.some((v) => typeof v !== "number" || !Number.isFinite(v))) {
    throw new TilesError("matrix must be six finite numbers");
  }
  if (!Array.isArray(levels) || levels.length === 0) throw new TilesError("levels must have at least one level");
  levels.forEach((l, i) => {
    for (const k of ["width", "height", "tileW", "tileH"] as const) {
      const v = l?.[k];
      if (typeof v !== "number" || !Number.isInteger(v) || v < 1) throw new TilesError(`levels[${i}].${k} must be a positive integer`);
    }
  });
  if (!(rect?.width > 0) || !(rect?.height > 0) || !Number.isFinite(rect.width) || !Number.isFinite(rect.height)) {
    throw new TilesError("rect must have a positive width and height");
  }
  if (typeof dpr !== "number" || !(dpr > 0) || !Number.isFinite(dpr)) throw new TilesError("dpr must be a positive number");
}

/** Level `i`'s pixel to the panel's CSS pixels, y down. */
function levelToPanel(input: TileView, i: number): Map2 {
  const l0 = input.levels[0] as TileLevel;
  const li = input.levels[i] as TileLevel;
  const a = axes2d(input.camera, input.bounds, input.rect, input.yDown);
  const { cx, cy } = input.camera;
  const panel: Map2 = [
    a.ux,
    -a.vx,
    a.uy,
    -a.vy,
    input.rect.width / 2 - a.ux * cx - a.uy * cy,
    input.rect.height / 2 + a.vx * cx + a.vy * cy,
  ];
  return compose(compose(panel, input.matrix), [l0.width / li.width, 0, 0, l0.height / li.height, 0, 0]);
}

/** The largest stretch of the 2x2 part of `m`, times `dpr`: how many device pixels the longest way across one pixel of the level spans. */
function longestStretch(m: Map2, dpr: number): number {
  const p = m[0];
  const q = m[2];
  const r = m[1];
  const s = m[3];
  const sum = p * p + q * q + r * r + s * s;
  const det = p * s - q * r;
  return dpr * Math.sqrt((sum + Math.sqrt(Math.max(0, sum * sum - 4 * det * det))) / 2);
}

/**
 * The coarsest level whose pixels are no larger than one device pixel on the screen; "larger" is the longest stretch
 * of the picture's pixel, so shear and rotation count (the larger singular value of the 2x2 map). Zoomed in so far
 * that even level 0 is larger, level 0.
 */
export function chooseTileLevel(input: TileView): number {
  check(input);
  for (let i = input.levels.length - 1; i > 0; i--) {
    if (longestStretch(levelToPanel(input, i), input.dpr) <= 1) return i;
  }
  return 0;
}

export function tileGrid(level: TileLevel): { cols: number; rows: number } {
  return { cols: Math.ceil(level.width / level.tileW), rows: Math.ceil(level.height / level.tileH) };
}

/** The pixels of a tile inside its level; edge tiles are cut at the level's width and height. */
export function tileBox(level: TileLevel, x: number, y: number): TileBox {
  const { cols, rows } = tileGrid(level);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= cols || y >= rows) {
    throw new TilesError(`tile ${x},${y} is outside the ${cols} by ${rows} tiles of the level`);
  }
  return { x0: x * level.tileW, y0: y * level.tileH, x1: Math.min((x + 1) * level.tileW, level.width), y1: Math.min((y + 1) * level.tileH, level.height) };
}

/** A string for a tile, for sets and maps. */
export const tileKey = (t: TileRef): string => `${t.level}/${t.x}/${t.y}`;

/**
 * The tiles of the coarser level `level` that cover tile `t` (more than one when the edges do not line up). The
 * levels need not be halvings; a tile only touching a tile's edge is not counted.
 */
export function ancestorsOf(levels: readonly TileLevel[], t: TileRef, level: number): TileRef[] {
  const from = levels[t.level];
  const to = levels[level];
  if (!from || !to) throw new TilesError(`levels has no level ${from ? level : t.level}`);
  if (!(level > t.level)) throw new TilesError(`level ${level} is not coarser than level ${t.level}`);
  const b = tileBox(from, t.x, t.y);
  const fx = to.width / from.width;
  const fy = to.height / from.height;
  const eps = 1e-9;
  const { cols, rows } = tileGrid(to);
  const x0 = Math.max(0, Math.floor((b.x0 * fx) / to.tileW + eps));
  const x1 = Math.min(cols - 1, Math.ceil((b.x1 * fx) / to.tileW - eps) - 1);
  const y0 = Math.max(0, Math.floor((b.y0 * fy) / to.tileH + eps));
  const y1 = Math.min(rows - 1, Math.ceil((b.y1 * fy) / to.tileH - eps) - 1);
  const out: TileRef[] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) out.push({ level, x, y });
  return out;
}

/** Tile columns `lo` to `hi` (both inclusive) of row `y`. */
interface RowSpan {
  y: number;
  lo: number;
  hi: number;
}

const spanCount = (spans: readonly RowSpan[]): number => spans.reduce((n, s) => n + s.hi - s.lo + 1, 0);

/**
 * The tiles of level `i` whose cut-off part has an area in common with the panel, as runs of columns in each row.
 * The panel's corners go through the inverse of the level's map; that parallelogram, cut by each row of tiles, has
 * an extent in x, and a column shows exactly when its slab overlaps that extent (the parallelogram is convex, and a
 * tile is a whole slab inside the row). So the test is exact, with no bounding box of a turned view in between.
 */
function spans(input: TileView, i: number): RowSpan[] {
  const level = input.levels[i] as TileLevel;
  const [a, b, c, d, e, f] = levelToPanel(input, i);
  const det = a * d - b * c;
  if (!(Math.abs(det) > 0) || !Number.isFinite(det)) return [];
  const { width: pw, height: ph } = input.rect;
  const corners: [number, number][] = [
    [0, 0],
    [pw, 0],
    [pw, ph],
    [0, ph],
  ].map(([X, Y]) => {
    const dx = (X as number) - e;
    const dy = (Y as number) - f;
    return [(d * dx - c * dy) / det, (a * dy - b * dx) / det] as [number, number];
  });
  if (corners.some(([u, v]) => !Number.isFinite(u) || !Number.isFinite(v))) return [];
  const us = corners.map((p) => p[0]);
  const vs = corners.map((p) => p[1]);
  const vmin = Math.min(...vs);
  const vmax = Math.max(...vs);
  if (!(vmin < level.height && vmax > 0 && Math.min(...us) < level.width && Math.max(...us) > 0)) return [];
  const { cols, rows } = tileGrid(level);
  const out: RowSpan[] = [];
  for (let y = Math.max(0, Math.floor(vmin / level.tileH)); y <= Math.min(rows - 1, Math.ceil(vmax / level.tileH) - 1); y++) {
    const y0 = y * level.tileH;
    const y1 = Math.min(y0 + level.tileH, level.height);
    if (!(vmin < y1 && vmax > y0)) continue;
    let umin = Infinity;
    let umax = -Infinity;
    for (let k = 0; k < 4; k++) {
      const [pu, pv] = corners[k] as [number, number];
      const [qu, qv] = corners[(k + 1) % 4] as [number, number];
      if (pv === qv) {
        if (pv >= y0 && pv <= y1) {
          umin = Math.min(umin, pu, qu);
          umax = Math.max(umax, pu, qu);
        }
        continue;
      }
      const t0 = Math.max(0, Math.min((y0 - pv) / (qv - pv), (y1 - pv) / (qv - pv)));
      const t1 = Math.min(1, Math.max((y0 - pv) / (qv - pv), (y1 - pv) / (qv - pv)));
      if (t0 > t1) continue;
      for (const t of [t0, t1]) {
        const u = pu + t * (qu - pu);
        umin = Math.min(umin, u);
        umax = Math.max(umax, u);
      }
    }
    const lo = Math.max(0, umin);
    const hi = Math.min(level.width, umax);
    if (!(lo < hi)) continue;
    out.push({ y, lo: Math.floor(lo / level.tileW), hi: Math.min(cols - 1, Math.ceil(hi / level.tileW) - 1) });
  }
  return out;
}

/** Nearest to the middle of the panel first; the same distance goes by row, then column, so the order is the same on every run. */
function centerOut(input: TileView, level: number, tiles: TileRef[]): TileRef[] {
  const [a, b, c, d, e, f] = levelToPanel(input, level);
  const l = input.levels[level] as TileLevel;
  const mx = input.rect.width / 2;
  const my = input.rect.height / 2;
  const dist = new Map<TileRef, number>();
  for (const t of tiles) {
    const box = tileBox(l, t.x, t.y);
    const u = (box.x0 + box.x1) / 2;
    const v = (box.y0 + box.y1) / 2;
    dist.set(t, (a * u + c * v + e - mx) ** 2 + (b * u + d * v + f - my) ** 2);
  }
  return tiles.sort((p, q) => (dist.get(p) as number) - (dist.get(q) as number) || p.y - q.y || p.x - q.x);
}

function expand(level: number, rowSpans: readonly RowSpan[]): TileRef[] {
  const out: TileRef[] = [];
  for (const s of rowSpans) for (let x = s.lo; x <= s.hi; x++) out.push({ level, x, y: s.y });
  return out;
}

/**
 * What a panel draws: the level `chooseTileLevel` gives, or the next coarser one while its tiles that show are more
 * than `maxTiles`; if even the coarsest level needs more, its nearest `maxTiles` tiles and `truncated`. A view that
 * shows none of the picture has no tiles and no `coarse`. The inputs are not changed.
 */
export function visibleTiles(input: VisibleTilesInput): VisibleTiles {
  check(input);
  if (!Number.isInteger(input.maxTiles) || input.maxTiles < 1) throw new TilesError("maxTiles must be a positive integer");
  const last = input.levels.length - 1;
  let level = chooseTileLevel(input);
  let rows = spans(input, level);
  while (spanCount(rows) > input.maxTiles && level < last) rows = spans(input, ++level);
  const all = centerOut(input, level, expand(level, rows));
  const truncated = all.length > input.maxTiles;
  const tiles = truncated ? all.slice(0, input.maxTiles) : all;
  const coarse: TileRef[] = [];
  if (tiles.length > 0 && level < last) {
    const { cols, rows: n } = tileGrid(input.levels[last] as TileLevel);
    for (let y = 0; y < n; y++) for (let x = 0; x < cols; x++) coarse.push({ level: last, x, y });
    centerOut(input, last, coarse);
  }
  return { level, tiles, coarse, truncated };
}
