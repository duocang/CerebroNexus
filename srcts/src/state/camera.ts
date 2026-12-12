// The cameras as pure functions (spec 8.4): where a point lands in a panel,
// and the changes a drag, a wheel turn or a pinch makes. The renderer draws
// with the same numbers (`axes2d`, `rotation3`), so what the user points at is
// what is drawn.
import { StateError } from "./types";
import type { Camera, Camera2D, Camera3D } from "./types";

/** `[[xmin, xmax], [ymin, ymax]]` of the points of a space. */
export type Bounds = readonly [readonly [number, number], readonly [number, number]];

export interface Size {
  width: number;
  height: number;
}

/** Share of the panel left empty around the bounds at zoom 1. */
export const FIT_MARGIN = 0.05;
export const ZOOM_MIN = 0.1;
export const ZOOM_MAX = 1e5;

const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** Pixels per data unit at zoom 1: the bounds fill the panel but for the margin. */
export function fitScale(bounds: Bounds, size: Size): number {
  const w = Math.max(bounds[0][1] - bounds[0][0], Number.EPSILON);
  const h = Math.max(bounds[1][1] - bounds[1][0], Number.EPSILON);
  return Math.min(size.width / w, size.height / h) * (1 - 2 * FIT_MARGIN);
}

/** The camera that shows all of `bounds`. */
export function fitCamera(bounds: Bounds): Camera2D {
  return {
    kind: "2d",
    cx: (bounds[0][0] + bounds[0][1]) / 2,
    cy: (bounds[1][0] + bounds[1][1]) / 2,
    zoom: 1,
    rotation_degrees: 0,
    flip_x: false,
    flip_y: false,
  };
}

/**
 * The 2x2 part of data -> pixels, y up on the screen: with `dx = x - cx`,
 * `dy = y - cy`, the pixel offset from the panel centre is
 * `u = ux*dx + uy*dy` to the right and `v = vx*dx + vy*dy` upwards.
 */
export interface Axes {
  s: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
}

export function axesFor(camera: Camera2D, scale: number, yDown: boolean): Axes {
  const s = scale * camera.zoom;
  const fx = camera.flip_x ? -1 : 1;
  const fy = (camera.flip_y ? -1 : 1) * (yDown ? -1 : 1);
  const th = (camera.rotation_degrees * Math.PI) / 180;
  const c = Math.cos(th);
  const sn = Math.sin(th);
  return { s, ux: s * fx * c, uy: -s * fy * sn, vx: s * fx * sn, vy: s * fy * c };
}

export function axes2d(camera: Camera2D, bounds: Bounds, size: Size, yDown: boolean): Axes {
  return axesFor(camera, fitScale(bounds, size), yDown);
}

/** Where a data point lands in the panel, in CSS pixels from its top left. */
export function dataToPanel(camera: Camera2D, bounds: Bounds, size: Size, yDown: boolean, x: number, y: number): [number, number] {
  const a = axes2d(camera, bounds, size, yDown);
  const dx = x - camera.cx;
  const dy = y - camera.cy;
  return [size.width / 2 + a.ux * dx + a.uy * dy, size.height / 2 - (a.vx * dx + a.vy * dy)];
}

function offsetToData(a: Axes, u: number, v: number): [number, number] {
  const det = a.ux * a.vy - a.uy * a.vx;
  return [(a.vy * u - a.uy * v) / det, (-a.vx * u + a.ux * v) / det];
}

/** The data point under a panel pixel. */
export function panelToData(camera: Camera2D, bounds: Bounds, size: Size, yDown: boolean, px: number, py: number): [number, number] {
  const a = axes2d(camera, bounds, size, yDown);
  const [dx, dy] = offsetToData(a, px - size.width / 2, size.height / 2 - py);
  return [camera.cx + dx, camera.cy + dy];
}

/** Drag the picture by `(dxPx, dyPx)` screen pixels (y down). */
export function panBy(camera: Camera2D, bounds: Bounds, size: Size, yDown: boolean, dxPx: number, dyPx: number): Camera2D {
  const a = axes2d(camera, bounds, size, yDown);
  const [dx, dy] = offsetToData(a, dxPx, -dyPx);
  return { ...camera, cx: camera.cx - dx, cy: camera.cy - dy };
}

/** Zoom by `factor` and keep the data point under the pixel `(px, py)` where it is. */
export function zoomAt(camera: Camera2D, bounds: Bounds, size: Size, yDown: boolean, px: number, py: number, factor: number): Camera2D {
  const zoom = clampZoom(camera.zoom * factor);
  const [x, y] = panelToData(camera, bounds, size, yDown, px, py);
  const next = { ...camera, zoom };
  const a = axes2d(next, bounds, size, yDown);
  const [dx, dy] = offsetToData(a, px - size.width / 2, size.height / 2 - py);
  return { ...next, cx: x - dx, cy: y - dy };
}

/** Turn the picture by `degrees`, about the panel centre, normalised to [0, 360). */
export function rotateBy(camera: Camera2D, degrees: number): Camera2D {
  return { ...camera, rotation_degrees: (((camera.rotation_degrees + degrees) % 360) + 360) % 360 };
}

// ---- three dimensions: orthographic, orbiting about a target ----------------

/** The ball that holds all points; the 3D fit makes it fill the panel whatever the angle. */
export interface Sphere {
  center: [number, number, number];
  radius: number;
}

export function sphereOf(xy: Float32Array, z: Float32Array): Sphere {
  const n = z.length;
  if (n === 0) return { center: [0, 0, 0], radius: 1 };
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    const p = [xy[i * 2] as number, xy[i * 2 + 1] as number, z[i] as number];
    for (let k = 0; k < 3; k++) {
      if (p[k]! < lo[k]!) lo[k] = p[k]!;
      if (p[k]! > hi[k]!) hi[k] = p[k]!;
    }
  }
  const center: [number, number, number] = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2];
  const radius = Math.hypot(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!) / 2;
  return { center, radius: radius > 0 ? radius : 1 };
}

export function defaultCamera3dFor(sphere: Sphere): Camera3D {
  return { kind: "3d", yaw: 0, pitch: 0, zoom: 1, target: [...sphere.center] };
}

/** Row-major 3x3 turning data offsets into view offsets: yaw about the vertical axis, then pitch about the horizontal one. */
export function rotation3(yaw: number, pitch: number): number[] {
  const cy = Math.cos((yaw * Math.PI) / 180);
  const sy = Math.sin((yaw * Math.PI) / 180);
  const cx = Math.cos((pitch * Math.PI) / 180);
  const sx = Math.sin((pitch * Math.PI) / 180);
  return [cy, 0, sy, sx * sy, cx, -sx * cy, -sy * cx, sx, cy * cx];
}

/** Pixels per data unit of a 3D view: the sphere fills the panel at zoom 1. */
export function scale3(sphere: Sphere, size: Size, zoom: number): number {
  return (Math.min(size.width, size.height) * (1 - 2 * FIT_MARGIN) * zoom) / (2 * sphere.radius);
}

export const PITCH_LIMIT = 90;
export const ORBIT_DEGREES_PER_PIXEL = 0.5;

/** Turn the cloud by a drag of `(dxPx, dyPx)` screen pixels (y down). */
export function orbit(camera: Camera3D, dxPx: number, dyPx: number): Camera3D {
  const pitch = Math.min(PITCH_LIMIT, Math.max(-PITCH_LIMIT, camera.pitch + dyPx * ORBIT_DEGREES_PER_PIXEL));
  return { ...camera, yaw: camera.yaw + dxPx * ORBIT_DEGREES_PER_PIXEL, pitch };
}

function viewOffsetToData(camera: Camera3D, u: number, v: number): [number, number, number] {
  const r = rotation3(camera.yaw, camera.pitch);
  // the transpose of a rotation is its inverse; the view offset is (u, v, 0)
  return [(r[0] as number) * u + (r[3] as number) * v, (r[1] as number) * u + (r[4] as number) * v, (r[2] as number) * u + (r[5] as number) * v];
}

/** Drag the cloud by `(dxPx, dyPx)` screen pixels: the target moves the other way, in the screen plane. */
export function pan3(camera: Camera3D, sphere: Sphere, size: Size, dxPx: number, dyPx: number): Camera3D {
  const s = scale3(sphere, size, camera.zoom);
  const d = viewOffsetToData(camera, dxPx / s, -dyPx / s);
  return { ...camera, target: [camera.target[0] - d[0], camera.target[1] - d[1], camera.target[2] - d[2]] };
}

/** Zoom by `factor`, keeping the point of the screen plane under the pixel where it is. */
export function zoomAt3(camera: Camera3D, sphere: Sphere, size: Size, px: number, py: number, factor: number): Camera3D {
  const zoom = clampZoom(camera.zoom * factor);
  const u = px - size.width / 2;
  const v = size.height / 2 - py;
  const before = scale3(sphere, size, camera.zoom);
  const after = scale3(sphere, size, zoom);
  const d = viewOffsetToData(camera, u * (1 / before - 1 / after), v * (1 / before - 1 / after));
  return { ...camera, zoom, target: [camera.target[0] + d[0], camera.target[1] + d[1], camera.target[2] + d[2]] };
}

/** Where a 3D point lands, in CSS pixels from the panel's top left, and how far it is towards the viewer (-1 far .. 1 near). */
export function project3(camera: Camera3D, sphere: Sphere, size: Size, x: number, y: number, z: number): { px: number; py: number; depth: number } {
  const r = rotation3(camera.yaw, camera.pitch);
  const dx = x - camera.target[0];
  const dy = y - camera.target[1];
  const dz = z - camera.target[2];
  const s = scale3(sphere, size, camera.zoom);
  const u = (r[0] as number) * dx + (r[1] as number) * dy + (r[2] as number) * dz;
  const v = (r[3] as number) * dx + (r[4] as number) * dy + (r[5] as number) * dz;
  const w = (r[6] as number) * dx + (r[7] as number) * dy + (r[8] as number) * dz;
  return { px: size.width / 2 + s * u, py: size.height / 2 - s * v, depth: w / sphere.radius };
}

/** Screen positions of every point, two numbers each, for the picking that runs in a worker. */
export function projectAll(camera: Camera, size: Size, xy: Float32Array, z: Float32Array | null, bounds: Bounds, sphere: Sphere | null, yDown: boolean): Float32Array {
  const n = xy.length / 2;
  const out = new Float32Array(n * 2);
  if (camera.kind === "2d") {
    const a = axes2d(camera, bounds, size, yDown);
    const hw = size.width / 2;
    const hh = size.height / 2;
    for (let i = 0; i < n; i++) {
      const dx = (xy[i * 2] as number) - camera.cx;
      const dy = (xy[i * 2 + 1] as number) - camera.cy;
      out[i * 2] = hw + a.ux * dx + a.uy * dy;
      out[i * 2 + 1] = hh - (a.vx * dx + a.vy * dy);
    }
    return out;
  }
  if (z === null || sphere === null) throw new StateError("a 3D camera needs the z values and the sphere of the space");
  const r = rotation3(camera.yaw, camera.pitch);
  const s = scale3(sphere, size, camera.zoom);
  const hw = size.width / 2;
  const hh = size.height / 2;
  for (let i = 0; i < n; i++) {
    const dx = (xy[i * 2] as number) - camera.target[0];
    const dy = (xy[i * 2 + 1] as number) - camera.target[1];
    const dz = (z[i] as number) - camera.target[2];
    out[i * 2] = hw + s * ((r[0] as number) * dx + (r[1] as number) * dy + (r[2] as number) * dz);
    out[i * 2 + 1] = hh - s * ((r[3] as number) * dx + (r[4] as number) * dy + (r[5] as number) * dz);
  }
  return out;
}
