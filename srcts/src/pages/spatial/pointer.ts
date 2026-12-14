// The pointer on the panels of the Spatial page: which panel is under it, moving and zooming the panel (and the panels
// that move with it), and the lasso, box, hover and click that find cells (SPT-005, SPT-C-02). A panel is named by its
// key (see `views.ts`); the cells it shows are those of its view.
import type { Signal } from "@preact/signals";
import { SUPERSEDED } from "@cnx/interact";
import type { Box } from "@cnx/interact";
import type { Layout } from "@cnx/layout";
import { fitScale, panBy, selectedRows, setCamera, zoomAt } from "@cnx/state";
import type { Camera, Camera2D, Selection, ViewState } from "@cnx/state";
import type { CellCard } from "../projection/card";
import type { PickerPort, Size } from "../projection/session";
import { pointOf } from "./data";
import type { SectionData } from "./data";
import { viewOfPanel } from "./views";

const HOVER_RADIUS = 8;
/** The part of a panel the selected cells fill after Focus. */
const FOCUS_FILL = 0.9;

export interface PointerHost {
  readonly state: Signal<ViewState>;
  readonly status: Signal<"loading" | "ready" | "error">;
  readonly sync: Signal<boolean>;
  readonly loaded: Map<string, SectionData>;
  readonly picker: PickerPort | null;
  /** The keys of the panels that are drawn, in the order of the grid. */
  panelSections(): string[];
  layout(): Layout;
  readonly scrollTop: number;
  index(key: string): number;
  spaceKey(key: string): string;
  readonly n: number;
  readonly card: CellCard;
  /** The cell row of the outline under a pixel of a panel, or -1. */
  outlineAt(key: string, x: number, y: number): number;
  /** Makes the cells the selection. */
  select(result: Selection): void;
  push(): void;
}

export class SpatialPointer {
  /** The view of the cell the card is about, for the position it is anchored at. */
  cardSection: SectionData | null = null;

  constructor(private readonly host: PointerHost) {}

  /** The data of the view a panel shows, once it is read. */
  dataOf(key: string): SectionData | undefined {
    return this.host.loaded.get(viewOfPanel(key));
  }

  panelBox(key: string): { x: number; y: number; width: number; height: number } | null {
    const k = this.host.panelSections().indexOf(key);
    const box = this.host.layout().boxes[k];
    return box === undefined ? null : { x: box.rect.x, y: box.rect.y - this.host.scrollTop, width: box.rect.width, height: box.rect.height };
  }

  /** The panel at a canvas pixel: its key, the pixel inside it and its size. */
  panelAt(x: number, y: number): { id: string; x: number; y: number; size: Size } | null {
    const ids = this.host.panelSections();
    for (const b of this.host.layout().boxes) {
      const id = ids[b.index];
      if (id === undefined) continue;
      const top = b.rect.y - this.host.scrollTop;
      if (x >= b.rect.x && x < b.rect.x + b.rect.width && y >= top && y < top + b.rect.height) return { id, x: x - b.rect.x, y: y - top, size: { width: b.rect.width, height: b.rect.height } };
    }
    return null;
  }

  cameraOf(key: string): Camera2D | null {
    const cam = this.host.state.value.panels[this.host.index(key)]?.camera;
    return cam !== undefined && cam.kind === "2d" ? cam : null;
  }

  /** The panels that move with this one: those of the same view (the channels), or all of them when the sections are synced. */
  private targets(key: string): string[] {
    const all = this.host.panelSections().filter((k) => this.dataOf(k) !== undefined);
    if (this.host.sync.value) return all;
    const view = viewOfPanel(key);
    return all.filter((k) => viewOfPanel(k) === view);
  }

  private moveEach(key: string, op: (cam: Camera2D, sec: SectionData, size: Size) => Camera2D): void {
    let s = this.host.state.value;
    for (const t of this.targets(key)) {
      const sec = this.dataOf(t);
      const cam = this.cameraOf(t);
      const box = this.panelBox(t);
      const i = this.host.index(t);
      if (sec === undefined || cam === null || box === null || i < 0) continue;
      s = setCamera(s, i, op(cam, sec, { width: box.width, height: box.height }));
    }
    this.host.state.value = s;
    this.host.push();
  }

  panPixels(key: string, dx: number, dy: number): void {
    this.moveEach(key, (cam, sec, size) => panBy(cam, sec.bounds, size, sec.yDown ?? true, dx, dy));
  }

  zoom(key: string, factor: number, px?: number, py?: number): void {
    this.moveEach(key, (cam, sec, size) => zoomAt(cam, sec.bounds, size, sec.yDown ?? true, px ?? size.width / 2, py ?? size.height / 2, factor));
  }

  resetView(key: string, home: (sec: SectionData) => Camera2D): void {
    this.moveEach(key, (_cam, sec) => home(sec));
  }

  /** Zooms the panel (and the ones that move with it) to the selected cells that it holds; one that holds none stays. */
  focusSelection(key: string): void {
    const sel = this.host.state.value.selection;
    if (sel === null) return;
    const rows = selectedRows(sel);
    this.moveEach(key, (cam, sec, size) => {
      let x0 = Infinity;
      let x1 = -Infinity;
      let y0 = Infinity;
      let y1 = -Infinity;
      for (const r of rows) {
        const i = pointOf(sec.rows, r);
        if (i < 0) continue;
        const x = sec.xy[i * 2] as number;
        const y = sec.xy[i * 2 + 1] as number;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
      if (x0 === Infinity) return cam;
      const zoom = (Math.min(size.width / Math.max(x1 - x0, 1e-9), size.height / Math.max(y1 - y0, 1e-9)) * FOCUS_FILL) / fitScale(sec.bounds, size);
      return { ...cam, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: Math.min(Math.max(zoom, 0.1), 1e5) };
    });
  }

  /** How many CSS pixels a unit of the data is at the camera of a panel. */
  scaleOf(key: string, sec: SectionData): number {
    const cam = this.cameraOf(key);
    const box = this.panelBox(key);
    return cam === null || box === null ? 1 : fitScale(sec.bounds, box) * cam.zoom;
  }

  private context(key: string): { picker: PickerPort; space: string; view: { camera: Camera; size: Size } } | null {
    const cam = this.cameraOf(key);
    const box = this.panelBox(key);
    if (this.host.picker === null || cam === null || box === null || this.host.status.value !== "ready" || this.dataOf(key) === undefined) return null;
    return { picker: this.host.picker, space: this.host.spaceKey(key), view: { camera: cam, size: { width: box.width, height: box.height } } };
  }

  async lasso(key: string, polygon: Float32Array): Promise<Selection | null> {
    const at = this.context(key);
    return at === null ? null : at.picker.lasso(at.space, at.view, polygon);
  }

  async box(key: string, box: Box): Promise<Selection | null> {
    const at = this.context(key);
    return at === null ? null : at.picker.box(at.space, at.view, box);
  }

  /** The row of the cell at a pixel of a panel, -1 for none, `NaN` when a later question replaced this one. */
  async cellAt(key: string, x: number, y: number): Promise<number> {
    const at = this.context(key);
    if (at === null || at.picker.hover === undefined) return -1;
    const inside = this.host.outlineAt(key, x, y);
    if (inside >= 0) return inside;
    const row = await at.picker.hover(at.space, at.view, x, y, HOVER_RADIUS);
    return row === SUPERSEDED ? Number.NaN : row;
  }

  /** The pointer moved over the canvas at a canvas pixel: the card of the cell under it. */
  async hoverAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null) return;
    this.cardSection = this.dataOf(p.id) ?? null;
    const row = await this.cellAt(p.id, p.x, p.y);
    const b = this.panelBox(p.id);
    if (!Number.isNaN(row) && b !== null) await this.host.card.hover(row, b.x + p.x, b.y + p.y);
  }

  /** A click picks the cell under it, or closes the card when there is none. */
  async clickAt(x: number, y: number): Promise<void> {
    const p = this.panelAt(x, y);
    if (p === null) return;
    this.cardSection = this.dataOf(p.id) ?? null;
    const row = await this.cellAt(p.id, p.x, p.y);
    if (Number.isNaN(row)) return;
    if (row < 0) {
      this.host.card.close();
      return;
    }
    const words = new Uint32Array(Math.ceil(this.host.n / 32));
    words[row >>> 5] = (1 << (row & 31)) >>> 0;
    this.host.select({ n: this.host.n, words });
    const b = this.panelBox(p.id);
    if (b !== null) await this.host.card.pin(row, b.x + p.x, b.y + p.y);
  }
}
