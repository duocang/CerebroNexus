// Split by on the Projection page (PJ-05): the cells of one projection drawn once for each level of a grouping
// column, side by side, coloured by the colour column. Every panel holds all the cells of the projection and
// skips those of the other levels, so the selection, the filters, the hidden levels and the picker are the
// ones of the page's common machinery (`ScatterSession`). One panel for the first hundred levels at most.
import type { LegendGroups } from "@cnx/ui";
import { signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { capPanels } from "@cnx/layout";
import type { LayoutSpec } from "@cnx/layout";
import type { Manifest } from "@cnx/protocol";
import type { ProbePanel } from "@cnx/bridge";
import type { SpaceRef, ViewState } from "@cnx/state";
import type { Tokens } from "@cnx/ui";
import { loadSpace } from "./data";
import type { Projection, SpaceData } from "./data";
import type { PickerPort } from "./session";
import { ScatterSession } from "../scatter/session";
import type { ScatterRenderer } from "../scatter/session";
import type { Panel, Paint, PointSet } from "../scatter/types";

/** What the single panel hands over when the page is split: what the split goes on showing. */
export interface Handoff {
  projection: string;
  column: string | null;
  by: string;
  state: ViewState;
  everyPanel: boolean;
}

/** The choices of Columns: as many as fit, or this many. */
export const COLUMN_CHOICES: readonly (number | "auto")[] = ["auto", 1, 2, 3, 4, 5, 6, 7, 8];

export class ProjectionSplit extends ScatterSession {
  readonly projections: readonly Projection[];
  readonly projection = signal<string | null>(null);
  /** The column the points are coloured by. */
  readonly column = signal<string | null>(null);
  /** The grouping column the panels are made from. */
  readonly by = signal<string | null>(null);
  readonly columns = signal<number | "auto">("auto");
  /** Zoom and pan every panel together (the old Viewer's default). */
  readonly sync = signal(true);
  readonly square = signal(false);
  readonly everyPanel = signal(false);
  private readonly spaces = new Map<string, Promise<SpaceData>>();
  private readonly paints = new Map<string, Paint>();

  constructor(dataset: Dataset, manifest: Manifest, renderer: ScatterRenderer, picker: PickerPort | null, tokens: Tokens) {
    super(dataset, manifest, renderer, picker, tokens, "projection");
    this.projections = manifest.projections.filter((p) => p.dims === 2);
  }

  /** Opens on what the single panel showed: its projection, colour column, appearance, filters, hidden levels and selection. */
  async open(from: Handoff): Promise<void> {
    const projection = this.projections.find((p) => p.id === from.projection) ?? this.projections[0];
    if (projection === undefined) {
      this.status.value = "error";
      this.error.value = "Split by needs a two-dimensional projection, and this data set has none.";
      return;
    }
    this.projection.value = projection.id;
    this.column.value = from.column;
    this.by.value = from.by;
    this.everyPanel.value = from.everyPanel;
    const s = from.state;
    this.state.value = { ...this.state.value, appearance: s.appearance, hidden: s.hidden, selection: s.selection };
    for (const f of s.filters) {
      await this.addFilter(f.column);
      await this.changeFilter(f);
    }
    await this.rebuild();
  }

  async setProjection(id: string): Promise<void> {
    if (id === this.projection.value || !this.projections.some((p) => p.id === id)) return;
    this.projection.value = id;
    await this.rebuild();
  }

  async setColumn(column: string): Promise<void> {
    if (column === this.column.value || !this.groups.includes(column)) return;
    this.column.value = column;
    await this.rebuild();
  }

  async setBy(column: string): Promise<void> {
    if (column === this.by.value || !this.groups.includes(column)) return;
    this.by.value = column;
    await this.rebuild();
  }

  setColumns(columns: number | "auto"): void {
    this.columns.value = columns;
    this.push();
  }

  setSync(on: boolean): void {
    this.sync.value = on;
  }

  setBorder(on: boolean): void {
    this.border.value = on;
    this.push();
  }

  setSquare(on: boolean): void {
    this.square.value = on;
    this.push();
  }

  async setEveryPanel(on: boolean): Promise<void> {
    if (on === this.everyPanel.value) return;
    this.everyPanel.value = on;
    await this.rebuild();
  }

  private hasGpu(): boolean {
    return !(this.renderer.device?.software ?? false);
  }

  private async rebuild(): Promise<void> {
    const projection = this.projection.value;
    const by = this.by.value;
    if (projection === null || by === null) return;
    const colour = this.column.value;
    const ticket = ++this.latest;
    this.status.value = "loading";
    try {
      let space = this.spaces.get(projection);
      if (space === undefined) {
        space = loadSpace(this.dataset, this.manifest, projection);
        this.spaces.set(projection, space);
        space.catch(() => this.spaces.delete(projection));
      }
      const [data] = await Promise.all([space, this.loadedGroup(by), colour === null ? Promise.resolve(null) : this.loadedGroup(colour)]);
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.build(projection, data);
      this.status.value = "ready";
      this.error.value = null;
      this.push();
    } catch (e) {
      if (ticket !== this.latest || this.disposed || this.dataset.closed) return;
      this.status.value = "error";
      this.error.value = e instanceof Error ? e.message : String(e);
    }
  }

  private readonly splitGroups = signal<LegendGroups | undefined>(undefined);

  legendGroups(): LegendGroups | undefined {
    return this.by.value === this.column.value ? undefined : this.splitGroups.value;
  }

  private build(projection: string, data: SpaceData): void {
    const by = this.by.value as string;
    const split = this.groupData.get(by);
    const colour = this.column.value;
    const group = colour === null ? undefined : this.groupData.get(colour);
    if (split === undefined) return;
    const codes = split.column.codes as Uint8Array | Uint16Array;
    const used = usedLevels(codes, split.levels.length);
    this.splitGroups.value = {
      title: by,
      items: used.map((k) => ({ label: split.levels[k] as string, color: split.colors[k] as string })),
    };
    const panels: Panel[] = [];
    this.paints.clear();
    for (const k of used) {
      const id = `split:${k}`;
      const set: PointSet = { key: `split:${projection}:${k}`, n: this.n, rows: null, xy: data.xy, bounds: data.bounds, yDown: false, rank: this.rank };
      const skip = new Uint8Array(this.n);
      for (let i = 0; i < this.n; i++) if (codes[i] !== k) skip[i] = 1;
      panels.push({ id, set, label: split.levels[k] as string });
      this.paints.set(id, {
        cat:
          group === undefined || colour === null
            ? null
            : { key: colour, title: colour, codes: group.column.codes as Uint8Array | Uint16Array, levels: group.levels, colors: group.colors },
        skip,
      });
    }
    const cap = capPanels(panels.length, this.hasGpu(), this.everyPanel.value);
    const shown = panels.slice(0, cap.shown);
    this.notice.value = cap.notice;
    const spaceOf = (_p: Panel): SpaceRef => ({ kind: "projection", id: projection });
    this.setPanels(shown, colour === null ? { kind: "none" } : { kind: "meta", column: colour }, spaceOf);
  }

  /** The legend and the counts are of the cells of every panel together. */
  protected override readonly pooledCounts = true;

  protected override layoutSpec(count: number): LayoutSpec {
    return {
      mode: count <= 1 ? "single" : "grid",
      count,
      columns: this.columns.value,
      aspect: 1,
      fit: count <= 1 || !this.square.value ? "container" : "aspect",
      minWidth: 200,
    };
  }

  /** Zooming or moving one panel does the same to all of them while Sync zoom is on. */
  protected override targets(id: string): string[] {
    return this.sync.value ? this.panels.value.map((p) => p.id) : [id];
  }

  override paintOf(panel: Panel): Paint {
    return this.paints.get(panel.id) ?? { cat: null };
  }

  override probeOf(_panel: Panel): Partial<ProbePanel> {
    const p = this.projections.find((q) => q.id === this.projection.value);
    return { space: `projection:${p?.id ?? ""}` };
  }

  /** What the page hands back when the split is taken away. */
  handback(): { column: string | null; state: ViewState } {
    return { column: this.column.value, state: this.state.value };
  }

  override controls(): Record<string, unknown> {
    return {
      ...super.controls(),
      splitBy: this.by.value,
      splitChoices: this.groups,
      columns: this.columns.value,
      syncZoom: this.sync.value,
      keepSquare: this.square.value,
      notice: this.notice.value,
    };
  }
}

/** Levels present in this point set, in the order of the source column. */
export function usedLevels(codes: ArrayLike<number>, levels: number): number[] {
  const present = new Uint8Array(levels);
  for (let i = 0; i < codes.length; i++) {
    const code = codes[i] as number;
    if (code < levels) present[code] = 1;
  }
  return Array.from(present.keys()).filter((i) => present[i] === 1);
}
