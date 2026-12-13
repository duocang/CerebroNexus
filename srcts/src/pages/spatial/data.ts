// What the Spatial page takes from a data set: the cells and coordinates of a
// section, and the gathering of per-cell values onto the points of a section
// (a section holds a subset of the cells, so point i is the cell rows[i]).
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { ProtocolError } from "@cnx/protocol";
import type { Bounds } from "@cnx/state";

type Section = NonNullable<Manifest["spatial"]>["sections"][number];
/** The pictures this page draws itself: PNG and JPEG ones. A `tiled` image goes through the tile pipeline (VIV-13). */
export type SectionImage = Extract<Section["images"][number], { kind: "rgb" }>;
export const isRgbImage = (i: Section["images"][number]): i is SectionImage => i.kind === "rgb";

export interface SectionData {
  /** The key of the view: the section's id when the view is the whole section (see `views.ts`). */
  id: string;
  /** The id of the section the cells come from; `id` when not given (the whole section). */
  base?: string;
  /** What a picture choice and its alignment are kept under; `id` when not given. */
  pictureKey?: string;
  /** The title of the panel when the view is a part of the section. */
  label?: string | null;
  /** The diameter of a point in CSS pixels, for a panel that does not scale it with the zoom (the embedding beside the sections). */
  fixedSize?: number;
  /** Whether y grows downwards (a section does, a projection does not); a section when not given. */
  yDown?: boolean;
  name: string;
  /** The feature space the section's expression is in; empty when it has none. */
  exprId: string;
  /** Points in the section. */
  n: number;
  /** The cell (row of the data set) of every point, ascending. */
  rows: Uint32Array;
  xy: Float32Array;
  bounds: Bounds;
  /** The point diameter the data set suggests, in the section's coordinates. */
  pointSize: number;
  images: SectionImage[];
  presets: Section["presets"];
  /** The outlines of the cells and the molecule points, where the section has them (SPT-901, SPT-902). */
  boundaries: Section["boundaries"];
  molecules: Section["molecules"];
  /** The place of each point in a fixed random order, from the order of the whole data set. */
  rank: Uint32Array;
}

/** The id of the section a view's cells and boundaries come from. */
export const baseOf = (sec: Pick<SectionData, "id" | "base">): string => sec.base ?? sec.id;

/** The renderer's id of the panel of a section. */
export const panelId = (section: string): string => `sec:${section}`;

export function sectionsOf(m: Manifest): Section[] {
  return m.spatial?.sections ?? [];
}

/** The coordinates and cells of one section. */
export async function loadSection(ds: Dataset, m: Manifest, id: string, globalRank: Uint32Array): Promise<SectionData> {
  const sec = sectionsOf(m).find((s) => s.id === id);
  if (sec === undefined) throw new ProtocolError(`the data set has no section ${id}`);
  const [rows, xy] = await Promise.all([ds.array(sec.rows) as Promise<Uint32Array>, ds.array(sec.xy) as Promise<Float32Array>]);
  if (rows.length !== sec.n || xy.length !== sec.n * 2) throw new ProtocolError(`section ${sec.name} has ${rows.length} cells and ${xy.length} coordinates for ${sec.n} points`);
  const rank = new Uint32Array(sec.n);
  const total = globalRank.length;
  for (let i = 0; i < sec.n; i++) rank[i] = Math.min(sec.n - 1, Math.floor(((globalRank[rows[i] as number] as number) * sec.n) / total));
  return { id: sec.id, name: sec.name, exprId: sec.expr_id ?? "", n: sec.n, rows, xy, bounds: sec.bounds as unknown as Bounds, pointSize: sec.point_size, images: sec.images.filter(isRgbImage), presets: sec.presets, boundaries: sec.boundaries, molecules: sec.molecules, rank };
}

/** The point of a cell in a section, or -1 when the cell is not in it. */
export function pointOf(rows: Uint32Array, row: number): number {
  let lo = 0;
  let hi = rows.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    const v = rows[mid] as number;
    if (v === row) return mid;
    if (v < row) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}

export function gatherCodes(codes: Uint8Array | Uint16Array | Uint32Array, rows: Uint32Array): Uint8Array | Uint16Array {
  const out = codes instanceof Uint8Array ? new Uint8Array(rows.length) : new Uint16Array(rows.length);
  for (let i = 0; i < rows.length; i++) out[i] = codes[rows[i] as number] as number;
  return out;
}

export function gatherFloats(values: ArrayLike<number>, rows: Uint32Array): Float32Array {
  const out = new Float32Array(rows.length);
  for (let i = 0; i < rows.length; i++) out[i] = values[rows[i] as number] as number;
  return out;
}

/** One byte per point: bit 0 hides it (not drawn by the mask), bit 1 marks it selected. */
export function gatherFlags(shown: Uint8Array, words: Uint32Array | null, rows: Uint32Array, hidden: number, selected: number): Uint8Array {
  const out = new Uint8Array(rows.length);
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] as number;
    let f = shown[r] === 0 ? hidden : 0;
    if (words !== null && (((words[r >>> 5] as number) >>> (r & 31)) & 1) === 1) f |= selected;
    out[i] = f;
  }
  return out;
}

/** The level of a picture to draw when its first level spans `pixels` on screen: the smallest that is not coarser than the screen. */
export function chooseLevel(img: SectionImage, pixels: number): number {
  const w0 = img.levels[0].width;
  let best = 0;
  for (let k = img.levels.length - 1; k >= 0; k--) {
    const wk = (img.levels[k] as { width: number }).width;
    if (wk >= Math.min(pixels, w0)) {
      best = k;
      break;
    }
  }
  return best;
}

/** What the user changed about a picture, on top of the author's placement (SPT-023). */
export interface ImageAlign {
  shown: boolean;
  opacity: number;
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export const NO_ALIGN: ImageAlign = Object.freeze({ shown: true, opacity: 1, dx: 0, dy: 0, sx: 1, sy: 1, rotation: 0, flipX: false, flipY: false });

type Affine = readonly [number, number, number, number, number, number];

/**
 * The matrix that takes a pixel of level `k` of a picture to the coordinates of the section: the picture's own
 * placement (`affine`, for the first level), then the user's changes made about the middle of the picture.
 */
export function imageMatrix(img: SectionImage, level: number, align: ImageAlign): [number, number, number, number, number, number] {
  const [a, b, c, d, e, f] = img.affine as unknown as Affine;
  const l0 = img.levels[0];
  const lk = img.levels[level] ?? l0;
  const kx = l0.width / lk.width;
  const ky = l0.height / lk.height;
  // level pixel -> section coordinates by the author's affine
  const m: Affine = [a * kx, b * kx, c * ky, d * ky, e, f];
  if (align.dx === 0 && align.dy === 0 && align.sx === 1 && align.sy === 1 && align.rotation === 0 && !align.flipX && !align.flipY) return [...m];
  // the middle of the picture in section coordinates
  const mx = a * (l0.width / 2) + c * (l0.height / 2) + e;
  const my = b * (l0.width / 2) + d * (l0.height / 2) + f;
  const t = (align.rotation * Math.PI) / 180;
  const cos = Math.cos(t);
  const sin = Math.sin(t);
  const sx = align.sx * (align.flipX ? -1 : 1);
  const sy = align.sy * (align.flipY ? -1 : 1);
  // x' = R S (x - mid) + mid + (dx, dy)
  const ra = cos * sx;
  const rb = sin * sx;
  const rc = -sin * sy;
  const rd = cos * sy;
  const [p, q, r, s, u, v] = m;
  const px = u - mx;
  const py = v - my;
  return [ra * p + rc * q, rb * p + rd * q, ra * r + rc * s, rb * r + rd * s, ra * px + rc * py + mx + align.dx, rb * px + rd * py + my + align.dy];
}
