// How a panel of the Spatial page looks, section by section: where its camera starts, how large and how opaque its
// points are (the author's presets for a section and for one of its ROIs, spec 4.8, come before the data set's own
// defaults), how wide its first picture is on the screen, and the groups that its legend counts.
import type { ReadonlySignal } from "@preact/signals";
import { legendCounts } from "@cnx/derive";
import { fitCamera } from "@cnx/state";
import type { Camera2D, ViewState } from "@cnx/state";
import type { LegendItem } from "@cnx/ui";
import type { GroupData } from "../projection/data";
import type { SectionData } from "./data";
import type { SectionScope } from "./scope";
import type { PanelDef, ViewDef } from "./views";

/** What the author preset for a section: how it is turned, and the size and opacity of its points. */
export type Presets = NonNullable<SectionData["presets"]>;

/** The smallest a point is drawn when the size follows the zoom, in CSS pixels. */
export const MIN_POINT = 2;

/** The presets of a view: those of its section, with the ROI's laid over them; what the ROI leaves out is the section's. */
export function withRoi(section: Presets | null, roi: string | null): Presets | null {
  const mine = roi === null ? undefined : section?.rois?.[roi];
  if (section === null || mine === undefined) return section;
  const own = { ...section };
  delete own.rois;
  return { ...own, ...mine };
}

/** The view of a whole section, turned and flipped as the author preset (SPT-001). */
export function homeCamera(sec: SectionData, p: Presets | null = sec.presets): Camera2D {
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

/**
 * The opacity of the points of a panel. The page's slider starts at the data set's own opacity `own`; while it is
 * there, the author's preset for the panel (if any) is what is drawn, and once the reader moves it, their value is.
 */
export function panelOpacity(preset: Presets | null, page: number, own: number): number {
  return page === own && preset?.point_opacity !== undefined ? preset.point_opacity : page;
}

/** What `SectionLooks` needs of the session. */
export interface LooksHost {
  readonly defs: readonly PanelDef[];
  readonly chosen: ReadonlySignal<string[]>;
  readonly scope: SectionScope;
  readonly base: { pointSize: number; opacity: number };
  readonly state: ReadonlySignal<ViewState>;
  readonly loaded: ReadonlyMap<string, SectionData>;
  focusId(): string;
}

/** The author's presets as the session reads them: for a section, and for a ROI of it when a panel shows that ROI. */
export class SectionLooks {
  constructor(private readonly host: LooksHost) {}

  /** Preview-only presets, including views opened after the edit. */
  draft = new Map<string, Presets>();

  /** The presets of a panel's view (SPT-019): its section's, and its ROI's over them. */
  of(view: ViewDef, sec: SectionData): Presets | null {
    const overrides = this.draft.get(view.section);
    return withRoi(overrides === undefined ? sec.presets : { ...sec.presets, ...overrides }, this.host.scope.presetRoi(view, this.host.chosen.value.length === 1));
  }

  /** Where the camera of a view starts: all of it, turned and flipped as the author preset. */
  home(sec: SectionData): Camera2D {
    const def = this.host.defs.find((d) => d.view.key === sec.id);
    return homeCamera(sec, def === undefined ? sec.presets : this.of(def.view, sec));
  }

  /** The diameter of the points of a view, in pixels, before the page's factor: the preset, else the data set's. */
  pixels(view: ViewDef, sec: SectionData): number {
    return this.of(view, sec)?.point_size ?? this.host.base.pointSize;
  }

  /** The opacity of the points of a view. */
  opacity(view: ViewDef, sec: SectionData): number {
    return panelOpacity(this.of(view, sec), this.host.state.value.appearance.opacity, this.host.base.opacity);
  }

  /** What the opacity control shows: the opacity of the panel the controls act on. */
  shown(): number {
    const def = this.host.defs.find((d) => d.key === this.host.focusId());
    const sec = def === undefined ? undefined : this.host.loaded.get(def.view.key);
    return def === undefined || sec === undefined ? this.host.state.value.appearance.opacity : this.opacity(def.view, sec);
  }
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
