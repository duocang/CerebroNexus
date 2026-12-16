// What the Spatial page adds to the points of a panel (SPT-016 to SPT-018): the outlines of the groups, the names of the
// groups, the ring round each point, and the light ring on points over a dark picture. The switches are the page's own
// (the Spatial page keeps its appearance apart from the other pages, SPT-019).
import { signal } from "@preact/signals";
import type { OverlayLayer } from "@cnx/render";
import { dataToPanel } from "@cnx/state";
import type { Camera2D, Size } from "@cnx/state";
import type { GroupData } from "../projection/data";
import type { SectionData } from "./data";
import { levelHulls, levelMiddles } from "./hulls";
import type { Hull } from "./hulls";

/** As the old Viewer drew them: a faint fill, a firmer line. */
const FILL_OPACITY = 0.08;
const LINE_OPACITY = 0.7;
const LINE_WIDTH = 1.5;
/** The old Viewer's colour for a ring on every point, and its width in CSS pixels. */
export const BORDER = { color: "#5a5a5a6b", width: 0.7 } as const;
/** Panels narrower than this carry no group names (they would crowd the cells). */
export const MIN_LABEL_PANEL = 260;
const LABEL_MARGIN = 6;
const MAX_LABEL = 18;
/** The size of a group name in CSS pixels when the author gave none. */
export const LABEL_SIZE = 11;

export interface GroupLabel {
  level: number;
  text: string;
  x: number;
  y: number;
}

interface HullEntry {
  sec: SectionData;
  signature: string;
  hulls: Hull[];
  polygons: NonNullable<OverlayLayer["polygons"]>;
}

export class SpatialDecor {
  /** "Group labels": the name of each level where its cells are. */
  readonly labels = signal(false);
  /** "Outline group regions (convex hull)". */
  readonly regions = signal(false);
  /** "Draw border around cells". */
  readonly border = signal(false);
  /** "Outline points on dark pictures"; on unless the author or the reader turned it off. */
  readonly darkOutline = signal(true);
  /** "Keep plots square". */
  readonly square = signal(false);
  /** "Auto" point size: each section gets the size that suits its density and its panel. */
  readonly autoSize = signal(false);
  /** The size of the group names in CSS pixels (the author's `label_size`). */
  readonly labelSize = signal(LABEL_SIZE);

  private readonly hullCache = new Map<string, HullEntry>();
  private readonly middles = new Map<string, { sec: SectionData; group: GroupData; out: Array<{ level: number; x: number; y: number }> }>();
  /** Whether a picture is dark, by picture. Filled by the page when it can look at the pixels; unknown is not dark. */
  readonly dark = new Map<string, boolean>();

  /** Takes the author's choices (`defaults.display`) as the first state of the switches. */
  use(display: { group_labels?: boolean; draw_border?: boolean; keep_square?: boolean; label_size?: number } | null | undefined): void {
    if (display === null || display === undefined) return;
    if (display.group_labels !== undefined) this.labels.value = display.group_labels;
    if (display.draw_border !== undefined) this.border.value = display.draw_border;
    if (display.keep_square !== undefined) this.square.value = display.keep_square;
    if (display.label_size !== undefined && display.label_size > 0) this.labelSize.value = display.label_size;
  }

  /** The hull polygons to draw for a panel, or none when the switch is off or the colouring is not a grouping. */
  polygons(sec: SectionData, group: GroupData | undefined, shown: Uint8Array | null, signature: string): OverlayLayer["polygons"] {
    if (!this.regions.value || group === undefined) return undefined;
    const have = this.hullCache.get(sec.id);
    if (have !== undefined && have.sec === sec && have.signature === `${group.name}|${signature}`) return have.polygons;
    const codes = new Uint32Array(sec.n);
    const mine = shown === null ? null : new Uint8Array(sec.n);
    for (let i = 0; i < sec.n; i++) {
      const row = sec.rows[i] as number;
      codes[i] = group.column.codes[row] as number;
      if (mine !== null && shown !== null) mine[i] = shown[row] as number;
    }
    const hulls = levelHulls(sec.xy, codes, group.levels.length, mine);
    const polygons = hulls.map((h) => ({
      xy: h.xy,
      ring: h.ring,
      fill: group.colors[h.level] as string,
      fillOpacity: FILL_OPACITY,
      line: group.colors[h.level] as string,
      lineOpacity: LINE_OPACITY,
      lineWidth: LINE_WIDTH,
    }));
    this.hullCache.set(sec.id, { sec, signature: `${group.name}|${signature}`, hulls, polygons });
    return polygons;
  }

  /** The number of hulls last made for a view, for the probe. */
  hullCount(id: string): number {
    return this.hullCache.get(id)?.hulls.length ?? 0;
  }

  /** Where each level's name goes, in the coordinates of the section; the levels hidden are left out by the caller. */
  middlesOf(sec: SectionData, group: GroupData): Array<{ level: number; x: number; y: number }> {
    const have = this.middles.get(sec.id);
    if (have !== undefined && have.sec === sec && have.group === group) return have.out;
    const codes = new Uint32Array(sec.n);
    for (let i = 0; i < sec.n; i++) codes[i] = group.column.codes[sec.rows[i] as number] as number;
    const out = levelMiddles(sec.xy, codes, group.levels.length, sec.bounds);
    this.middles.set(sec.id, { sec, group, out });
    return out;
  }

  /** The names to write on a panel, in pixels of the panel, kept inside it; none when the panel is narrow or the switch is off. */
  labelsFor(sec: SectionData, group: GroupData | undefined, camera: Camera2D, size: Size, hidden: readonly number[]): GroupLabel[] {
    if (!this.labels.value || group === undefined || size.width < MIN_LABEL_PANEL) return [];
    const out: GroupLabel[] = [];
    for (const m of this.middlesOf(sec, group)) {
      if (hidden.includes(m.level)) continue;
      const [px, py] = dataToPanel(camera, sec.bounds, size, true, m.x, m.y);
      if (px < 0 || px > size.width || py < 0 || py > size.height) continue;
      const name = group.levels[m.level] as string;
      const text = name.length > MAX_LABEL ? `${name.slice(0, MAX_LABEL - 1)}…` : name;
      const half = (text.length * 6.5) / 2 + LABEL_MARGIN;
      out.push({ level: m.level, text, x: Math.max(half, Math.min(size.width - half, px)), y: Math.max(10, Math.min(size.height - 10, py)) });
    }
    return out;
  }

  /** The ring a panel's points are drawn with, if any. A light ring on dark pictures grows with the point (old rule: from 2 px, whole at 8 px). */
  rim(darkPicture: boolean, pointPx: number): { color: string; width: number } | undefined {
    if (this.darkOutline.value && darkPicture) {
      const rim = pictureRim(pointPx);
      if (rim) return rim;
    }
    return this.border.value ? { ...BORDER } : undefined;
  }
}

export function pictureRim(pointPx: number): { color: string; width: number } | undefined {
  const grow = Math.round(Math.max(0, Math.min(1, (pointPx - 2) / 6)) * 20) / 20;
  if (grow > 0) return { color: `#ffffff${Math.round(0.35 * grow * 255).toString(16).padStart(2, "0")}`, width: 0.8 * grow };
  return undefined;
}
