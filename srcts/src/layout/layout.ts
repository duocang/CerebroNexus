// Where the panels go (spec 8.2): a pure function of the layout choice, the
// number of panels and the size of the container, so a saved view lays out the
// same on any machine and a test needs no browser.
import type { Size } from "@cnx/state";

export type LayoutMode =
  /** One panel fills the container (the others are not placed). */
  | "single"
  /** All panels side by side in one row. */
  | "row"
  /** Rows of panels, `columns` per row. */
  | "grid"
  /** Like a grid, with a title strip above each panel (a gene or a level). */
  | "facet";

export interface LayoutSpec {
  mode: LayoutMode;
  count: number;
  /** Panels per row for `grid` and `facet`; `"auto"` fits as many as `minWidth` allows. */
  columns?: number | "auto";
  /** Pixels between panels. */
  gap?: number;
  /** The narrowest panel that is worth drawing. */
  minWidth?: number;
  /** `grid` and `facet`: panel height over width, and whether the rows fill the container or the container scrolls. */
  aspect?: number;
  fit?: "container" | "aspect";
  /** Height of the title strip of a `facet` panel. */
  header?: number;
}

export interface PanelBox {
  index: number;
  row: number;
  col: number;
  /** The drawing area, in pixels from the top left of the content. */
  rect: { x: number; y: number; width: number; height: number };
  /** The title strip above `rect` (facet only), same width. */
  title: { x: number; y: number; width: number; height: number } | null;
  /** Any of it inside the scrolled-to part of the container. */
  visible: boolean;
}

export interface Layout {
  boxes: PanelBox[];
  columns: number;
  rows: number;
  /** Height of everything; more than the container's means it scrolls. */
  contentHeight: number;
}

export interface Scroll {
  top: number;
  /** Height of the part of the container that shows; defaults to the container's. */
  height?: number;
}

export const MAX_COLUMNS = 8;
export const DEFAULTS = { gap: 8, minWidth: 160, aspect: 1, header: 22 } as const;

const columnsFor = (spec: LayoutSpec, container: Size, gap: number, minWidth: number, aspect: number, header: number): number => {
  const n = spec.count;
  if (spec.mode === "row") return Math.max(1, n);
  if (typeof spec.columns === "number") return Math.max(1, Math.min(MAX_COLUMNS, Math.floor(spec.columns), n));
  const cap = Math.min(MAX_COLUMNS, n);
  const fits = (c: number): boolean => (container.width - (c - 1) * gap) / c >= minWidth;
  let best = 1;
  if ((spec.fit ?? "container") === "aspect") {
    for (let c = 1; c <= cap; c++) if (fits(c)) best = c;
    return best;
  }
  // fill the container: the columns whose panels come closest to the shape wanted
  const want = 1 / aspect;
  let bestScore = Infinity;
  for (let c = 1; c <= cap; c++) {
    if (c > 1 && !fits(c)) break;
    const r = Math.ceil(n / c);
    const w = (container.width - (c - 1) * gap) / c;
    const h = (container.height - (r - 1) * gap - r * (spec.mode === "facet" ? header : 0)) / r;
    if (h <= 0) continue;
    const score = Math.abs(Math.log(w / h / want));
    if (score < bestScore) {
      bestScore = score;
      best = c;
    }
  }
  return best;
};

export function layoutPanels(spec: LayoutSpec, container: Size, scroll: Scroll = { top: 0 }): Layout {
  const gap = spec.gap ?? DEFAULTS.gap;
  const minWidth = spec.minWidth ?? DEFAULTS.minWidth;
  const aspect = spec.aspect ?? DEFAULTS.aspect;
  const header = spec.mode === "facet" ? (spec.header ?? DEFAULTS.header) : 0;
  const n = spec.mode === "single" ? Math.min(1, spec.count) : Math.max(0, Math.floor(spec.count));
  if (n === 0) return { boxes: [], columns: 0, rows: 0, contentHeight: 0 };
  const columns = spec.mode === "single" ? 1 : columnsFor({ ...spec, count: n }, container, gap, minWidth, aspect, header);
  const rows = Math.ceil(n / columns);
  const width = (container.width - (columns - 1) * gap) / columns;
  const fill = spec.mode === "single" || spec.mode === "row" || (spec.fit ?? "container") === "container";
  const height = fill
    ? (container.height - (rows - 1) * gap - rows * header) / rows
    : width * aspect;
  const cell = height + header;
  const contentHeight = rows * cell + (rows - 1) * gap;
  const viewTop = scroll.top;
  const viewBottom = scroll.top + (scroll.height ?? container.height);
  const boxes: PanelBox[] = [];
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / columns);
    const col = i % columns;
    const x = col * (width + gap);
    const y = row * (cell + gap);
    const top = y;
    const bottom = y + cell;
    boxes.push({
      index: i,
      row,
      col,
      rect: { x, y: y + header, width, height },
      title: header > 0 ? { x, y, width, height: header } : null,
      visible: bottom > viewTop && top < viewBottom,
    });
  }
  return { boxes, columns, rows, contentHeight };
}

export const PANEL_LIMIT = 100;
export const NO_GPU_PANELS = 2;

export interface PanelCap {
  shown: number;
  total: number;
  /** What the page says when panels are left out, or `null`. */
  notice: string | null;
}

/** How many of `total` panels are drawn: 100 at most, and 2 without a GPU unless the reader asked for all (PRJ-118, PRJ-125). */
export function capPanels(total: number, hasGpu: boolean, showAll: boolean): PanelCap {
  const limit = !hasGpu && !showAll ? NO_GPU_PANELS : PANEL_LIMIT;
  const shown = Math.min(total, limit);
  if (shown === total) return { shown, total, notice: null };
  const notice = hasGpu || showAll
    ? `Showing the first ${shown} of ${total} panels; use the group filter to choose the groups.`
    : `No graphics hardware: showing ${shown} of ${total} panels. Turn on "show all panels" in the preferences to see the rest (may be slow).`;
  return { shown, total, notice };
}
