// Where a picture sits in a section: from the recipe's `range`, the pixel size of the picture, the box of the
// points and an optional `base_affine`, to the six numbers of the manifest's `affine`; then the recipe's `align`
// laid over it (spec 4.8.2, B-13b). `R/eng_spatial_place.R` is the same formula for the build; the vectors in
// `tests/protocol-samples/spatial-placement.json` are read by one test on each side and the two agree to 1e-9.
//
// The coordinates are the stored section coordinates (x right, y down), so a y-up source has been negated already
// and nothing here flips y. An affine is `[a, b, c, d, e, f]`: x' = a x + c y + e, y' = b x + d y + f.

/** The six numbers of an affine, the way the manifest writes it. */
export type Affine = readonly [number, number, number, number, number, number];

/** `[x0, x1, y0, y1]`: the box of all the points of a section. */
export type PointBox = readonly [number, number, number, number];

/** The recipe's `spatial.images[].range`; not written is `fit`. */
export type PlacementRange = { mode: "pixels" } | { mode: "units"; per_pixel: number } | { mode: "cell_box" } | { mode: "fit" };

/**
 * The recipe's `spatial.images[].align`: `dx` to the right and `dy` up are positive, a positive `rotation` is
 * counter-clockwise on the screen, all about the middle of the picture. Nothing is rounded. `opacity` moves nothing.
 */
export interface RecipeAlign {
  dx?: number;
  dy?: number;
  scale_x?: number;
  scale_y?: number;
  rotation?: number;
  flip_x?: boolean;
  flip_y?: boolean;
  opacity?: number;
}

/**
 * What the Viewer's page calls an alignment (`ImageAlign`): the same things in the signs of its y-down matrix, where
 * a positive `rotation` is clockwise and a positive `dy` is down.
 */
export interface MatrixAlign {
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  rotation: number;
  flipX: boolean;
  flipY: boolean;
}

export class PlacementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PlacementError";
  }
}

/** The longest side of the first level of a picture; a longer one is halved until it is not (spec 4.8). */
export const MAX_FIRST_LEVEL = 8192;

function positive(x: unknown, what: string): number {
  if (typeof x !== "number" || !Number.isFinite(x) || !(x > 0)) throw new PlacementError(`${what} must be a positive finite number`);
  return x;
}

function finite(x: unknown, what: string): number {
  if (typeof x !== "number" || !Number.isFinite(x)) throw new PlacementError(`${what} must be a finite number`);
  return x;
}

function six(x: unknown, what: string): Affine {
  if (!Array.isArray(x) || x.length !== 6 || x.some((v) => typeof v !== "number" || !Number.isFinite(v))) {
    throw new PlacementError(`${what} must be six finite numbers`);
  }
  return x as unknown as Affine;
}

/** How many times a picture of `w` by `h` pixels is halved so that the first level is not longer than `limit`; each halving rounds a side up. */
export function halvings(w: number, h: number, limit: number = MAX_FIRST_LEVEL): number {
  let x = positive(w, "width");
  let y = positive(h, "height");
  let k = 0;
  while (Math.max(x, y) > limit) {
    x = Math.ceil(x / 2);
    y = Math.ceil(y / 2);
    k++;
  }
  return k;
}

/** The pixel size of the first level after `k` halvings (each rounds up, which is one division by 2^k rounded up). */
export function firstLevelSize(w: number, h: number, k: number): [number, number] {
  const f = 2 ** k;
  return [Math.ceil(w / f), Math.ceil(h / f)];
}

/** What a placement is worked out from; the original pixel size `w`, `h` and the box of the points are always needed. */
export interface PlaceInput {
  range?: PlacementRange | undefined;
  w: number;
  h: number;
  box: PointBox;
  align?: RecipeAlign | null | undefined;
  baseAffine?: Affine | undefined;
  /** How many times the first level that is written was halved (`halvings()`); 0 when not given. */
  halvings?: number | undefined;
}

/**
 * The first step: the placement before `align`, from `range` (not written is `fit`), the original pixel size `w`,
 * `h`, the box of the points and an optional `baseAffine`, which replaces what `range` would give (a registration
 * matrix, an alignment file). A first level that was halved `k` times has pixels 2^k times as large; the shift stays.
 */
export function initialAffine(input: PlaceInput): Affine {
  const w = positive(input.w, "width");
  const h = positive(input.h, "height");
  const range = input.range ?? { mode: "fit" };
  let m: Affine;
  if (input.baseAffine !== undefined) {
    m = six(input.baseAffine, "base_affine");
  } else if (range.mode === "pixels") {
    m = [1, 0, 0, 1, 0, 0];
  } else if (range.mode === "units") {
    const p = positive(range.per_pixel, "per_pixel");
    m = [p, 0, 0, p, 0, 0];
  } else if (range.mode === "cell_box" || range.mode === "fit") {
    const [x0, x1, y0, y1] = input.box;
    if (![x0, x1, y0, y1].every(Number.isFinite)) throw new PlacementError("the box of the points must be four finite numbers");
    const bw = x1 - x0;
    const bh = y1 - y0;
    if (!(bw > 0 && bh > 0)) throw new PlacementError(`range '${range.mode}' needs points that spread in both directions`);
    if (range.mode === "cell_box") {
      m = [bw / w, 0, 0, bh / h, x0, y0];
    } else {
      const s = Math.min(bw / w, bh / h);
      m = [s, 0, 0, s, (x0 + x1) / 2 - (s * w) / 2, (y0 + y1) / 2 - (s * h) / 2];
    }
  } else {
    throw new PlacementError(`unknown range mode '${(range as { mode: string }).mode}'`);
  }
  const f = 2 ** (input.halvings ?? 0);
  return [m[0] * f, m[1] * f, m[2] * f, m[3] * f, m[4], m[5]];
}

/** The middle of a picture in section coordinates: its `w0` by `h0` pixels (the first level) through `affine0`. */
export function pictureMiddle(affine0: Affine, w0: number, h0: number): [number, number] {
  const [a, b, c, d, e, f] = affine0;
  return [a * (w0 / 2) + c * (h0 / 2) + e, b * (w0 / 2) + d * (h0 / 2) + f];
}

/**
 * `align` laid over the matrix `m` about the point `mid`: scale and flip first, then the turn, then the shift.
 * The sign of the turn and of `dy` are those of a y-down matrix (a positive `rotation` is clockwise); the Viewer's
 * `imageMatrix` is this with the matrix of the level and the middle of the picture.
 */
export function alignMatrix(m: Affine, mid: readonly [number, number], align: MatrixAlign): [number, number, number, number, number, number] {
  if (align.dx === 0 && align.dy === 0 && align.sx === 1 && align.sy === 1 && align.rotation === 0 && !align.flipX && !align.flipY) return [...m];
  const [mx, my] = mid;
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

/** The recipe's `align` in the signs of the y-down matrix (spec 4.8.2, "sign conversion"); this is the only place that flips them. */
export function matrixAlign(align: RecipeAlign | null | undefined): MatrixAlign {
  const a = align ?? {};
  const sx = a.scale_x ?? 1;
  const sy = a.scale_y ?? 1;
  positive(sx, "scale_x");
  positive(sy, "scale_y");
  return {
    dx: finite(a.dx ?? 0, "dx"),
    dy: 0 - finite(a.dy ?? 0, "dy"),
    sx,
    sy,
    rotation: 0 - finite(a.rotation ?? 0, "rotation"),
    flipX: a.flip_x === true,
    flipY: a.flip_y === true,
  };
}

/** The other way: an alignment of the page as the recipe writes it, with only the keys that differ from the default. */
export function recipeAlign(align: MatrixAlign & { opacity?: number }): RecipeAlign {
  const out: RecipeAlign = {};
  if (align.dx !== 0) out.dx = align.dx;
  if (align.dy !== 0) out.dy = 0 - align.dy;
  if (align.sx !== 1) out.scale_x = align.sx;
  if (align.sy !== 1) out.scale_y = align.sy;
  if (align.rotation !== 0) out.rotation = 0 - align.rotation;
  if (align.flipX) out.flip_x = true;
  if (align.flipY) out.flip_y = true;
  if (align.opacity !== undefined && align.opacity !== 1) out.opacity = align.opacity;
  return out;
}

/** The second step: the recipe's `align` over `affine0`, about the middle of the first level (`w0` by `h0` pixels). */
export function alignedAffine(affine0: Affine, w0: number, h0: number, align?: RecipeAlign | null): Affine {
  return alignMatrix(six(affine0, "affine0"), pictureMiddle(affine0, w0, h0), matrixAlign(align));
}

export interface Placement {
  /** The placement before `align`: what the preview dataset carries. */
  affine0: Affine;
  /** What the manifest gets. */
  affine: Affine;
  /** The pixel size of the first level that is written. */
  width0: number;
  height0: number;
}

/** Both steps: `affine0` for the original size `w`, `h`, then `align` for the first level that is written (halved `halvings` times). */
export function placement(input: PlaceInput): Placement {
  const affine0 = initialAffine(input);
  const [width0, height0] = firstLevelSize(input.w, input.h, input.halvings ?? 0);
  return { affine0, affine: alignedAffine(affine0, width0, height0, input.align), width0, height0 };
}

/**
 * The "Fit" button: `range` goes back to `fit`; the shift and the scales of `align` are dropped, the turn, the flips
 * and the opacity stay. `align` is `null` when nothing is left (the key is deleted from the recipe).
 */
export function fitTarget(align?: RecipeAlign | null): { range: PlacementRange; align: RecipeAlign | null } {
  const { dx, dy, scale_x, scale_y, ...keep } = align ?? {};
  void dx;
  void dy;
  void scale_x;
  void scale_y;
  return { range: { mode: "fit" }, align: Object.keys(keep).length > 0 ? keep : null };
}

/**
 * The "Center image" button: the `dx` and `dy` that put the middle of the picture (as `affine0` places it, which the
 * turn, the scales and the flips do not move) on the middle of the box of the points. `dy` is up.
 */
export function centerTarget(affine0: Affine, w0: number, h0: number, box: PointBox): { dx: number; dy: number } {
  const [mx, my] = pictureMiddle(six(affine0, "affine0"), w0, h0);
  return { dx: (box[0] + box[1]) / 2 - mx, dy: my - (box[2] + box[3]) / 2 };
}

/** The "Reset" button: no `align` at all. */
export const resetTarget = (): null => null;

/**
 * Whether the section point `(x, y)` is inside the picture: through the inverse of `affine` it is a pixel `(u, v)`
 * with `0 <= u <= w0` and `0 <= v <= h0` (BI-P11). A flat picture (no inverse) has nothing inside.
 */
export function insidePicture(affine: Affine, w0: number, h0: number, x: number, y: number): boolean {
  const [a, b, c, d, e, f] = six(affine, "affine");
  const det = a * d - b * c;
  if (det === 0) return false;
  const dx = x - e;
  const dy = y - f;
  const u = (d * dx - c * dy) / det;
  const v = (a * dy - b * dx) / det;
  return u >= 0 && u <= w0 && v >= 0 && v <= h0;
}
