// What the Gene expression page does with cells as cells (EXP-C-11 to EXP-C-13):
// the filters, the selection by lasso or box, the card of a cell and the table
// of the selected cells. The selection is a bitmap over the cells of the data
// set, so it does not belong to a panel or to the projection on show; the panels
// only tell where a pointer is. The cards, the table and the filter rows are the
// ones of the Projection page.
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { computeMask, countShown } from "@cnx/derive";
import type { Column, Columns, NumericColumn } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { PageReport, ProbeExport } from "@cnx/bridge";
import { SUPERSEDED } from "@cnx/interact";
import type { Box } from "@cnx/interact";
import { FLAG_HIDDEN, FLAG_SELECTED } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { clearSelection, countSelected, initialState, removeFilter, selectedRows, setAppearance, setFilter, setSelection } from "@cnx/state";
import type { Camera, Filter, Selection, ViewState } from "@cnx/state";
import { CellCard } from "../projection/card";
import { ColumnReader } from "../projection/columnreader";
import { filterColumns } from "../projection/data";
import { onlyOnSpace, trajectoryCard } from "../projection/trajectoryspace";
import type { FilterColumn, GroupData, SpaceData } from "../projection/data";
import type { PickerPort, Tool } from "../projection/session";
import { SelectionTable } from "../projection/table";
import type { ExtraColumns } from "../projection/table";

/** How far from a point a pointer still means that point, in pixels. */
const HOVER_RADIUS = 8;

export interface PanelRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** What the cell tools ask of the session that has them. */
export interface CellSource {
  dataset: Dataset;
  manifest: Manifest;
  renderer: Pick<Renderer, "setFlags" | "invalidate">;
  picker: PickerPort | null;
  rank: Uint32Array;
  /** Pick only visible cells of the group under the pointer. */
  panelKey?(index: number): string | undefined;
  applyGroups?(flags: Uint8Array): void;
  space(): { key: string; data: SpaceData } | null;
  /** Where the panels are on the canvas (all of them have the same camera) and what that camera is. */
  view(): { camera: Camera; panels: readonly PanelRect[] } | null;
  /** The ids of the panels drawn now, so that a change of flags is drawn. */
  panelIds(): readonly string[];
  /** What changed, so that the charts made from the cells are made again: the cells that are drawn, or the ones selected. */
  changed(what: "mask" | "selection"): void;
  /** Columns of the genes on show, for the card and the table. */
  extra: ExtraColumns & { card(row: number): Array<[string, string]> };
}

export class CellTools {
  readonly state = signal<ViewState>(initialState("", "gene_expression"));
  readonly filterable: readonly FilterColumn[];
  readonly reader: ColumnReader;
  readonly card: CellCard;
  readonly table: SelectionTable;
  readonly lastExport = signal<ProbeExport | null>(null);
  readonly tool = signal<Tool>("lasso");
  /** The selection cut down to the cells that are drawn: what the table lists and R writes. */
  readonly effective = signal<Selection | null>(null);
  /** Cells selected and drawn. */
  readonly selected = signal(0);
  /** Cells drawn: those that pass the filters. */
  readonly shown = signal(0);
  /** One byte per cell, 1 for a cell that is drawn; `null` while every cell is. */
  mask: Uint8Array | null = null;
  private readonly groups = new Map<string, GroupData>();
  private readonly numbers = new Map<string, NumericColumn>();
  private disposed = false;

  constructor(
    private readonly src: CellSource,
    private readonly n: number,
  ) {
    this.filterable = filterColumns(src.manifest);
    this.shown.value = n;
    this.reader = new ColumnReader(src.dataset, src.manifest);
    this.table = new SelectionTable({ dataset: src.dataset, manifest: src.manifest, reader: this.reader, selection: () => this.effective.value, exported: (e) => (this.lastExport.value = e), extra: src.extra });
    this.card = new CellCard({
      dataset: src.dataset,
      manifest: src.manifest,
      reader: this.reader,
      colorColumn: () => null,
      position: (row) => {
        const sp = src.space()?.data;
        if (sp === undefined) return null;
        return sp.z === null ? [sp.xy[row * 2] as number, sp.xy[row * 2 + 1] as number] : [sp.xy[row * 2] as number, sp.xy[row * 2 + 1] as number, sp.z[row] as number];
      },
      axes: () => src.space()?.data.axes ?? [],
      extra: (row) => [...trajectoryCard(src.space()?.data, row), ...src.extra.card(row)],
    });
  }

  /** A new data set: nothing of the old one is kept. */
  open(fingerprint: string, pct = 100): void {
    this.state.value = setAppearance(initialState(fingerprint, "gene_expression"), { pct });
  }

  dispose(): void {
    this.disposed = true;
  }

  // ---- the filters (PRJ-126 and PRJ-127 as the Projection page has them) ----

  private columns(): Columns {
    const all = new Map<string, Column>(this.numbers);
    for (const [k, g] of this.groups) all.set(k, g.column);
    return all;
  }

  /** The levels of a categorical column once it is loaded. */
  levelsOf(column: string): readonly string[] {
    return this.groups.get(column)?.levels ?? [];
  }

  /** The loaded data of a grouping column, if it is loaded. */
  group(name: string): GroupData | undefined {
    return this.groups.get(name);
  }

  /** Puts a filter on a column that has none: a categorical one lists every level, a numeric one has no bound. */
  async addFilter(column: string): Promise<void> {
    const info = this.filterable.find((c) => c.name === column);
    if (info === undefined || this.state.value.filters.some((f) => f.column === column)) return;
    await this.keep(info.kind === "categorical" ? { kind: "categorical", column, levels: info.levels.map((_, i) => i) } : { kind: "numeric", column, min: null, max: null });
  }

  async changeFilter(filter: Filter): Promise<void> {
    if (!this.state.value.filters.some((f) => f.column === filter.column)) return;
    await this.keep(filter);
  }

  removeFilterOn(column: string): void {
    this.state.value = removeFilter(this.state.value, column);
    this.apply("mask");
  }

  /** Reads the column first, so that a filter is never in force before its values are here. */
  private async keep(filter: Filter): Promise<void> {
    const column = filter.column;
    if (filter.kind === "categorical" && !this.groups.has(column)) {
      const loaded = await this.reader.group(column);
      if (this.disposed || this.src.dataset.closed) return;
      this.groups.set(column, loaded);
    } else if (filter.kind === "numeric" && !this.numbers.has(column)) {
      const loaded = await this.reader.number(column);
      if (this.disposed || this.src.dataset.closed) return;
      this.numbers.set(column, loaded);
    }
    this.state.value = setFilter(this.state.value, filter);
    this.apply("mask");
  }

  // ---- what is drawn and what is selected ----

  /** The mask of the filters, told to the renderer (hidden and selected points) and the picker (what cannot be picked); the selection is cut down to what is drawn. */
  apply(what: "mask" | "selection" = "mask"): void {
    const s = this.state.value;
    const pct = s.appearance.pct;
    const at = this.src.space();
    // a trajectory has only some of the cells: the others are not drawn, so they are in the mask as hidden
    const some = at?.data.trajectory !== undefined;
    this.mask = s.filters.length === 0 && pct === 100 && !some ? null : onlyOnSpace(computeMask(this.n, {}, s.filters, { pct }, this.columns(), this.src.rank), at?.data);
    this.shown.value = this.mask === null ? this.n : countShown(this.mask);
    if (at !== null) {
      const flags = new Uint8Array(this.n);
      if (this.mask !== null) for (let i = 0; i < this.n; i++) if (this.mask[i] === 0) flags[i] = FLAG_HIDDEN;
      if (s.selection !== null) {
        const w = s.selection.words;
        for (let i = 0; i < this.n; i++) if (((w[i >>> 5] as number) >>> (i & 31)) & 1) flags[i] = (flags[i] as number) | FLAG_SELECTED;
      }
      this.src.renderer.setFlags(at.key, flags);
      this.src.applyGroups?.(flags);
      if (this.src.picker !== null) {
        let skip: Uint8Array | null = null;
        if (this.mask !== null) {
          skip = new Uint8Array(this.n);
          for (let i = 0; i < this.n; i++) skip[i] = this.mask[i] === 1 ? 0 : 1;
        }
        this.src.picker.setSkip(at.key, skip);
      }
      for (const id of this.src.panelIds()) this.src.renderer.invalidate(id);
    }
    this.summarise(s.selection);
    this.src.changed(what);
  }

  private summarise(selection: Selection | null): void {
    if (selection === null) {
      this.selected.value = 0;
      this.effective.value = null;
      return;
    }
    const words = new Uint32Array(selection.words.length);
    for (let i = 0; i < selection.n; i++) {
      if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1 && (this.mask === null || this.mask[i] === 1)) words[i >>> 5] = ((words[i >>> 5] as number) | (1 << (i & 31))) >>> 0;
    }
    const before = this.effective.peek();
    const same = before !== null && before.n === selection.n && before.words.every((w, i) => w === words[i]);
    const effective: Selection = same ? before : { n: selection.n, words };
    if (!same) this.effective.value = effective;
    this.selected.value = countSelected(effective);
  }

  // ---- the selection ----

  private take(result: Selection): void {
    this.state.value = setSelection(this.state.value, { n: result.n, words: result.words });
    this.apply("selection");
  }

  clearSelection(): void {
    this.state.value = clearSelection(this.state.value);
    this.apply("selection");
  }

  /** The panel under a canvas pixel and the pixel in that panel, when the view is a flat one that can be picked on (CT-06: with no coordinates there is nothing to pick). */
  private at(x: number, y: number): { picker: PickerPort; key: string; view: { camera: Camera; size: { width: number; height: number } }; x: number; y: number } | null {
    const space = this.src.space();
    const view = this.src.view();
    if (this.src.picker === null || space === null || view === null || view.camera.kind !== "2d") return null;
    const panel = view.panels.find((p) => x >= p.x && x < p.x + p.width && y >= p.y && y < p.y + p.height);
    if (panel === undefined) return null;
    return { picker: this.src.picker, key: this.src.panelKey?.(view.panels.indexOf(panel)) ?? space.key, view: { camera: view.camera, size: { width: panel.width, height: panel.height } }, x: x - panel.x, y: y - panel.y };
  }

  /** The cells inside a polygon of canvas pixels (`x0, y0, x1, y1, ...`) become the selection; the panel is the one the polygon starts in. */
  async lasso(polygon: Float32Array): Promise<void> {
    const start = this.at(polygon[0] as number, polygon[1] as number);
    if (start === null) return;
    const local = new Float32Array(polygon.length);
    const dx = (polygon[0] as number) - start.x;
    const dy = (polygon[1] as number) - start.y;
    for (let i = 0; i < polygon.length; i += 2) {
      local[i] = (polygon[i] as number) - dx;
      local[i + 1] = (polygon[i + 1] as number) - dy;
    }
    this.take(await start.picker.lasso(start.key, start.view, local));
  }

  async box(box: Box): Promise<void> {
    const start = this.at(box.x0, box.y0);
    if (start === null) return;
    const dx = box.x0 - start.x;
    const dy = box.y0 - start.y;
    this.take(await start.picker.box(start.key, start.view, { x0: box.x0 - dx, y0: box.y0 - dy, x1: box.x1 - dx, y1: box.y1 - dy }));
  }

  /** The cell under a canvas pixel, `-1` for none, `NaN` when a newer question took over. */
  private async cellAt(x: number, y: number): Promise<number> {
    const at = this.at(x, y);
    if (at === null || at.picker.hover === undefined) return -1;
    const row = await at.picker.hover(at.key, at.view, at.x, at.y, HOVER_RADIUS);
    return row === SUPERSEDED ? Number.NaN : row;
  }

  /** The pointer moved over the canvas: the card of the cell under it, if any (PRJ-111). */
  async hoverAt(x: number, y: number): Promise<void> {
    const row = await this.cellAt(x, y);
    if (!Number.isNaN(row)) await this.card.hover(row, x, y);
  }

  /** A click: the cell under it becomes the selection and its card stays; a click on nothing closes the card (PRJ-112). */
  async clickAt(x: number, y: number): Promise<void> {
    const row = await this.cellAt(x, y);
    if (Number.isNaN(row)) return;
    if (row < 0) {
      this.card.close();
      return;
    }
    const words = new Uint32Array(Math.ceil(this.n / 32));
    words[row >>> 5] = (1 << (row & 31)) >>> 0;
    this.take({ n: this.n, words });
    await this.card.pin(row, x, y);
  }

  // ---- what the probe may ask ----

  selectionReport(): ReturnType<PageReport["selection"]> {
    const sel = this.state.value.selection;
    return sel === null ? { n: 0, rows: [], visibleN: 0 } : { n: countSelected(sel), rows: selectedRows(sel), visibleN: this.selected.value };
  }

  filtersReport(): ReturnType<PageReport["filters"]> {
    const s = this.state.value;
    return {
      hidden: {},
      active: s.filters.map((f) => (f.kind === "categorical" ? { kind: "categorical" as const, column: f.column, levels: f.levels.map((l) => this.groups.get(f.column)?.levels[l] ?? String(l)) } : { ...f })),
      pct: this.state.value.appearance.pct,
    };
  }

  /** The share of the cells that are drawn, in percent (Settings, Data): a share of the cells, the same ones every time. */
  setPct(pct: number): void {
    this.state.value = setAppearance(this.state.value, { pct });
    this.apply("mask");
  }

  /** The rows that are drawn, ascending. */
  drawnRows(): number[] {
    const m = this.mask;
    const out: number[] = [];
    for (let i = 0; i < this.n; i++) if (m === null || m[i] === 1) out.push(i);
    return out;
  }
}
