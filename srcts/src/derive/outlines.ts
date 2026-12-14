// Cell outlines on a panel (VIV-16, features VIV-401 to VIV-405): which polygons of a section's `bounds.bin` are drawn
// in a view, in which colour, which cell a click inside a polygon means, and the triangles that fill a polygon. Pure
// functions of the arrays and the camera: nothing here reads a canvas or asks for a file.
import { axes2d, panelToData } from "@cnx/state";
import type { Bounds, Camera2D, Size } from "@cnx/state";

/** A cell is drawn as an outline only when it is about this many CSS pixels wide on screen (the old `OUTLINE_MIN_PX`). */
export const OUTLINE_MIN_PX = 4;
/** At most this many polygons are drawn at once (the old `OUTLINE_MAX_DRAW`). */
export const OUTLINE_MAX_DRAW = 30_000;
/** A section with more vertices than this shows no outlines at all: part of them would read as "the rest have none". */
export const OUTLINE_MAX_VERTICES = 3_000_000;

/** The polygons of a section: polygon `p` is a ring of cell row `cell[p]`, vertices `start[p]` up to `start[p + 1]` of `xy`. */
export interface OutlineSet {
  /** Number of polygons. */
  n: number;
  cell: Uint32Array;
  start: Uint32Array;
  xy: Float32Array;
  /** The bounding box of each polygon, in the coordinates of the section. */
  minx: Float32Array;
  maxx: Float32Array;
  miny: Float32Array;
  maxy: Float32Array;
  /** The polygons ordered by cell row: the polygons of row `r` are `byCell[from..to)` where `rowOf` is searched for `r`. */
  byCell: Uint32Array;
  rowOf: Uint32Array;
  /** The typical width of a polygon (the median of up to 400 of them), in the coordinates of the section; 0 when none can be drawn. */
  size: number;
  /** The triangles of polygons already filled, by polygon. */
  triangles: Map<number, Uint32Array>;
}

export class OutlineError extends Error {}

/** Whether a section with this many vertices shows outlines (VIV-405). */
export const outlinesAllowed = (vertices: number): boolean => vertices <= OUTLINE_MAX_VERTICES;

/** What the page says when a section is over the limit. */
export function outlineLimitNotice(section: string, vertices: number): string {
  return `The outlines of ${section} are not shown: it has ${vertices.toLocaleString("en-US")} vertices and the limit is ${OUTLINE_MAX_VERTICES.toLocaleString("en-US")}.`;
}

/** A ring needs three vertices to enclose anything. */
const drawable = (set: OutlineSet, p: number): boolean => (set.start[p + 1] as number) - (set.start[p] as number) >= 3;

/** The set of a section's polygons, with the boxes and the lookup by cell. Refuses arrays that do not agree. */
export function outlineSet(cell: Uint32Array, start: Uint32Array, xy: Float32Array): OutlineSet {
  const n = cell.length;
  if (start.length !== n + 1 || start[0] !== 0 || start[n] !== xy.length / 2) throw new OutlineError(`the outlines have ${n} polygons, ${start.length} starts and ${xy.length / 2} vertices that do not fit`);
  const minx = new Float32Array(n);
  const maxx = new Float32Array(n);
  const miny = new Float32Array(n);
  const maxy = new Float32Array(n);
  const widths: number[] = [];
  const every = Math.max(1, Math.floor(n / 400));
  for (let p = 0; p < n; p++) {
    const lo = start[p] as number;
    const hi = start[p + 1] as number;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let k = lo; k < hi; k++) {
      const x = xy[2 * k] as number;
      const y = xy[2 * k + 1] as number;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    minx[p] = x0;
    maxx[p] = x1;
    miny[p] = y0;
    maxy[p] = y1;
    if (hi - lo >= 3 && p % every === 0 && widths.length < 400) widths.push((x1 - x0 + (y1 - y0)) / 2);
  }
  widths.sort((a, b) => a - b);
  const byCell = Uint32Array.from({ length: n }, (_, p) => p).sort((a, b) => (cell[a] as number) - (cell[b] as number) || a - b);
  const rowOf = new Uint32Array(n);
  for (let i = 0; i < n; i++) rowOf[i] = cell[byCell[i] as number] as number;
  return { n, cell, start, xy, minx, maxx, miny, maxy, byCell, rowOf, size: widths.length === 0 ? 0 : (widths[widths.length >> 1] as number), triangles: new Map() };
}

/** The polygons of a cell (a cell can have several parts), in file order. */
export function polygonsOf(set: OutlineSet, row: number): number[] {
  let lo = 0;
  let hi = set.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((set.rowOf[mid] as number) < row) lo = mid + 1;
    else hi = mid;
  }
  const out: number[] = [];
  for (let i = lo; i < set.n && set.rowOf[i] === row; i++) out.push(set.byCell[i] as number);
  return out;
}

/** The camera, the section's bounds and the panel a view is seen through. */
export interface OutlineView {
  camera: Camera2D;
  bounds: Bounds;
  size: Size;
  yDown: boolean;
}

/** Whether a cell of the typical size is wide enough on screen to read as an outline in this view. */
export function wideEnough(set: OutlineSet, view: OutlineView, minPx: number = OUTLINE_MIN_PX): boolean {
  if (set.size <= 0) return false;
  return set.size * axes2d(view.camera, view.bounds, view.size, view.yDown).s >= minPx;
}

/**
 * Whether the polygons of a section would be wide enough in this view, judged before they are read: the cells share the
 * space of the section, so a cell is no wider than `sqrt(area / polygons)`. A view that fails this needs no file.
 */
export function mayBeWideEnough(polygons: number, view: OutlineView, minPx: number = OUTLINE_MIN_PX): boolean {
  if (polygons <= 0) return false;
  const w = Math.max(view.bounds[0][1] - view.bounds[0][0], Number.EPSILON);
  const h = Math.max(view.bounds[1][1] - view.bounds[1][0], Number.EPSILON);
  return Math.sqrt((w * h) / polygons) * axes2d(view.camera, view.bounds, view.size, view.yDown).s >= minPx;
}

/** The polygons drawn in one colour and one strength. */
export interface OutlineGroup {
  /** `0xRRGGBB`. */
  rgb: number;
  /** The cell is outside what is highlighted (the selection): drawn faint. */
  dim: boolean;
  /** The polygons, as numbers in the set. */
  polygons: Uint32Array;
}

export interface OutlineInput {
  set: OutlineSet;
  view: OutlineView;
  /** One byte for each cell row of the data set: 1 when the cell is drawn (not hidden, not filtered, inside the share shown). */
  shown: Uint8Array;
  /** The colour of the cell's point, `0xRRGGBB`. */
  colorOf: (row: number) => number;
  /** Whether a cell is among those highlighted; `null` when nothing is, then no cell is faint. */
  focus: ((row: number) => boolean) | null;
  minPx?: number;
  maxDraw?: number;
}

export interface OutlinePlan {
  /** Why nothing is drawn: the cells are too small on screen. */
  reason: "ready" | "small";
  groups: OutlineGroup[];
  /** Polygons and vertices in the groups. */
  polygons: number;
  vertices: number;
  /** More polygons were in view than `maxDraw`: the later ones are not drawn. */
  capped: boolean;
}

const NONE: OutlinePlan = Object.freeze({ reason: "small", groups: [], polygons: 0, vertices: 0, capped: false });

/** The part of the data space a panel shows (a box round the panel's corners, so a rotated view is covered). */
function seen(view: OutlineView): { x0: number; x1: number; y0: number; y1: number } {
  const { width, height } = view.size;
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [px, py] of [[0, 0], [width, 0], [0, height], [width, height]] as const) {
    const [x, y] = panelToData(view.camera, view.bounds, view.size, view.yDown, px, py);
    x0 = Math.min(x0, x);
    x1 = Math.max(x1, x);
    y0 = Math.min(y0, y);
    y1 = Math.max(y1, y);
  }
  return { x0, x1, y0, y1 };
}

/** The polygons to draw in a view, grouped by colour and strength. */
export function planOutlines(input: OutlineInput): OutlinePlan {
  const { set, view, shown, colorOf, focus } = input;
  const maxDraw = input.maxDraw ?? OUTLINE_MAX_DRAW;
  if (!wideEnough(set, view, input.minPx)) return NONE;
  const box = seen(view);
  const buckets = new Map<number, number[]>();
  let polygons = 0;
  let vertices = 0;
  let capped = false;
  for (let p = 0; p < set.n; p++) {
    if ((set.maxx[p] as number) < box.x0 || (set.minx[p] as number) > box.x1 || (set.maxy[p] as number) < box.y0 || (set.miny[p] as number) > box.y1) continue;
    const row = set.cell[p] as number;
    if (shown[row] !== 1 || !drawable(set, p)) continue;
    if (polygons >= maxDraw) {
      capped = true;
      break;
    }
    const key = colorOf(row) * 2 + (focus !== null && !focus(row) ? 1 : 0);
    let list = buckets.get(key);
    if (list === undefined) buckets.set(key, (list = []));
    list.push(p);
    polygons++;
    vertices += (set.start[p + 1] as number) - (set.start[p] as number);
  }
  const groups: OutlineGroup[] = [];
  for (const [key, list] of buckets) groups.push({ rgb: Math.floor(key / 2), dim: key % 2 === 1, polygons: Uint32Array.from(list) });
  // the same colours in the same order for the same cells, whatever the order the buckets filled in
  groups.sort((a, b) => a.rgb - b.rgb || Number(a.dim) - Number(b.dim));
  return { reason: "ready", groups, polygons, vertices, capped };
}

/** Even-odd test of a point against the ring `from` up to `to` of `xy`. */
function inside(xy: Float32Array, from: number, to: number, x: number, y: number): boolean {
  let in_ = false;
  for (let a = from, b = to - 1; a < to; b = a++) {
    const ay = xy[2 * a + 1] as number;
    const by = xy[2 * b + 1] as number;
    if (ay > y !== by > y) {
      const ax = xy[2 * a] as number;
      const bx = xy[2 * b] as number;
      if (x < ((bx - ax) * (y - ay)) / (by - ay) + ax) in_ = !in_;
    }
  }
  return in_;
}

/**
 * The polygon a click at the panel pixel `(px, py)` is inside (VIV-404), or -1: of the cells that are drawn, the first in
 * file order that holds the point. Nothing is hit while the outlines are not drawn (the cells are too small).
 */
export function outlineHit(set: OutlineSet, view: OutlineView, shown: Uint8Array, px: number, py: number, minPx?: number): number {
  if (!wideEnough(set, view, minPx)) return -1;
  const [x, y] = panelToData(view.camera, view.bounds, view.size, view.yDown, px, py);
  for (let p = 0; p < set.n; p++) {
    if (x < (set.minx[p] as number) || x > (set.maxx[p] as number) || y < (set.miny[p] as number) || y > (set.maxy[p] as number)) continue;
    if (shown[set.cell[p] as number] !== 1 || !drawable(set, p)) continue;
    if (inside(set.xy, set.start[p] as number, set.start[p + 1] as number, x, y)) return p;
  }
  return -1;
}

/** Twice the signed area of a ring (positive when it runs counter-clockwise in the xy plane). */
function area2(xy: Float32Array, ring: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j] as number;
    const b = ring[i] as number;
    s += (xy[2 * a] as number) * (xy[2 * b + 1] as number) - (xy[2 * b] as number) * (xy[2 * a + 1] as number);
  }
  return s;
}

/** Ear clipping of the ring of vertex numbers `ring` (counter-clockwise); the triangles as vertex numbers, or a fan when it will not clip. */
function clip(xy: Float32Array, ring: number[]): number[] {
  const out: number[] = [];
  const left = ring.slice();
  const cross = (a: number, b: number, c: number): number =>
    ((xy[2 * b] as number) - (xy[2 * a] as number)) * ((xy[2 * c + 1] as number) - (xy[2 * a + 1] as number)) - ((xy[2 * b + 1] as number) - (xy[2 * a + 1] as number)) * ((xy[2 * c] as number) - (xy[2 * a] as number));
  let guard = left.length * left.length;
  let i = 0;
  while (left.length > 3 && guard-- > 0) {
    const m = left.length;
    const a = left[(i + m - 1) % m] as number;
    const b = left[i % m] as number;
    const c = left[(i + 1) % m] as number;
    let ear = cross(a, b, c) > 0;
    if (ear) {
      for (const v of left) {
        if (v === a || v === b || v === c) continue;
        const px = xy[2 * v] as number;
        const py = xy[2 * v + 1] as number;
        // a vertex on a corner (a ring that touches itself) does not block
        if ((px === xy[2 * a] && py === xy[2 * a + 1]) || (px === xy[2 * b] && py === xy[2 * b + 1]) || (px === xy[2 * c] && py === xy[2 * c + 1])) continue;
        const d1 = cross(a, b, v);
        const d2 = cross(b, c, v);
        const d3 = cross(c, a, v);
        if (d1 >= 0 && d2 >= 0 && d3 >= 0) {
          ear = false;
          break;
        }
      }
    }
    if (ear) {
      out.push(a, b, c);
      left.splice(i % m, 1);
      i = i % left.length;
    } else {
      i = (i + 1) % m;
    }
  }
  if (left.length === 3) out.push(left[0] as number, left[1] as number, left[2] as number);
  else for (let k = 1; k + 1 < left.length; k++) out.push(left[0] as number, left[k] as number, left[k + 1] as number);
  return out;
}

/** The triangles of one polygon, as vertex numbers of the set's `xy`; made once and kept. */
export function trianglesOf(set: OutlineSet, p: number): Uint32Array {
  const have = set.triangles.get(p);
  if (have !== undefined) return have;
  const lo = set.start[p] as number;
  const hi = set.start[p + 1] as number;
  let ring = Array.from({ length: hi - lo }, (_, i) => lo + i);
  // the last vertex repeating the first closes the ring a second time
  if (ring.length > 3 && set.xy[2 * lo] === set.xy[2 * (hi - 1)] && set.xy[2 * lo + 1] === set.xy[2 * (hi - 1) + 1]) ring = ring.slice(0, -1);
  if (area2(set.xy, ring) < 0) ring.reverse();
  const out = ring.length < 3 ? new Uint32Array(0) : Uint32Array.from(clip(set.xy, ring));
  set.triangles.set(p, out);
  return out;
}

/** The triangles of these polygons together. */
export function fillTriangles(set: OutlineSet, polygons: ArrayLike<number>): Uint32Array {
  const parts: Uint32Array[] = [];
  let total = 0;
  for (let i = 0; i < polygons.length; i++) {
    const t = trianglesOf(set, polygons[i] as number);
    parts.push(t);
    total += t.length;
  }
  const out = new Uint32Array(total);
  let at = 0;
  for (const t of parts) {
    out.set(t, at);
    at += t.length;
  }
  return out;
}

/** Two vertex numbers for each side of these polygons; the last vertex is joined to the first. */
export function sideSegments(set: OutlineSet, polygons: ArrayLike<number>): Uint32Array {
  let total = 0;
  for (let i = 0; i < polygons.length; i++) {
    const p = polygons[i] as number;
    total += (set.start[p + 1] as number) - (set.start[p] as number);
  }
  const out = new Uint32Array(total * 2);
  let at = 0;
  for (let i = 0; i < polygons.length; i++) {
    const p = polygons[i] as number;
    const from = set.start[p] as number;
    const to = set.start[p + 1] as number;
    for (let v = from; v < to; v++) {
      out[at++] = v;
      out[at++] = v + 1 < to ? v + 1 : from;
    }
  }
  return out;
}
