// From a camera to the matrix the shader uses (spec 8.4). The numbers come from
// the state module's camera functions, the same ones the picking uses.
import { axes2d, scale3 } from "@cnx/state";
import type { Bounds, Camera2D, Camera3D, Size, Sphere } from "@cnx/state";

export { FIT_MARGIN, fitCamera, fitScale } from "@cnx/state";
export type { Bounds, Size } from "@cnx/state";

export interface Rect extends Size {
  /** CSS pixels from the top left of the canvas. */
  x: number;
  y: number;
}

export interface View {
  /** Column-major 3x3, as `uniformMatrix3fv` wants it: offsets to clip space. */
  matrix: Float32Array;
  /** Pixels (CSS) for one unit of data coordinates. */
  scale: number;
}

export function viewMatrix(camera: Camera2D, bounds: Bounds, size: Size, yDown: boolean): View {
  const a = axes2d(camera, bounds, size, yDown);
  const hw = size.width / 2;
  const hh = size.height / 2;
  const m = new Float32Array(9);
  m[0] = a.ux / hw;
  m[1] = a.vx / hh;
  m[3] = a.uy / hw;
  m[4] = a.vy / hh;
  m[6] = -(a.ux * camera.cx + a.uy * camera.cy) / hw;
  m[7] = -(a.vx * camera.cx + a.vy * camera.cy) / hh;
  m[8] = 1;
  return { matrix: m, scale: a.s };
}

/** For a 3D space the shader first turns the data offset, so this only scales the view offset to clip space. */
export function viewMatrix3(camera: Camera3D, sphere: Sphere, size: Size): View {
  const s = scale3(sphere, size, camera.zoom);
  const m = new Float32Array(9);
  m[0] = s / (size.width / 2);
  m[4] = s / (size.height / 2);
  m[8] = 1;
  return { matrix: m, scale: s };
}

/** Where a data point lands in the panel, in CSS pixels from its top left (2D). */
export function toPanelPixel(view: View, size: Size, x: number, y: number): [number, number] {
  const m = view.matrix;
  const cx = (m[0] as number) * x + (m[3] as number) * y + (m[6] as number);
  const cy = (m[1] as number) * x + (m[4] as number) * y + (m[7] as number);
  return [((cx + 1) / 2) * size.width, ((1 - cy) / 2) * size.height];
}
