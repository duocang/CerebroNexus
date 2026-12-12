// The card of a cell: what hovering a point shows, what clicking it keeps in
// place, and the record of every metadata column that "Details" opens
// (PRJ-111 to PRJ-113). Names and columns come from the store, once each.
import { signal } from "@preact/signals";
import type { Manifest } from "@cnx/protocol";
import type { Dataset } from "@cnx/dataset";
import type { ProbeCard } from "@cnx/bridge";
import { loadGroup, loadNumeric } from "./data";
import type { GroupData } from "./data";
import type { NumericColumn } from "@cnx/derive";

export type CardStage = ProbeCard["stage"];

export interface CardView {
  stage: CardStage;
  row: number;
  /** Where the point is on the panel, in pixels. */
  x: number;
  y: number;
  /** The barcode; `null` until the names are here. */
  title: string | null;
  summary: Array<[string, string]>;
  details: Array<[string, string]> | null;
}

const NONE: CardView = { stage: "none", row: -1, x: 0, y: 0, title: null, summary: [], details: null };

/** A number as a person reads it: no trailing noise of 32-bit floats. */
export const shownNumber = (v: number): string => (Number.isFinite(v) ? String(Number(v.toPrecision(7))) : "NA");

export interface CardSource {
  dataset: Dataset;
  manifest: Manifest;
  /** The colour column the card tells the value of. */
  colorColumn(): string | null;
  /** Where the cell is in the projection on show (`x, y` or `x, y, z`). */
  position(row: number): number[] | null;
  axes(): readonly string[];
}

export class CellCard {
  readonly view = signal<CardView>(NONE);
  private readonly groups = new Map<string, Promise<GroupData>>();
  private readonly numbers = new Map<string, Promise<NumericColumn>>();
  private latest = 0;

  constructor(private readonly src: CardSource) {}

  private group(name: string): Promise<GroupData> {
    let p = this.groups.get(name);
    if (p === undefined) {
      p = loadGroup(this.src.dataset, this.src.manifest, name);
      this.groups.set(name, p);
      p.catch(() => this.groups.delete(name));
    }
    return p;
  }

  private number(name: string): Promise<NumericColumn> {
    let p = this.numbers.get(name);
    if (p === undefined) {
      p = loadNumeric(this.src.dataset, this.src.manifest, name);
      this.numbers.set(name, p);
      p.catch(() => this.numbers.delete(name));
    }
    return p;
  }

  /** The value of a metadata column for a row, as text. */
  private async value(name: string, row: number): Promise<string> {
    const c = this.src.manifest.meta.find((m) => m.name === name);
    if (c === undefined) return "";
    if (c.kind === "numeric") return shownNumber(((await this.number(name)).values[row] as number) ?? Number.NaN);
    const g = await this.group(name);
    const code = g.column.codes[row] as number;
    return g.naLevel !== null && code === g.naLevel ? "NA" : (g.levels[code] ?? "");
  }

  /** The point under the pointer (`-1` for none). A pinned card does not follow. */
  async hover(row: number, x: number, y: number): Promise<void> {
    const now = this.view.value;
    if (now.stage === "pinned" || now.stage === "detail") return;
    if (row < 0) {
      if (now.stage !== "none") this.view.value = NONE;
      this.latest++;
      return;
    }
    if (now.stage === "hover" && now.row === row) {
      this.view.value = { ...now, x, y };
      return;
    }
    await this.show("hover", row, x, y);
  }

  /** Keeps the card of this point in place. */
  async pin(row: number, x: number, y: number): Promise<void> {
    await this.show("pinned", row, x, y);
  }

  private async show(stage: "hover" | "pinned", row: number, x: number, y: number): Promise<void> {
    const ticket = ++this.latest;
    this.view.value = { stage, row, x, y, title: null, summary: [], details: null };
    const column = this.src.colorColumn();
    const [names, value] = await Promise.all([this.src.dataset.cellNames(), column === null ? Promise.resolve(null) : this.value(column, row)]);
    const now = this.view.value;
    if (ticket !== this.latest || now.row !== row || now.stage === "none") return;
    this.view.value = { ...now, title: names[row] ?? String(row), summary: column === null || value === null ? [] : [[column, value]] };
  }

  /** Closes the card; the selection is not the card's to change. */
  close(): void {
    this.latest++;
    this.view.value = NONE;
  }

  /** The leave of the pointer takes a hover card away, not a pinned one. */
  leave(): void {
    if (this.view.value.stage === "hover") this.close();
  }

  /** Opens the whole record of the pinned cell: the barcode, the position and every metadata column. */
  async openDetails(): Promise<void> {
    const now = this.view.value;
    if (now.stage !== "pinned") return;
    const ticket = ++this.latest;
    const row = now.row;
    const meta = this.src.manifest.meta;
    const values = await Promise.all(meta.map((c) => this.value(c.name, row)));
    const names = await this.src.dataset.cellNames();
    const at = this.src.position(row);
    if (ticket !== this.latest || this.view.value.row !== row || this.view.value.stage !== "pinned") return;
    const axes = this.src.axes();
    const where: Array<[string, string]> = at === null ? [] : at.map((v, i) => [axes[i] ?? ["x", "y", "z"][i] ?? `axis ${i + 1}`, shownNumber(v)]);
    this.view.value = { ...this.view.value, stage: "detail", title: names[row] ?? String(row), details: [["Barcode", names[row] ?? String(row)], ...where, ...meta.map((c, i): [string, string] => [c.name, values[i] as string])] };
  }

  /** Back from the record to the pinned card. */
  closeDetails(): void {
    const now = this.view.value;
    if (now.stage === "detail") this.view.value = { ...now, stage: "pinned", details: null };
  }

  report(): ProbeCard {
    const v = this.view.value;
    return {
      stage: v.stage,
      row: v.row,
      title: v.title,
      values: Object.fromEntries(v.summary),
      details: v.details === null ? null : Object.fromEntries(v.details),
    };
  }
}
