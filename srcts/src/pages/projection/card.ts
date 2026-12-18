// The card of a cell: what hovering a point shows, what clicking it keeps in
// place, and the record of every metadata column that "Details" opens
// (PRJ-111 to PRJ-113). Names and columns come from the store, once each.
import { signal } from "@preact/signals";
import type { Manifest } from "@cnx/protocol";
import type { Dataset } from "@cnx/dataset";
import type { ProbeCard } from "@cnx/bridge";
import { ColumnReader, shownNumber } from "./columnreader";

export { shownNumber };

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
  /** The same record in the sections the dialog shows (Position, Meta data, ...); `null` until it is opened. */
  sections: CardSection[] | null;
  /** What the dialog is called: the value of the colour column, or "Cell". */
  heading: string;
  /** Written before the title on the card ("Cell: "). */
  lead: string;
}

export interface CardSection {
  title: string;
  rows: Array<[string, string]>;
}

const NONE: CardView = { stage: "none", row: -1, x: 0, y: 0, title: null, summary: [], details: null, sections: null, heading: "Cell", lead: "" };

export interface CardSource {
  dataset: Dataset;
  manifest: Manifest;
  /** The colour column the card tells the value of. */
  colorColumn(): string | null;
  /** Where the cell is in the projection on show (`x, y` or `x, y, z`). */
  position(row: number): number[] | null;
  axes(): readonly string[];
  /** More rows of the card that the page knows without reading anything, such as the expression of the genes it shows (EXP-C-11); they follow the colour column's. */
  extra?(row: number): Array<[string, string]>;
  /** The columns, shared with whoever else shows them; one of its own if not given. */
  reader?: ColumnReader;
  /** What the card tells of a cell instead of the colour column's value (a page whose points have values of their own). */
  summary?(row: number): Promise<Array<[string, string]>> | Array<[string, string]>;
  /** The title of the card, instead of the cell's name; `null` for the name. */
  title?(row: number): string | null;
  /** The card has a record of the cell to open (default yes). */
  details?: boolean;
  /** Rows only the record of the cell has, besides the metadata columns: the size of the clone of the cell, say. */
  record?(row: number): Array<[string, string]>;
  /** Written before the title on the card ("Cell: "); nothing by default. */
  titleLead?: string;
}

export class CellCard {
  readonly view = signal<CardView>(NONE);
  /** The card has a record of the cell to open. */
  readonly hasRecord: boolean;
  private readonly reader: ColumnReader;
  private latest = 0;

  constructor(private readonly src: CardSource) {
    this.reader = src.reader ?? new ColumnReader(src.dataset, src.manifest);
    this.hasRecord = src.details !== false;
  }

  /** The value of a metadata column for a row, as text. */
  private value(name: string, row: number): Promise<string> {
    return this.reader.value(name, row);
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
    this.view.value = { stage, row, x, y, title: null, summary: [], details: null, sections: null, heading: "Cell", lead: this.src.titleLead ?? "" };
    const column = this.src.colorColumn();
    const own = this.src.summary;
    const result = await Promise.all([
      this.src.dataset.cellNames(),
      own !== undefined ? Promise.resolve(own(row)) : column === null ? Promise.resolve(null) : this.value(column, row),
    ]).catch((error: unknown) => {
      // Switching datasets cancels a pending barcode or metadata read.
      if (this.src.dataset.closed && error instanceof DOMException && error.name === "AbortError") return null;
      throw error;
    });
    if (result === null) return;
    const [names, value] = result;
    const now = this.view.value;
    if (ticket !== this.latest || now.row !== row || now.stage === "none") return;
    const base: Array<[string, string]> = Array.isArray(value) ? value : column === null || value === null ? [] : [[column, value]];
    this.view.value = { ...now, title: this.src.title?.(row) ?? names[row] ?? String(row), summary: [...base, ...(this.src.extra?.(row) ?? [])] };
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
    const barcode = names[row] ?? String(row);
    const own = [...(this.src.extra?.(row) ?? []), ...(this.src.record?.(row) ?? [])];
    const metaRows = meta.map((c, i): [string, string] => [c.name, values[i] as string]);
    const sections: CardSection[] = [];
    if (where.length > 0) sections.push({ title: "Position", rows: where });
    if (own.length > 0) sections.push({ title: "Details", rows: own });
    if (metaRows.length > 0) sections.push({ title: "Meta data", rows: metaRows });
    const named = this.src.colorColumn();
    const colour = named === null ? undefined : this.view.value.summary.find(([k]) => k === named)?.[1];
    this.view.value = { ...this.view.value, stage: "detail", title: barcode, heading: colour ?? "Cell", sections, details: [["Barcode", barcode], ...where, ...own, ...metaRows] };
  }

  /** Closes the record; the card of the cell goes with it (the old Viewer's dialog un-pins the card when it opens). */
  closeDetails(): void {
    if (this.view.value.stage === "detail") this.close();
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
