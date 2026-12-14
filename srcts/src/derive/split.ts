// The split divider of a tiled picture (VIV-15, VIV-205, spec 8.4): where the line is on the screen, whether a pointer
// is on it, and where a drag puts it. The divider is a share of the picture's width (`SplitView.x`); the renderer draws
// it as a vertical line on the screen through the picture's point `(x, height / 2)` (`render/tilesplit.ts`), so the
// numbers here use the same point. Everything is in CSS pixels from the panel's top left.
import { clampSplit, dataToPanel } from "@cnx/state";
import type { PicturePlace } from "./readout";

/** How far from the line a pointer still takes hold of it, each side, in CSS pixels (the old Viewer's 9). */
export const SPLIT_GRIP = 9;
/** How close the knob keeps to the panel's top and bottom edges. */
export const SPLIT_KNOB_EDGE = 14;

/** The line on the screen: `x`, and the knob's `y` (the picture's middle, kept inside the panel). */
export interface SplitLine {
  x: number;
  y: number;
  /** The panel's height: the line runs from 0 to it. */
  height: number;
}

/** Where a place along the picture's middle row lands in the panel. */
function onMiddle(place: PicturePlace, share: number): [number, number] {
  const [a, b, c, d, e, f] = place.matrix;
  const px = share * place.width;
  const py = place.height / 2;
  return dataToPanel(place.camera, place.bounds, place.rect, place.yDown, a * px + c * py + e, b * px + d * py + f);
}

/** The line for a divider at `share` of the picture's width. */
export function splitLine(place: PicturePlace, share: number): SplitLine {
  const [x, y] = onMiddle(place, share);
  const edge = Math.min(SPLIT_KNOB_EDGE, place.rect.height / 2);
  return { x, y: Math.min(place.rect.height - edge, Math.max(edge, y)), height: place.rect.height };
}

/** Whether a pointer at panel `px` is near enough to the line to take hold of it. */
export const onSplit = (line: Pick<SplitLine, "x">, px: number): boolean => Math.abs(px - line.x) <= SPLIT_GRIP;

/**
 * The share of the picture's width that puts the line under panel `px`, kept between the divider's limits; `null` when
 * the picture's middle row runs up and down the screen (turned a quarter), where no place along it is further left.
 */
export function splitFromPointer(place: PicturePlace, px: number): number | null {
  const [x0] = onMiddle(place, 0);
  const [x1] = onMiddle(place, 1);
  const run = x1 - x0;
  if (!(Math.abs(run) > 1e-9) || !Number.isFinite(run)) return null;
  return clampSplit((px - x0) / run);
}

/** The divider's place in level 0's pixels along x (`TileLayer.split.x`). */
export const splitPixel = (share: number, width: number): number => share * width;
