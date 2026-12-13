// How a panel of the Spatial page looks, section by section: where its camera starts, how large its points are, how
// wide its first picture is on the screen, and the groups that its legend counts.
import { legendCounts } from "@cnx/derive";
import { fitCamera } from "@cnx/state";
import type { Camera2D, ViewState } from "@cnx/state";
import type { LegendItem } from "@cnx/ui";
import type { GroupData } from "../projection/data";
import type { SectionData } from "./data";

/** The smallest a point is drawn when the size follows the zoom, in CSS pixels. */
export const MIN_POINT = 2;

/** The view of a whole section, turned and flipped as the author preset (SPT-001). */
export function homeCamera(sec: SectionData): Camera2D {
  const p = sec.presets;
  return { ...fitCamera(sec.bounds), rotation_degrees: p?.rotation_degrees ?? 0, flip_x: p?.flip_x ?? false, flip_y: p?.flip_y ?? false };
}

/**
 * The diameter of a point in CSS pixels. A panel that does not scale its points with the zoom (`fixedSize`), or the
 * page without "Auto point size", draws `base` (the size the data set gives for a point) times the page's factor;
 * otherwise the size follows the data set's suggestion for the section, at the panel's `scale` (pixels per unit).
 */
export function pointDiameter(sec: SectionData, scale: number, base: number, factor: number, auto: boolean): number {
  return sec.fixedSize !== undefined || !auto ? (sec.fixedSize ?? base) * factor : Math.max(MIN_POINT, sec.pointSize * scale * factor);
}

/** How many screen pixels the first level of the section's first picture spans at `scale` (pixels per unit). */
export function pictureSpan(sec: SectionData, scale: number): number {
  const first = sec.images[0];
  return first === undefined ? 0 : first.levels[0].width * Math.hypot(first.affine[0], first.affine[1]) * scale * (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1);
}

/** The hidden levels that count now: those of the column the points are coloured by (CT-12). */
export function activeHidden(s: ViewState): Record<string, number[]> {
  const colorBy = s.panels[0]?.colorBy;
  if (colorBy === undefined || colorBy.kind !== "meta") return {};
  const levels = s.hidden[colorBy.column];
  return levels === undefined ? {} : { [colorBy.column]: levels };
}

/** The rows of the legend: each level of the colour column, with its colour and the cells shown. */
export function legendOf(group: GroupData | undefined, shown: Uint8Array, hidden: readonly number[]): LegendItem[] {
  if (group === undefined) return [];
  return Array.from(legendCounts(group.column, shown), (count, i) => ({ label: group.levels[i] as string, color: group.colors[i] as string, count, hidden: hidden.includes(i) }));
}
