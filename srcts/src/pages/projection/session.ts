// The Projection page without a screen: the view state, what has been loaded for
// it, and what is told to the renderer. Changing the projection, the colour
// column, the point size, the opacity or the share of cells shown is a change
// of the state and of the renderer's small inputs; nothing goes to R, and the
// coordinates of a projection go to the GPU once (spec 8.4, P-01).
import { computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { computeMask, countShown, legendCounts, randomRank, selectionLevelCounts } from "@cnx/derive";
import type { Columns } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { Box, Picker } from "@cnx/interact";
import type { Renderer } from "@cnx/render";
import { FLAG_HIDDEN, FLAG_SELECTED } from "@cnx/render";
import {
  clearSelection,
  countSelected,
  defaultCamera3dFor,
  fitCamera,
  fitScale,
  initialState,
  newPanel,
  orbit,
  pan3,
  panBy,
  selectedRows,
  setAppearance,
  setCamera,
  setColorBy,
  setHidden,
  setSelection,
  setSpace,
  sphereOf,
  toggleHidden,
  zoomAt,
  zoomAt3,
} from "@cnx/state";
import type { Appearance, Camera, Selection, ViewState } from "@cnx/state";
import type { LegendItem } from "@cnx/ui";
import { groupNames, initialChoice, loadGroup, loadSpace } from "./data";
import type { GroupData, SpaceData } from "./data";

export const PANEL_ID = "main";
/** Point size in CSS pixels when the data set says nothing. */
export const DEFAULT_POINT_SIZE = 4;

export type RendererPort = Pick<Renderer, "addSpace" | "removeSpace" | "setFlags" | "setOrder" | "setPanel" | "invalidate">;

/** What the session uses of the picker; the page gives the real one, a test its own. */
export type PickerPort = Pick<Picker, "setSpace" | "dropSpace" | "setSkip" | "lasso" | "box">;

export type Tool = "lasso" | "box" | "pan" | "rotate";

/** A row of the selection's composition card (PRJ-124). */
export interface CompositionRow {
  label: string;
  color: string;
  count: number;
  percent: number;
}

export interface Size {
  width: number;
  height: number;
}

export class ProjectionSession {
  readonly state = signal<ViewState>(initialState("", "projection"));
  readonly status = signal<"loading" | "ready" | "error">("loading");
  readonly error = signal<string | null>(null);
  readonly projections: { id: string; name: string; dims: number }[];
  readonly groups: string[];
  /** Cells in the data set. */
  readonly n: number;
  /** The point size the data set asks for, and the share and opacity. */
  readonly base: { pointSize: number; opacity: number };
  readonly pointSize: ReadonlySignal<number>;
  /** The levels of the colour column with their colours and the cells shown in each (PRJ-101). */
  readonly legend = signal<LegendItem[]>([]);
  /** Cells drawn, after hidden levels, filters and the share shown (PRJ-127). */
  readonly shown = signal(0);
  readonly tool = signal<Tool>("lasso");
  /** The selected cells that are drawn: a hidden level is not counted (PRJ-102). */
  readonly selected = signal(0);
  /** The selection's make-up by the cell-type column, the biggest five and the rest (PRJ-124). */
  readonly composition = signal<CompositionRow[]>([]);
  /** The column the composition is over. */
  readonly compositionColumn: string | null;
  /** Coordinates uploaded so far (by projection id): a count, for tests and the probe. */
  readonly uploads: string[] = [];

  private readonly spaces = new Map<string, SpaceData>();
  private readonly groupData = new Map<string, GroupData>();
  private rank: Uint32Array;
  private size: Size = { width: 600, height: 400 };
  private latest = 0;
  private disposed = false;

  constructor(
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
    private readonly renderer: RendererPort,
    private readonly picker: PickerPort | null = null,
  ) {
    this.projections = manifest.projections.map((p) => ({ id: p.id, name: p.name, dims: p.dims }));
    this.groups = groupNames(manifest);
    this.n = manifest.n_cells;
    this.compositionColumn = this.groups.includes("cell_type") ? "cell_type" : null;
    this.compositionColumn = this.groups.includes("cell_type") ? "cell_type" : null;
    this.base = {
      pointSize: manifest.defaults?.point_size ?? DEFAULT_POINT_SIZE,
      opacity: manifest.defaults?.point_opacity ?? 1,
    };
    this.rank = randomRank(manifest.n_cells, dataset.fingerprint);
    this.pointSize = computed(() => this.base.pointSize * this.state.value.appearance.pointSize);
  }

  /** The loaded data of the colour column, if it is loaded. */
  group(name: string): GroupData | undefined {
    return this.groupData.get(name);
  }

  /** Opens on the author's projection and colour column. */
  async open(): Promise<void> {
    const choice = initialChoice(this.manifest);
    const ds = this.dataset.fingerprint;
    const s0 = initialState(ds, "projection", [newPanel({ kind: "projection", id: choice.projection }, choice.group === null ? { kind: "none" } : { kind: "meta", column: choice.group })]);
    this.state.value = setAppearance(s0, { opacity: this.base.opacity });
    await this.refresh();
  }

  resize(size: Size): void {
    this.size = size;
    this.push();
  }

  async setProjection(id: string): Promise<void> {
    this.state.value = setSpace(this.state.value, 0, { kind: "projection", id });
    await this.refresh();
  }

  async setColumn(name: string): Promise<void> {
    this.state.value = setColorBy(this.state.value, 0, { kind: "meta", column: name });
    await this.refresh();
  }

  /** Hides the level at `index` of the colour column, or shows it again (PRJ-102). */
  toggleLevel(index: number): void {
    const column = this.colorColumn();
    if (column === null) return;
    this.state.value = toggleHidden(this.state.value, column, index);
    this.push();
  }

  /** Keeps only this level; when it already is the only one shown, shows them all. */
  isolateLevel(index: number): void {
    const column = this.colorColumn();
    const g = column === null ? undefined : this.groupData.get(column);
    if (column === null || g === undefined) return;
    const others = g.levels.map((_, i) => i).filter((i) => i !== index);
    const hidden = this.state.value.hidden[column] ?? [];
    const alone = others.every((i) => hidden.includes(i)) && !hidden.includes(index);
    this.state.value = setHidden(this.state.value, column, alone ? [] : others);
    this.push();
  }

  private colorColumn(): string | null {
    const by = this.state.value.panels[0]?.colorBy;
    return by !== undefined && by.kind === "meta" ? by.column : null;
  }

  setAppearance(patch: Partial<Appearance>): void {
    this.state.value = setAppearance(this.state.value, patch);
    this.push();
  }

  dispose(): void {
    this.disposed = true;
    this.latest++;
  }

  // ---- the view: moving, zooming (PRJ-131, PRJ-132) ----

  private camera(): Camera | undefined {
    return this.state.value.panels[0]?.camera;
  }

  private space(): SpaceData | undefined {
    const id = this.state.value.panels[0]?.space.id;
    return id === undefined ? undefined : this.spaces.get(id);
  }

  private move(camera: Camera): void {
    this.state.value = setCamera(this.state.value, 0, camera);
    this.push();
  }

  /** Drag the picture by screen pixels. */
  panPixels(dx: number, dy: number): void {
    const cam = this.camera();
    const sp = this.space();
    if (cam === undefined || sp === undefined) return;
    if (cam.kind === "2d") this.move(panBy(cam, sp.bounds, this.size, false, dx, dy));
    else if (sp.z !== null) this.move(pan3(cam, sphereOf(sp.xy, sp.z), this.size, dx, dy));
  }

  /** Turn a 3D picture (a 2D one is not turned). */
  rotatePixels(dx: number, dy: number): void {
    const cam = this.camera();
    if (cam !== undefined && cam.kind === "3d") this.move(orbit(cam, dx, dy));
  }

  /** Zoom by `factor` about a panel pixel (the centre when none is given). */
  zoom(factor: number, px = this.size.width / 2, py = this.size.height / 2): void {
    const cam = this.camera();
    const sp = this.space();
    if (cam === undefined || sp === undefined) return;
    if (cam.kind === "2d") this.move(zoomAt(cam, sp.bounds, this.size, false, px, py, factor));
    else if (sp.z !== null) this.move(zoomAt3(cam, sphereOf(sp.xy, sp.z), this.size, px, py, factor));
  }

  /** Back to the whole picture. */
  resetView(): void {
    const sp = this.space();
    if (sp === undefined) return;
    this.move(sp.z === null ? fitCamera(sp.bounds) : defaultCamera3dFor(sphereOf(sp.xy, sp.z)));
  }

  /** Zoom to the selected cells (PRJ-122); a 3D view is left as it is. */
  focusSelection(): void {
    const sel = this.state.value.selection;
    const cam = this.camera();
    const sp = this.space();
    if (sel === null || cam === undefined || cam.kind !== "2d" || sp === undefined) return;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (const r of selectedRows(sel)) {
      const x = sp.xy[r * 2] as number;
      const y = sp.xy[r * 2 + 1] as number;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    if (x0 === Infinity) return;
    const w = Math.max(x1 - x0, 1e-9);
    const h = Math.max(y1 - y0, 1e-9);
    const zoom = (Math.min(this.size.width / w, this.size.height / h) * 0.9) / fitScale(sp.bounds, this.size);
    this.move({ ...cam, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom: Math.min(Math.max(zoom, 0.1), 1e5) });
  }

  // ---- the selection (PRJ-121 to PRJ-124) ----

  private view(): { camera: Camera; size: Size } | null {
    const camera = this.camera();
    return camera === undefined ? null : { camera, size: this.size };
  }

  private take(result: Selection): void {
    this.state.value = setSelection(this.state.value, { n: result.n, words: result.words });
    this.push();
  }

  private currentKey(): string | null {
    const id = this.state.value.panels[0]?.space.id;
    return id === undefined ? null : this.spaceKey(id);
  }

  /** The cells inside a polygon of panel pixels (`x0, y0, x1, y1, ...`) become the selection. */
  async lasso(polygon: Float32Array): Promise<void> {
    const key = this.currentKey();
    const view = this.view();
    // a 3D picture shows a selection but does not make one (PRJ-121)
    if (this.picker === null || key === null || view === null || view.camera.kind === "3d") return;
    this.take(await this.picker.lasso(key, view, polygon));
  }

  async box(box: Box): Promise<void> {
    const key = this.currentKey();
    const view = this.view();
    if (this.picker === null || key === null || view === null || view.camera.kind === "3d") return;
    this.take(await this.picker.box(key, view, box));
  }

  clearSelection(): void {
    this.state.value = clearSelection(this.state.value);
    this.push();
  }

  /** Loads what the state asks for (a newer ask makes an older one give up), then draws. */
  private async refresh(): Promise<void> {
    const ticket = ++this.latest;
    const panel = this.state.value.panels[0];
    if (panel === undefined) return;
    this.status.value = "loading";
    try {
      const spaceId = panel.space.id;
      const column = panel.colorBy.kind === "meta" ? panel.colorBy.column : null;
      const [space, group] = await Promise.all([
        this.spaces.get(spaceId) ?? loadSpace(this.dataset, this.manifest, spaceId),
        column === null ? null : (this.groupData.get(column) ?? loadGroup(this.dataset, this.manifest, column, this.state.value.palette[column])),
      ]);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      if (!this.spaces.has(spaceId)) {
        this.spaces.set(spaceId, space);
        this.renderer.addSpace(this.spaceKey(spaceId), { xy: space.xy, rank: this.rank, bounds: space.bounds, yDown: false, ...(space.z === null ? {} : { z: space.z }) });
        this.uploads.push(spaceId);
        this.picker?.setSpace({ id: this.spaceKey(spaceId), xy: space.xy, z: space.z, rows: null, total: this.n, bounds: space.bounds, yDown: false });
      }
      if (group !== null) this.groupData.set(group.name, group);
      // a new space starts at the full view
      const cam = this.state.value.panels[0]?.camera;
      const wanted = space.dims === 3 ? "3d" : "2d";
      if (cam === undefined || cam.kind !== wanted || this.viewedSpace !== spaceId) {
        const camera = space.z === null ? fitCamera(space.bounds) : defaultCamera3dFor(sphereOf(space.xy, space.z));
        this.state.value = setCamera(this.state.value, 0, camera);
      }
      this.viewedSpace = spaceId;
      this.status.value = "ready";
      this.error.value = null;
      this.push();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  private viewedSpace: string | null = null;

  /** The selection restricted to the cells that are drawn, counted, and its make-up by the cell-type column. */
  private summarise(selection: Selection | null, shown: Uint8Array, columns: Columns): void {
    if (selection === null) {
      this.selected.value = 0;
      this.composition.value = [];
      return;
    }
    const words = new Uint32Array(selection.words.length);
    for (let i = 0; i < selection.n; i++) {
      if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1 && shown[i] === 1) words[i >>> 5] = ((words[i >>> 5] as number) | (1 << (i & 31))) >>> 0;
    }
    const effective: Selection = { n: selection.n, words };
    const count = countSelected(effective);
    this.selected.value = count;
    const name = this.compositionColumn ?? this.colorColumn();
    const g = name === null ? undefined : this.groupData.get(name);
    if (g === undefined) {
      this.composition.value = [];
      // the column is loaded once, then the card fills in
      if (name !== null && count > 0) void loadGroup(this.dataset, this.manifest, name, this.state.value.palette[name]).then((loaded) => {
        if (this.disposed || this.dataset.closed) return;
        this.groupData.set(name, loaded);
        this.push();
      }, () => undefined);
      return;
    }
    void columns;
    const per = selectionLevelCounts(g.column, effective);
    const rows = Array.from(per, (c, i) => ({ label: g.levels[i] as string, color: g.colors[i] as string, count: c, percent: 0 }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
    const top = rows.slice(0, 5);
    const rest = rows.slice(5).reduce((a, r) => a + r.count, 0);
    if (rest > 0) top.push({ label: "Other", color: "#9ca3af", count: rest, percent: 0 });
    this.composition.value = top.map((r) => ({ ...r, percent: count === 0 ? 0 : (r.count / count) * 100 }));
  }

  private spaceKey(id: string): string {
    return `${this.dataset.fingerprint}:${id}`;
  }

  /** Tells the renderer the current state; cheap, and only what changed is uploaded. */
  private push(): void {
    const s = this.state.value;
    const panel = s.panels[0];
    if (panel === undefined || this.status.value !== "ready") return;
    const space = this.spaces.get(panel.space.id);
    if (space === undefined) return;
    const key = this.spaceKey(space.id);
    const columns: Columns = new Map([...this.groupData].map(([k, g]) => [k, g.column]));
    const n = this.manifest.n_cells;
    // the share of cells shown is the renderer's: flags carry only hidden and selected
    const mask = computeMask(n, s.hidden, s.filters, { pct: 100 }, columns, this.rank);
    const flags = new Uint8Array(n);
    for (let i = 0; i < n; i++) if (mask[i] === 0) flags[i] = FLAG_HIDDEN;
    if (s.selection !== null) {
      const w = s.selection.words;
      for (let i = 0; i < n; i++) if (((w[i >>> 5] as number) >>> (i & 31)) & 1) flags[i] = (flags[i] as number) | FLAG_SELECTED;
    }
    this.renderer.setFlags(key, flags);
    const group = panel.colorBy.kind === "meta" ? this.groupData.get(panel.colorBy.column) : undefined;
    const coloring = group === undefined
      ? ({ kind: "none", color: "#6b7280" } as const)
      : ({ kind: "cat", codes: group.column.codes as Uint8Array | Uint16Array, colors: group.colors, hidden: s.hidden[group.name] ?? [] } as const);
    this.renderer.setPanel(PANEL_ID, {
      space: key,
      rect: { x: 0, y: 0, width: this.size.width, height: this.size.height },
      camera: panel.camera,
      coloring,
      size: this.base.pointSize * s.appearance.pointSize,
      opacity: s.appearance.opacity,
      share: s.appearance.pct / 100,
    });
    this.renderer.invalidate(PANEL_ID);
    // what the legend and the status line say counts the cells that are drawn
    const shown = s.appearance.pct === 100 ? mask : computeMask(n, s.hidden, s.filters, s.appearance, columns, this.rank);
    this.shown.value = countShown(shown);
    // points not drawn are not picked either
    if (this.picker !== null) {
      const skip = new Uint8Array(n);
      for (let i = 0; i < n; i++) skip[i] = shown[i] === 1 ? 0 : 1;
      this.picker.setSkip(key, skip);
    }
    this.summarise(s.selection, shown, columns);
    this.legend.value =
      group === undefined
        ? []
        : Array.from(legendCounts(group.column, shown), (count, i) => ({
            label: group.levels[i] as string,
            color: group.colors[i] as string,
            count,
            hidden: (s.hidden[group.name] ?? []).includes(i),
          }));
  }
}
