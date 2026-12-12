// From a camera to the matrix the shader uses (spec 8.4). A section has y
// pointing down on the screen, a projection has y pointing up; the camera
// zoom 1 fits the bounds into the panel.
import type { Camera2D } from "@cnx/state";

export interface Rect {
  /** CSS pixels from the top left of the canvas. */
  x: number;
  y: number;
  width: number;
  height: number;
}

/** `[[xmin, xmax], [ymin, ymax]]` of the points of a space. */
export type Bounds = readonly [readonly [number, number], readonly [number, number]];

/** Share of the panel left empty around the bounds at zoom 1. */
export const FIT_MARGIN = 0.05;

export interface View {
  /** Column-major 3x3, as `uniformMatrix3fv` wants it: data coordinates to clip space. */
  matrix: Float32Array;
  /** Pixels (CSS) for one unit of data coordinates. */
  scale: number;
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

export function fitScale(bounds: Bounds, rect: Pick<Rect, "width" | "height">): number {
  const w = Math.max(bounds[0][1] - bounds[0][0], Number.EPSILON);
  const h = Math.max(bounds[1][1] - bounds[1][0], Number.EPSILON);
  return Math.min(rect.width / w, rect.height / h) * (1 - 2 * FIT_MARGIN);
}

export function viewMatrix(
  camera: Camera2D,
  bounds: Bounds,
  rect: Pick<Rect, "width" | "height">,
  yDown: boolean,
): View {
  const s = fitScale(bounds, rect) * camera.zoom;
  const fx = camera.flip_x ? -1 : 1;
  const fy = (camera.flip_y ? -1 : 1) * (yDown ? -1 : 1);
  const th = (camera.rotation_degrees * Math.PI) / 180;
  const c = Math.cos(th);
  const sn = Math.sin(th);
  // pixel vector (u, v), y up: u = s*fx*(x - cx), v = s*fy*(y - cy), then turned by th
  const ux = s * fx * c;
  const uy = -s * fy * sn;
  const vx = s * fx * sn;
  const vy = s * fy * c;
  const hw = rect.width / 2;
  const hh = rect.height / 2;
  const m = new Float32Array(9);
  m[0] = ux / hw;
  m[1] = vx / hh;
  m[2] = 0;
  m[3] = uy / hw;
  m[4] = vy / hh;
  m[5] = 0;
  m[6] = -(ux * camera.cx + uy * camera.cy) / hw;
  m[7] = -(vx * camera.cx + vy * camera.cy) / hh;
  m[8] = 1;
  return { matrix: m, scale: s };
}

/** Where a data point lands in the panel, in CSS pixels from its top left. */
export function toPanelPixel(view: View, rect: Pick<Rect, "width" | "height">, x: number, y: number): [number, number] {
  const m = view.matrix;
  const cx = (m[0] as number) * x + (m[3] as number) * y + (m[6] as number);
  const cy = (m[1] as number) * x + (m[4] as number) * y + (m[7] as number);
  return [((cx + 1) / 2) * rect.width, ((1 - cy) / 2) * rect.height];
}
