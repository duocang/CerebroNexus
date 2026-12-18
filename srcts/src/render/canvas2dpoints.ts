// The points of a panel on a 2D canvas (spec 8.7, FP-11): the inputs of the WebGL2 path, a loop in place of the shader.
// What is drawn is chosen in one pass over the points (hidden, outside the share, colour with no alpha), cut to a
// limit by the points' fixed random order when there are too many, and then drawn in the order of the space; points
// of one opaque colour that follow each other are filled as one path.
import { axes2d, rotation3, scale3 } from "@cnx/state";
import type { Bounds, Sphere } from "@cnx/state";
import { FLAG_HIDDEN, FLAG_SELECTED } from "./flags";
import { parseColor, RAMPS, rampBytes, RenderError } from "./palette";
import type { Coloring, PanelSpec, SpaceInput } from "./renderer";

export type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** What a space keeps for the points to be drawn from. */
export interface PointSpace {
  n: number;
  xy: Float32Array;
  rank: SpaceInput["rank"];
  bounds: Bounds;
  yDown: boolean;
  z?: Float32Array | undefined;
  sizes?: Float32Array | undefined;
  xy2?: Float32Array | undefined;
  sphere: Sphere | null;
  flags: Uint8Array;
  order: Uint32Array | null;
}

export interface PointsResult {
  /** The points drawn. */
  drawn: number;
  /** The points that were to be drawn before the limit was applied. */
  of: number;
}

/** The width of the grey ring of a point with a border, in CSS pixels (as in the WebGL2 path). */
const BORDER_PX = 0.7;
/** How strongly the grey ring is mixed into the colour of a point. */
const BORDER_MIX = 0.42;
/** The share of the points of a 3D space that is nearer or farther: the size changes by this much at the sphere's edge. */
const DEPTH_SIZE = 0.25;
/**
 * The WebGL2 shader fades the outer 15% of a point's radius; a point of the same area, which is what the eye compares,
 * is a disc of about this much of the nominal radius (measured in a browser: the ink of a WebGL2 point of 5 to 20 pixels
 * is 0.81 to 0.86 of that of a full disc, which a disc of 0.93 of the radius matches to within 3%).
 */
const SOFT_EDGE = 0.93;
const TAU = 2 * Math.PI;

export function check(what: string, n: number, have: number): void {
  if (have !== n) throw new RenderError(`${what} has ${have} values for ${n} points`);
}

// What the two passes share, kept between frames so that a frame does not allocate arrays of the size of the data.
let drawn = new Uint32Array(0);
let styles = new Float64Array(0);

/** Colour, alpha and whether the point is selected, in one number (below 2^33). */
const pack = (rgb: number, a: number, sel: number): number => rgb * 512 + a * 2 + sel;

type Keyer = (i: number, sel: number) => number;

/** The colour of point `i` as a packed number; -1 for a point with no colour to draw. */
function keyerOf(c: Coloring, n: number): Keyer {
  const base = c.kind === "none" && c.color !== undefined ? parseColor(c.color) : parseColor("#b3b3b3");
  const baseRgb = (base[0] * 256 + base[1]) * 256 + base[2];
  if (c.kind === "none") return (_i, sel) => pack(baseRgb, 255, sel);
  if (c.kind === "cat") {
    check("codes", n, c.codes.length);
    const pal = new Uint8Array(c.colors.length * 4);
    c.colors.forEach((hex, k) => pal.set(parseColor(hex), k * 4));
    for (const k of c.hidden ?? []) if (k * 4 + 3 < pal.length) pal[k * 4 + 3] = 0;
    const codes = c.codes;
    return (i, sel) => {
      const k = (codes[i] as number) * 4;
      const a = pal[k + 3];
      if (a === undefined || a === 0) return -1;
      return pack(((pal[k] as number) * 256 + (pal[k + 1] as number)) * 256 + (pal[k + 2] as number), a, sel);
    };
  }
  if (c.kind === "num") {
    check("values", n, c.values.length);
    const ramp = rampBytes(typeof c.ramp === "string" ? RAMPS[c.ramp] : c.ramp);
    const values = c.values;
    const span = Math.max(c.max - c.min, 1e-30);
    return (i, sel) => {
      const v = values[i] as number;
      if (Number.isNaN(v)) return pack(baseRgb, 255, sel);
      const k = Math.round(Math.min(1, Math.max(0, (v - c.min) / span)) * 255) * 4;
      return pack(((ramp[k] as number) * 256 + (ramp[k + 1] as number)) * 256 + (ramp[k + 2] as number), 255, sel);
    };
  }
  const [v0, v1, v2] = c.values;
  for (const v of c.values) check("values", n, v.length);
  const m0 = Math.max(c.max[0], 1e-30);
  const m1 = Math.max(c.max[1], 1e-30);
  const m2 = Math.max(c.max[2], 1e-30);
  const byte = (v: number, m: number): number => Math.round(Math.min(1, Math.max(0, v / m)) * 255);
  return (i, sel) => {
    const a = v0[i] as number;
    const b = v1[i] as number;
    const d = v2[i] as number;
    if (Number.isNaN(a) || Number.isNaN(b) || Number.isNaN(d)) return pack(baseRgb, 255, sel);
    return pack((byte(a, m0) * 256 + byte(b, m1)) * 256 + byte(d, m2), 255, sel);
  };
}

const rgbaText = (rgb: number, alpha: number): string => `rgba(${Math.floor(rgb / 65536)},${Math.floor(rgb / 256) % 256},${rgb % 256},${alpha.toFixed(3)})`;

/**
 * Draws the points of `spec` in `space` over the clip and the transform the caller has set (CSS pixels, from the top left
 * of the canvas). At most `cap` points are drawn: of the ones to be drawn, those that come first in the fixed random order.
 */
export function drawPoints(g: Ctx, spec: PanelSpec, space: PointSpace, dpr: number, cap: number): PointsResult {
  const { n, flags } = space;
  const rank = typeof space.rank === "function" ? space.rank() : space.rank;
  check("rank", n, rank.length);
  const camera = spec.camera;
  if (space.sizes !== undefined) check("sizes", n, space.sizes.length);
  const keyOf = keyerOf(spec.coloring, n);
  const dim = spec.dimUnselected === true ? 0.2 : 1;
  const shareN = spec.share * n;
  const total = space.order === null ? n : space.order.length;
  if (drawn.length < total) {
    drawn = new Uint32Array(total);
    styles = new Float64Array(total);
  }
  let m = 0;
  for (let k = 0; k < total; k++) {
    const i = space.order === null ? k : (space.order[k] as number);
    const flag = flags[i] as number;
    if ((flag & FLAG_HIDDEN) !== 0 || (rank[i] as number) >= shareN) continue;
    const key = keyOf(i, (flag & FLAG_SELECTED) === 0 ? 0 : 1);
    if (key < 0) continue;
    drawn[m] = i;
    styles[m] = key;
    m++;
  }
  const of = m;
  if (m > cap) m = cut(m, n, cap, rank);

  const morph = space.xy2 !== undefined && space.sphere === null;
  if (morph) check("xy2", n * 2, (space.xy2 as Float32Array).length);
  const mix = Math.min(1, Math.max(0, spec.mix ?? 0));
  const rect = spec.rect;
  const ox = rect.x + rect.width / 2;
  const oy = rect.y + rect.height / 2;
  const view = camera.kind === "2d" ? axes2d(camera, space.bounds, rect, space.yDown) : null;
  const rot = camera.kind === "3d" ? rotation3(camera.yaw, camera.pitch) : null;
  const s3 = camera.kind === "3d" && space.sphere !== null ? scale3(space.sphere, rect, camera.zoom) : 0;
  const radius = space.sphere?.radius ?? 1;
  const minSize = 1 / dpr;
  const opacity = spec.opacity;

  const text = new Map<number, string>();
  const fillOf = (key: number): string => {
    let t = text.get(key);
    if (t === undefined) {
      const sel = key % 2;
      t = rgbaText(Math.floor(key / 512), (Math.floor(key / 2) % 256) / 255 * (sel === 1 ? 1 : dim) * opacity);
      text.set(key, t);
    }
    return t;
  };
  const alphaOf = (key: number): number => ((Math.floor(key / 2) % 256) / 255) * (key % 2 === 1 ? 1 : dim) * opacity;
  const rim = spec.rim === undefined ? null : { rgb: parseColor(spec.rim.color), width: spec.rim.width };
  const border = spec.border === true;

  let run = -1;
  let fill: Path2D | null = null;
  let edge: Path2D | null = null;
  let ring: Path2D | null = null;
  const end = (): void => {
    if (fill === null) return;
    g.fillStyle = fillOf(run);
    g.fill(fill);
    if (edge !== null) {
      g.strokeStyle = `rgba(90,90,90,${(BORDER_MIX * alphaOf(run)).toFixed(3)})`;
      g.lineWidth = BORDER_PX;
      g.stroke(edge);
    }
    if (ring !== null && rim !== null) {
      g.strokeStyle = rgbaText((rim.rgb[0] * 256 + rim.rgb[1]) * 256 + rim.rgb[2], (rim.rgb[3] / 255) * alphaOf(run));
      g.lineWidth = rim.width;
      g.stroke(ring);
    }
    fill = null;
    edge = null;
    ring = null;
  };

  const left = rect.x;
  const right = rect.x + rect.width;
  const top = rect.y;
  const bottom = rect.y + rect.height;
  for (let j = 0; j < m; j++) {
    const i = drawn[j] as number;
    let px: number;
    let py: number;
    let scale = 1;
    if (rot !== null && camera.kind === "3d") {
      const dx = (space.xy[i * 2] as number) - camera.target[0];
      const dy = (space.xy[i * 2 + 1] as number) - camera.target[1];
      const dz = ((space.z as Float32Array)[i] as number) - camera.target[2];
      px = ox + s3 * ((rot[0] as number) * dx + (rot[1] as number) * dy + (rot[2] as number) * dz);
      py = oy - s3 * ((rot[3] as number) * dx + (rot[4] as number) * dy + (rot[5] as number) * dz);
      const w = ((rot[6] as number) * dx + (rot[7] as number) * dy + (rot[8] as number) * dz) / radius;
      scale = 1 + DEPTH_SIZE * Math.min(1, Math.max(-1, w));
    } else if (view !== null && camera.kind === "2d") {
      let x = space.xy[i * 2] as number;
      let y = space.xy[i * 2 + 1] as number;
      if (morph) {
        const x2 = (space.xy2 as Float32Array)[i * 2] as number;
        const y2 = (space.xy2 as Float32Array)[i * 2 + 1] as number;
        x += (x2 - x) * mix;
        y += (y2 - y) * mix;
      }
      const dx = x - camera.cx;
      const dy = y - camera.cy;
      px = ox + view.ux * dx + view.uy * dy;
      py = oy - (view.vx * dx + view.vy * dy);
    } else {
      continue;
    }
    const diameter = (space.sizes === undefined ? Math.max(spec.size, minSize) : spec.size * (space.sizes[i] as number)) * scale;
    const r = (diameter / 2) * SOFT_EDGE;
    if (px + r < left || px - r > right || py + r < top || py - r > bottom) continue;
    const key = styles[j] as number;
    // points that are not opaque add up where they overlap, which one path would not do
    const opaque = Math.floor(key / 2) % 256 === 255 && (key % 2 === 1 || dim === 1) && opacity >= 0.999;
    if (key !== run || !opaque) end();
    run = key;
    if (fill === null) {
      fill = new Path2D();
      if (border) edge = new Path2D();
      if (rim !== null) ring = new Path2D();
    }
    fill.moveTo(px + r, py);
    fill.arc(px, py, r, 0, TAU);
    if (edge !== null) {
      const re = Math.max(0.1, r - BORDER_PX / 2);
      edge.moveTo(px + re, py);
      edge.arc(px, py, re, 0, TAU);
    }
    if (ring !== null && rim !== null) {
      const rr = Math.max(0.1, r - rim.width / 2);
      ring.moveTo(px + rr, py);
      ring.arc(px, py, rr, 0, TAU);
    }
    if (!opaque) end();
  }
  end();
  return { drawn: m, of };
}

/** Keeps the `cap` first of the points collected in `drawn` by the fixed random order (`rank`), in their own order. */
function cut(m: number, n: number, cap: number, rank: Uint32Array): number {
  const present = new Uint8Array(n);
  for (let j = 0; j < m; j++) present[rank[drawn[j] as number] as number] = 1;
  let seen = 0;
  let below = n;
  for (let r = 0; r < n; r++) {
    if (present[r] === 1 && ++seen === cap) {
      below = r + 1;
      break;
    }
  }
  let keep = 0;
  for (let j = 0; j < m; j++) {
    const i = drawn[j] as number;
    if ((rank[i] as number) >= below) continue;
    drawn[keep] = i;
    styles[keep] = styles[j] as number;
    keep++;
  }
  return keep;
}
