// The Projection page without a screen: the view state, what has been loaded for
// it, and what is told to the renderer. Changing the projection, the colour
// column, the point size, the opacity or the share of cells shown is a change
// of the state and of the renderer's small inputs; nothing goes to R, and the
// coordinates of a projection go to the GPU once (spec 8.4, P-01).
import { computed, signal } from "@preact/signals";
import type { ReadonlySignal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { computeMask, countShown, legendCounts, randomRank } from "@cnx/derive";
import type { Columns } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { Renderer } from "@cnx/render";
import { FLAG_HIDDEN, FLAG_SELECTED } from "@cnx/render";
import {
  defaultCamera3dFor,
  fitCamera,
  initialState,
  newPanel,
  setAppearance,
  setColorBy,
  setHidden,
  toggleHidden,
  setSpace,
  setCamera,
  sphereOf,
} from "@cnx/state";
import type { Appearance, ViewState } from "@cnx/state";
import type { LegendItem } from "@cnx/ui";
import { groupNames, initialChoice, loadGroup, loadSpace } from "./data";
import type { GroupData, SpaceData } from "./data";

export const PANEL_ID = "main";
/** Point size in CSS pixels when the data set says nothing. */
export const DEFAULT_POINT_SIZE = 4;

export type RendererPort = Pick<Renderer, "addSpace" | "removeSpace" | "setFlags" | "setOrder" | "setPanel" | "invalidate">;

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
  ) {
    this.projections = manifest.projections.map((p) => ({ id: p.id, name: p.name, dims: p.dims }));
    this.groups = groupNames(manifest);
    this.n = manifest.n_cells;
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
