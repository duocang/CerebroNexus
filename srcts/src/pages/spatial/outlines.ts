// The outlines of the cells of a section as a panel layer (VIV-16, features VIV-401 to VIV-406): the polygons of
// `bounds.bin` read once, only when they are on and a cell could be wide enough to read as an outline, then for each
// view the polygons to draw, their colours, the faint ones outside the selection, the ring of the cell the pointer is on
// and of the picked one, and the cell a click inside a polygon means. The page that shows them (VIV-19) asks for a
// `layer` for each panel and a `hit` for each click; nothing here knows the page.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { fillTriangles, mayBeWideEnough, outlineHit, outlineLimitNotice, outlinesAllowed, outlineSet, planOutlines, polygonsOf, sideSegments, wideEnough } from "@cnx/derive";
import type { OutlinePlan, OutlineSet, OutlineView } from "@cnx/derive";
import type { PackedPart } from "@cnx/protocol";
import type { CellPass, OverlayLayer } from "@cnx/render";
import { baseOf, pointOf } from "./data";
import type { SectionData } from "./data";
import { hexOf } from "./outlinecolors";
import { checkBoundaries } from "./overlaydata";

/** What the "Cells" button of a panel is set to. */
export type OutlineMode = "outline" | "fill" | "off";

export const NEXT_MODE: Readonly<Record<OutlineMode, OutlineMode>> = { outline: "fill", fill: "off", off: "outline" };
export const MODE_LABEL: Readonly<Record<OutlineMode, string>> = { outline: "Cells: outlines", fill: "Cells: filled", off: "Cells: off" };
export const MODE_TITLE = "Segmentation outlines of the cells: outlines, filled or off. They show once a cell is wide enough on screen.";

/** How the passes are drawn (the old Viewer's numbers). */
export const OUTLINE_STYLE = {
  /** A pale halo under the colours, so that a dark cluster colour does not vanish on a dark fluorescence image. */
  halo: { color: "#ffffff", opacity: 0.5, width: 2.6 },
  stroke: { opacity: 0.95, dim: 0.2, width: 1.1 },
  fill: { opacity: 0.38, dim: 0.04 },
  /** The ring of the cell the pointer is on, and of the picked cell. */
  hover: { color: "#2563eb", width: 1.8 },
  picked: { color: "#f97316", width: 2.2 },
} as const;

/** Why a section shows what it shows. */
export type OutlineStatus = "off" | "none" | "limit" | "idle" | "reading" | "small" | "ready";

/** What the last layer of a section drew. */
export interface OutlineDrawn {
  status: OutlineStatus;
  polygons: number;
  vertices: number;
  /** More polygons were in view than may be drawn at once. */
  capped: boolean;
}

export interface OutlineHooks {
  /** The polygons arrived: draw again. */
  changed: () => void;
  failed: (e: unknown) => void;
  live: () => boolean;
}

export interface OutlineRequest {
  sec: SectionData;
  view: OutlineView;
  /** One byte for each cell row of the data set: 1 when the cell is drawn. */
  shown: Uint8Array;
  /** The colour of the point of a cell row (`0xRRGGBB`) from `pointColor`; looked up by the point of the cell in the section. */
  colorAt: (point: number) => number;
  /** The cells that are selected; `null` when none are, so none is faint. */
  focus: ((row: number) => boolean) | null;
  /** The cell rows the pointer is on and that is picked, or -1. */
  hover: number;
  picked: number;
}

const NOTHING: OutlineDrawn = Object.freeze({ status: "off", polygons: 0, vertices: 0, capped: false });

export class CellOutlines {
  /** The "Cells" button: outlines, filled, off. */
  readonly mode = signal<OutlineMode>("outline");
  /** Said when a section shows none because it has too many vertices. */
  readonly notice = signal<string | null>(null);
  /** What each section's last layer drew. */
  readonly drawn = new Map<string, OutlineDrawn>();
  /** The files asked for: a section's outlines are read once. */
  requests = 0;

  private disposed = false;
  private readonly sets = new Map<string, OutlineSet | Promise<void>>();
  private readonly mine = new Map<string, { source: Uint8Array; rows: Uint32Array; bytes: Uint8Array }>();
  private readonly last = new Map<string, { key: unknown[]; result: OverlayLayer["cells"] | undefined }>();

  constructor(
    private readonly dataset: Dataset,
    private readonly hooks: OutlineHooks,
  ) {}

  dispose(): void {
    this.disposed = true;
  }

  /** A section has outlines to show (the button is offered). */
  has(sec: SectionData): boolean {
    return sec.boundaries !== null;
  }

  /** One press of the button. */
  cycle(): OutlineMode {
    this.mode.value = NEXT_MODE[this.mode.peek()];
    this.hooks.changed();
    return this.mode.peek();
  }

  setMode(mode: OutlineMode): void {
    if (this.mode.peek() === mode) return;
    this.mode.value = mode;
    this.hooks.changed();
  }

  /** The outlines of a section once they are here, or `undefined`. */
  setOf(sec: SectionData): OutlineSet | undefined {
    const have = this.sets.get(baseOf(sec));
    return have === undefined || have instanceof Promise ? undefined : have;
  }

  /** The cells of the section that are drawn: `shown` cut to the rows the section holds (a view holds some of a section's cells). */
  private own(sec: SectionData, shown: Uint8Array): Uint8Array {
    const have = this.mine.get(sec.id);
    if (have !== undefined && have.source === shown && have.rows === sec.rows) return have.bytes;
    const bytes = new Uint8Array(shown.length);
    for (let i = 0; i < sec.rows.length; i++) {
      const r = sec.rows[i] as number;
      bytes[r] = shown[r] as number;
    }
    this.mine.set(sec.id, { source: shown, rows: sec.rows, bytes });
    return bytes;
  }

  /** Reads the polygons of a section, once. Nothing is asked for while the mode is off, the section is over the limit, or its cells cannot be wide enough. */
  private read(sec: SectionData, view: OutlineView): OutlineSet | OutlineStatus {
    const info = sec.boundaries;
    if (info === null) return "none";
    if (this.mode.peek() === "off") return "off";
    if (!outlinesAllowed(info.n_vertices)) {
      this.notice.value = outlineLimitNotice(sec.name, info.n_vertices);
      return "limit";
    }
    const id = baseOf(sec);
    const have = this.sets.get(id);
    if (have instanceof Promise) return "reading";
    if (have !== undefined) return have;
    if (!mayBeWideEnough(info.n_polygons, view)) return "idle";
    this.requests++;
    const done = this.dataset
      .packed({ ...info.res, parts: info.res.parts as PackedPart[] })
      .then((parts) => {
        if (this.disposed || !this.hooks.live()) return;
        const b = checkBoundaries(parts, info.n_polygons, info.n_vertices);
        this.sets.set(id, outlineSet(b.cell, b.start, b.xy));
        this.hooks.changed();
      })
      .catch((e: unknown) => {
        this.sets.delete(id);
        if (!this.disposed && this.hooks.live()) this.hooks.failed(e);
      });
    this.sets.set(id, done);
    return "reading";
  }

  /** The layer of a section's panel, or `undefined` when nothing is drawn (the mode, a section without outlines, cells too small, not read yet). */
  layer(r: OutlineRequest): OverlayLayer["cells"] | undefined {
    const got = this.read(r.sec, r.view);
    if (typeof got === "string") {
      this.drawn.set(r.sec.id, { ...NOTHING, status: got });
      this.last.delete(r.sec.id);
      return undefined;
    }
    if (!wideEnough(got, r.view)) {
      this.drawn.set(r.sec.id, { ...NOTHING, status: "small" });
      this.last.delete(r.sec.id);
      return undefined;
    }
    const mode = this.mode.peek();
    const shown = this.own(r.sec, r.shown);
    // the same inputs give the same arrays again, so a redraw that changes nothing sends nothing to the GPU
    const key: unknown[] = [got, r.view.camera, r.view.size.width, r.view.size.height, r.view.bounds, r.view.yDown, shown, r.colorAt, r.focus, r.hover, r.picked, mode];
    const old = this.last.get(r.sec.id);
    if (old !== undefined && old.key.length === key.length && old.key.every((v, i) => v === key[i])) return old.result;
    const plan = planOutlines({ set: got, view: r.view, shown, colorOf: (row) => {
        const at = pointOf(r.sec.rows, row);
        return at < 0 ? 0 : r.colorAt(at);
      }, focus: r.focus });
    const result = this.passes(got, plan, mode, r, shown);
    this.drawn.set(r.sec.id, { status: "ready", polygons: plan.polygons, vertices: plan.vertices, capped: plan.capped });
    this.last.set(r.sec.id, { key, result });
    return result;
  }

  private passes(set: OutlineSet, plan: OutlinePlan, mode: OutlineMode, r: OutlineRequest, shown: Uint8Array): OverlayLayer["cells"] {
    const S = OUTLINE_STYLE;
    const under: CellPass[] = [];
    const lit = plan.groups.filter((g) => !g.dim);
    if (lit.length > 0) {
      const all = lit.length === 1 ? (lit[0] as { polygons: Uint32Array }).polygons : Uint32Array.from(lit.flatMap((g) => Array.from(g.polygons)));
      under.push({ segments: sideSegments(set, all), color: S.halo.color, opacity: S.halo.opacity, width: S.halo.width });
    }
    for (const g of plan.groups) {
      const color = hexOf(g.rgb);
      if (mode === "fill") under.push({ triangles: fillTriangles(set, g.polygons), color, opacity: g.dim ? S.fill.dim : S.fill.opacity });
      under.push({ segments: sideSegments(set, g.polygons), color, opacity: g.dim ? S.stroke.dim : S.stroke.opacity, width: S.stroke.width });
    }
    const over: CellPass[] = [];
    const ring = (row: number, color: string, width: number): void => {
      if (row < 0 || shown[row] !== 1) return;
      const polygons = polygonsOf(set, row);
      if (polygons.length > 0) over.push({ segments: sideSegments(set, polygons), color, opacity: 1, width });
    };
    ring(r.hover, S.hover.color, S.hover.width);
    ring(r.picked, S.picked.color, S.picked.width);
    return { xy: set.xy, under, over };
  }

  /**
   * The cell row of the polygon a click at the panel pixel `(px, py)` is inside, or -1 (VIV-404). A click on the outline
   * of a cell that is drawn selects that cell, however far from its centre; nothing is hit while the outlines are off,
   * not read, or too small to be drawn.
   */
  hit(r: Pick<OutlineRequest, "sec" | "view" | "shown">, px: number, py: number): number {
    if (this.mode.peek() === "off") return -1;
    const set = this.setOf(r.sec);
    if (set === undefined) return -1;
    const p = outlineHit(set, r.view, this.own(r.sec, r.shown), px, py);
    return p < 0 ? -1 : (set.cell[p] as number);
  }
}
