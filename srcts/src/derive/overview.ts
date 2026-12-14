// The overview of a picture (VIV-15, VIV-204, spec 8.4): a small panel that shows the whole picture with a frame for the
// part the main panel shows. The small panel is turned as the main one is (the same rotation and flip), so the picture
// has the same direction in both and the frame is a rectangle with the main panel's shape; it is zoomed to fit. A click
// or a drag on it puts the main panel's centre at that place of the picture. Everything is in CSS pixels, from the top
// left of the panel it is said about; the data are the section's coordinates.
import { axesFor, dataToPanel, fitScale, FIT_MARGIN, panelToData } from "@cnx/state";
import type { Camera2D, Size } from "@cnx/state";
import type { Affine } from "./placement";
import type { PicturePlace } from "./readout";

/** The overview's longer side in CSS pixels, and on a narrow panel (the old Viewer's 132 and 96). */
export const OVERVIEW_BOX = 132;
export const OVERVIEW_BOX_NARROW = 96;
/** The shorter side is not made smaller than this. */
export const OVERVIEW_MIN = 40;
/** The overview's distance from the main panel's right and bottom edges. */
export const OVERVIEW_INSET = 10;

/** The overview as a panel: its size and the camera that shows the whole picture in it; it has the main panel's space and bounds. */
export interface OverviewPlace {
  rect: Size;
  camera: Camera2D;
}

type Corner = readonly [number, number];

/** The picture's four corners in the section's coordinates. */
function corners(place: Pick<PicturePlace, "matrix" | "width" | "height">): Corner[] {
  const [a, b, c, d, e, f] = place.matrix;
  const at = (x: number, y: number): Corner => [a * x + c * y + e, b * x + d * y + f];
  return [at(0, 0), at(place.width, 0), at(0, place.height), at(place.width, place.height)];
}

/** The picture's middle in the section's coordinates. */
function middle(matrix: Affine, width: number, height: number): Corner {
  const [a, b, c, d, e, f] = matrix;
  return [a * (width / 2) + c * (height / 2) + e, b * (width / 2) + d * (height / 2) + f];
}

/** Whether every corner of the picture is inside the main panel: nothing of it is out of view, so an overview shows nothing more. */
export function pictureInView(place: PicturePlace): boolean {
  return corners(place).every(([x, y]) => {
    const [px, py] = dataToPanel(place.camera, place.bounds, place.rect, place.yDown, x, y);
    return px >= -0.5 && py >= -0.5 && px <= place.rect.width + 0.5 && py <= place.rect.height + 0.5;
  });
}

/**
 * The overview of a picture for the camera the main panel has, or `null` when the picture cannot be laid out (its
 * matrix flattens it). `box` is the longer side; the shorter follows the picture's shape as the main camera turns it.
 */
export function overviewOf(place: PicturePlace, box = OVERVIEW_BOX): OverviewPlace | null {
  const [mx, my] = middle(place.matrix, place.width, place.height);
  // the corners' offsets on the screen at one pixel for one unit, rotation and flip included
  const axes = axesFor({ ...place.camera, zoom: 1 }, 1, place.yDown);
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const [x, y] of corners(place)) {
    const dx = x - mx;
    const dy = y - my;
    const u = axes.ux * dx + axes.uy * dy;
    const v = axes.vx * dx + axes.vy * dy;
    u0 = Math.min(u0, u);
    u1 = Math.max(u1, u);
    v0 = Math.min(v0, v);
    v1 = Math.max(v1, v);
  }
  const wide = u1 - u0;
  const high = v1 - v0;
  if (!(wide > 0) || !(high > 0) || !Number.isFinite(wide) || !Number.isFinite(high)) return null;
  const aspect = wide / high;
  const rect: Size = aspect >= 1 ? { width: box, height: Math.max(OVERVIEW_MIN, Math.round(box / aspect)) } : { width: Math.max(OVERVIEW_MIN, Math.round(box * aspect)), height: box };
  const scale = Math.min(rect.width / wide, rect.height / high) * (1 - 2 * FIT_MARGIN);
  const zoom = scale / fitScale(place.bounds, rect);
  return { rect, camera: { ...place.camera, cx: mx, cy: my, zoom } };
}

/** The main panel's view as a quadrilateral in the overview's pixels (a rectangle, the two being turned alike); it may reach past the overview's edge. */
export function overviewFrame(place: PicturePlace, ov: OverviewPlace): [number, number][] {
  const { width, height } = place.rect;
  return ([[0, 0], [width, 0], [width, height], [0, height]] as const).map(([px, py]) => {
    const [x, y] = panelToData(place.camera, place.bounds, place.rect, place.yDown, px, py);
    return dataToPanel(ov.camera, place.bounds, ov.rect, place.yDown, x, y);
  });
}

/**
 * The main panel's camera moved so that its centre is at the place of the picture under the overview's pixel
 * `(px, py)`; a place outside the picture goes to the nearest place inside it. `null` when the picture's matrix cannot be undone.
 */
export function overviewTarget(place: PicturePlace, ov: OverviewPlace, px: number, py: number): Camera2D | null {
  const [x, y] = panelToData(ov.camera, place.bounds, ov.rect, place.yDown, px, py);
  const [a, b, c, d, e, f] = place.matrix;
  const det = a * d - b * c;
  if (!(Math.abs(det) > 0) || !Number.isFinite(det)) return null;
  const ix = Math.min(place.width, Math.max(0, (d * (x - e) - c * (y - f)) / det));
  const iy = Math.min(place.height, Math.max(0, (-b * (x - e) + a * (y - f)) / det));
  return { ...place.camera, cx: a * ix + c * iy + e, cy: b * ix + d * iy + f };
}

/** The overview's place in the panel it belongs to (CSS pixels from the canvas's top left), where its box sits in the lower right corner. */
export function overviewRect(main: { x: number; y: number; width: number; height: number }, ov: OverviewPlace): { x: number; y: number; width: number; height: number } {
  return { x: main.x + main.width - OVERVIEW_INSET - ov.rect.width, y: main.y + main.height - OVERVIEW_INSET - ov.rect.height, width: ov.rect.width, height: ov.rect.height };
}
