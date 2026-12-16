// Where the panels of the Linked views page go: all of them as a grid, or one
// enlarged with the others as a strip of small ones below it (LNK-004,
// LNK-005). A pure function of the number of panels, the choice and the size
// of the canvas, so that a saved view lays out the same everywhere.
import { layoutPanels } from "@cnx/layout";
import type { Size } from "@cnx/state";

/** Side of a panel in the strip, and the space between panels. */
export const STRIP = 96;
export const GAP = 8;
/** Up to this many panels the grid fills the canvas; more of them keep their shape and the canvas scrolls. */
export const FILL_UP_TO = 9;
/** The narrowest panel of the grid that is worth drawing. */
export const MIN_PANEL_WIDTH = 240;

export interface Box {
  /** The place in the list of panels that are drawn. */
  index: number;
  /** In pixels from the top left of the canvas, with the scroll applied. */
  rect: { x: number; y: number; width: number; height: number };
  /** The panel is a small one of the strip. */
  thumb: boolean;
  /** Any of it is inside the canvas. */
  visible: boolean;
}

/** Bottom anchor in panel coordinates. The badge must clear the title
 * when only a sliver of the next row is on screen. */
export function badgeAnchor(rect: Box["rect"], viewportHeight: number): number | null {
  const bottom = Math.min(rect.height, viewportHeight - rect.y) - GAP;
  return bottom >= Math.max(64, 32 - rect.y) ? bottom : null;
}

export interface Arranged {
  boxes: Box[];
  columns: number;
  /** Height of everything; more than the canvas has means it scrolls. */
  contentHeight: number;
  /** Width of the strip's thumbnails together, to scroll it sideways. */
  stripWidth: number;
}

export interface ArrangeSpec {
  count: number;
  square?: boolean;
  columns: number | "auto";
  /** The place of the enlarged panel in the list, or `null` for the overview. */
  enlarged: number | null;
  size: Size;
  /** How far the grid is scrolled down, and the strip to the left, in pixels. */
  scrollTop?: number;
  stripLeft?: number;
}

export function arrange(spec: ArrangeSpec): Arranged {
  const { count, size } = spec;
  if (count === 0) return { boxes: [], columns: 0, contentHeight: 0, stripWidth: 0 };
  const e = spec.enlarged;
  if (e !== null && count >= 2 && e >= 0 && e < count) {
    const mainHeight = Math.max(1, size.height - STRIP - GAP);
    const left = spec.stripLeft ?? 0;
    const boxes: Box[] = [];
    let k = 0;
    for (let i = 0; i < count; i++) {
      if (i === e) {
        boxes.push({ index: i, rect: { x: 0, y: 0, width: size.width, height: mainHeight }, thumb: false, visible: true });
        continue;
      }
      const x = k * (STRIP + GAP) - left;
      boxes.push({ index: i, rect: { x, y: mainHeight + GAP, width: STRIP, height: STRIP }, thumb: true, visible: x + STRIP > 0 && x < size.width });
      k++;
    }
    return { boxes, columns: 1, contentHeight: size.height, stripWidth: k * (STRIP + GAP) - GAP };
  }
  const top = spec.scrollTop ?? 0;
  const fill = !spec.square && count <= FILL_UP_TO;
  const l = layoutPanels(
    { mode: count === 1 ? "single" : "grid", count, columns: spec.columns, aspect: 1, fit: fill ? "container" : "aspect", minWidth: MIN_PANEL_WIDTH },
    size,
    { top, height: size.height },
  );
  return {
    boxes: l.boxes.map((b) => ({ index: b.index, rect: { x: b.rect.x, y: b.rect.y - top, width: b.rect.width, height: b.rect.height }, thumb: false, visible: b.visible })),
    columns: l.columns,
    contentHeight: l.contentHeight,
    stripWidth: 0,
  };
}
