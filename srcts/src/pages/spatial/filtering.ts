// The hiding of colour levels, the filters and the palette of the Spatial page: they change the view state and the
// columns that the masks are made of, and ask the page to draw again. Split from the session so that it has room for the
// pictures (VIV-19); nothing here knows panels.
import type { Signal } from "@preact/signals";
import type { Dataset } from "@cnx/dataset";
import { levelColors } from "@cnx/derive";
import type { Column, Columns, NumericColumn } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import { removeFilter, setFilter, setHidden, toggleHidden } from "@cnx/state";
import type { Filter, ViewState } from "@cnx/state";
import { loadGroup, loadNumeric } from "../projection/data";
import type { FilterColumn, GroupData } from "../projection/data";

export interface FilteringHost {
  readonly state: Signal<ViewState>;
  readonly status: Signal<"loading" | "ready" | "error">;
  readonly groupData: Map<string, GroupData>;
  readonly filterable: readonly FilterColumn[];
  /** The column the panels are coloured by, or `null`. */
  colorColumn(): string | null;
  /** The page is gone or the data set closed: what arrives is dropped. */
  gone(): boolean;
  push(): void;
}

export class SessionFilters {
  /** The numeric columns a filter reads, by name. */
  readonly numbers = new Map<string, NumericColumn>();

  constructor(
    private readonly host: FilteringHost,
    private readonly dataset: Dataset,
    private readonly manifest: Manifest,
  ) {}

  toggleLevel(index: number): void {
    const column = this.host.colorColumn();
    if (column === null) return;
    this.host.state.value = toggleHidden(this.host.state.value, column, index);
    this.host.push();
  }

  isolateLevel(index: number): void {
    const column = this.host.colorColumn();
    const g = column === null ? undefined : this.host.groupData.get(column);
    if (column === null || g === undefined) return;
    const others = g.levels.map((_, i) => i).filter((i) => i !== index);
    const hidden = this.host.state.value.hidden[column] ?? [];
    const alone = others.every((i) => hidden.includes(i)) && !hidden.includes(index);
    this.host.state.value = setHidden(this.host.state.value, column, alone ? [] : others);
    this.host.push();
  }

  columnsMap(): Columns {
    const all = new Map<string, Column>(this.numbers);
    for (const [k, g] of this.host.groupData) all.set(k, g.column);
    return all;
  }

  levelsOf(column: string): readonly string[] {
    return this.host.groupData.get(column)?.levels ?? [];
  }

  async addFilter(column: string): Promise<void> {
    const info = this.host.filterable.find((c) => c.name === column);
    if (info === undefined || this.host.state.value.filters.some((f) => f.column === column)) return;
    const filter: Filter = info.kind === "categorical" ? { kind: "categorical", column, levels: info.levels.map((_, i) => i) } : { kind: "numeric", column, min: null, max: null };
    await this.keep(filter);
  }

  async changeFilter(filter: Filter): Promise<void> {
    if (!this.host.state.value.filters.some((f) => f.column === filter.column)) return;
    await this.keep(filter);
  }

  removeFilterOn(column: string): void {
    this.host.state.value = removeFilter(this.host.state.value, column);
    this.host.push();
  }

  private async keep(filter: Filter): Promise<void> {
    const column = filter.column;
    if (filter.kind === "categorical" && !this.host.groupData.has(column)) {
      const loaded = await loadGroup(this.dataset, this.manifest, column, this.host.state.value.palette[column]);
      if (this.host.gone()) return;
      this.host.groupData.set(column, loaded);
    } else if (filter.kind === "numeric" && !this.numbers.has(column)) {
      const loaded = await loadNumeric(this.dataset, this.manifest, column);
      if (this.host.gone()) return;
      this.numbers.set(column, loaded);
    }
    this.host.state.value = setFilter(this.host.state.value, filter);
    this.host.push();
  }

  usePalette(palette: Readonly<Record<string, readonly string[]>>): void {
    const mine = this.host.state.value.palette;
    const same = Object.keys(palette).length === Object.keys(mine).length && Object.entries(palette).every(([k, v]) => mine[k]?.length === v.length && v.every((c, i) => mine[k]?.[i] === c));
    if (same) return;
    this.host.state.value = { ...this.host.state.value, palette: Object.fromEntries(Object.entries(palette).map(([k, v]) => [k, [...v]])) };
    for (const [name, g] of this.host.groupData) {
      const meta = this.manifest.meta.find((m) => m.name === name);
      const given = meta?.kind === "categorical" ? (meta.colors ?? null) : null;
      g.colors = levelColors(g.levels.length, given, this.host.state.value.palette[name]);
    }
    if (this.host.status.value === "ready") this.host.push();
  }
}
