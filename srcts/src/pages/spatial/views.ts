// The views of a section (SPT-007 to SPT-009, SPT-014): a panel may show a part of a section (the cells of one
// sample, of one ROI, of one level of a column the panel is split by), and a section may be drawn once for each
// channel of an RGB colouring. A view is named by a key built from what it keeps, so the same choice has the same
// key and a panel, a space of the renderer and a picture choice can all be found by it.
import type { Bounds } from "@cnx/state";
import { isRgbImage } from "./data";
import type { Picture, SectionData } from "./data";

/** What a view of a section keeps: all of it, or the cells of a sample, of a ROI, of a level of the split column. */
export interface ViewDef {
  key: string;
  section: string;
  /** Level code of the sample column, or `null` for every sample. */
  sample: number | null;
  /** Level code of the ROI column, or `null` for every ROI. */
  roi: number | null;
  split: { column: string; level: number } | null;
  /** The title of the panel, when it has one. */
  label: string | null;
}

/** One panel: a view, and when the RGB channels are apart, the channel it shows. */
export interface PanelDef {
  key: string;
  view: ViewDef;
  channel: 0 | 1 | 2 | null;
  label: string | null;
}

export type Scope = Pick<ViewDef, "section" | "sample" | "roi" | "split">;

export const viewKey = (v: Scope): string => v.section + (v.sample === null ? "" : `~s${v.sample}`) + (v.roi === null ? "" : `~r${v.roi}`) + (v.split === null ? "" : `~x${v.split.level}`);

/** The key a picture choice is kept under: the section, so the list of pictures of a section governs all its views (a sample, a ROI, a split). */
export const pictureKeyOf = (v: Scope): string => v.section;

export const panelKey = (view: string, channel: 0 | 1 | 2 | null): string => (channel === null ? view : `${view}#c${channel}`);

/** The key of the view a panel key belongs to. */
export const viewOfPanel = (key: string): string => {
  const at = key.indexOf("#c");
  return at < 0 ? key : key.slice(0, at);
};

/** The channel a panel key is for, or `null`. */
export const channelOfPanel = (key: string): 0 | 1 | 2 | null => {
  const at = key.indexOf("#c");
  return at < 0 ? null : (Number(key.slice(at + 2)) as 0 | 1 | 2);
};

/** The key of the panel of a projection laid beside the sections (SPT-004). */
export const embeddingKey = (projection: string): string => `@${projection}`;
export const isEmbedding = (key: string): boolean => key.startsWith("@");

/** The sample or ROI levels that have at least one of the cells (`rows`), in the order of the levels. */
export function levelsPresent(codes: ArrayLike<number>, rows: Uint32Array, nLevels: number, keep: ((i: number) => boolean) | null = null): number[] {
  const seen = new Uint8Array(nLevels);
  for (let i = 0; i < rows.length; i++) {
    if (keep !== null && !keep(i)) continue;
    const c = codes[rows[i] as number] as number;
    if (c >= 0 && c < nLevels) seen[c] = 1;
  }
  const out: number[] = [];
  for (let l = 0; l < nLevels; l++) if (seen[l] === 1) out.push(l);
  return out;
}

/** The extent of some points: `[[xmin, xmax], [ymin, ymax]]`. */
export function extentOf(xy: Float32Array, keep: Uint8Array | null = null): Bounds | null {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = 0; i < xy.length / 2; i++) {
    if (keep !== null && keep[i] === 0) continue;
    const x = xy[i * 2] as number;
    const y = xy[i * 2 + 1] as number;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return x0 > x1 ? null : [[x0, x1], [y0, y1]];
}

/**
 * The pictures of a section a ROI panel may show: those the author made for no ROI in particular, and those whose box
 * holds the middle of the ROI's cells. A panel of all the ROIs (`middle` is `null`) shows the pictures made for no ROI
 * in particular (the old Viewer's rule).
 */
export function imagesForRoi<P extends Pick<Picture, "roi">>(images: readonly P[], middle: [number, number] | null): P[] {
  return images.filter((img) => {
    const box = img.roi;
    if (box === null || box === undefined) return true;
    if (middle === null) return false;
    return middle[0] >= box[0] && middle[0] <= box[1] && middle[1] >= box[2] && middle[1] <= box[3];
  });
}

/** An extent a panel can be fitted to: a ROI of one point, or of points on a line, is given some width. */
export function fitted(found: Bounds | null): Bounds | null {
  if (found === null) return null;
  const wide = (a: readonly [number, number]): [number, number] => (a[1] > a[0] ? [a[0], a[1]] : [a[0] - 0.5, a[1] + 0.5]);
  return [wide(found[0]), wide(found[1])];
}

/**
 * The part of a section that a view keeps: the points `keep` marks. The points keep their order, so their cells stay
 * ascending. `bounds` is what the panel is fitted to (the extent of a ROI), or `null` for the section's own.
 */
export function narrow(base: SectionData, def: ViewDef, keep: Uint8Array, bounds: Bounds | null, pictures: Picture[]): SectionData {
  const images = pictures.filter(isRgbImage);
  let m = 0;
  for (let i = 0; i < base.n; i++) if (keep[i] === 1) m++;
  // nothing is left out: the view shares the section's arrays
  if (m === base.n) return { ...base, id: def.key, base: base.base ?? base.id, pictureKey: pictureKeyOf(def), label: def.label, bounds: bounds ?? base.bounds, images, pictures };
  const rows = new Uint32Array(m);
  const xy = new Float32Array(m * 2);
  const rank = new Uint32Array(m);
  let k = 0;
  for (let i = 0; i < base.n; i++) {
    if (keep[i] !== 1) continue;
    rows[k] = base.rows[i] as number;
    xy[k * 2] = base.xy[i * 2] as number;
    xy[k * 2 + 1] = base.xy[i * 2 + 1] as number;
    rank[k] = Math.min(Math.max(0, m - 1), Math.floor(((base.rank[i] as number) * m) / base.n));
    k++;
  }
  return { ...base, id: def.key, base: base.base ?? base.id, pictureKey: pictureKeyOf(def), label: def.label, n: m, rows, xy, rank, bounds: bounds ?? base.bounds, images, pictures };
}
