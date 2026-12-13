// The table of the selected cells (PRJ-006, PRJ-007): the columns are read
// when they are chosen, only the rows in view become cells on the page, and a
// file of the whole table is made by R on request (spec 8.6, 9.3).
import { signal } from "@preact/signals";
import type { Bridge } from "@cnx/bridge";
import type { ProbeFileExport, ProbeTable } from "@cnx/bridge";
import type { Manifest } from "@cnx/protocol";
import type { Dataset } from "@cnx/dataset";
import { encodeSelection } from "@cnx/bridge";
import type { Selection } from "@cnx/state";
import type { ColumnReader } from "./columnreader";

/** The name of the cell names among the columns; R writes the header `barcode` for it. */
export const CELL_COLUMN = "@cell";
export type TableFormat = "csv" | "xlsx";

/** Columns shown the first time the table opens, besides the barcode. */
const FIRST_COLUMNS = 3;

/** Columns the page holds in memory and the metadata does not have, such as the expression of the genes on show (EXP-024). */
export interface ExtraColumns {
  /** Their names now, in the order they are listed. */
  names(): readonly string[];
  /** The text of a row, for one of the names. */
  text(name: string, row: number): string;
  /** What R is asked to write for each name: the genes whose mean it is, and the feature space. */
  recipe(): { space: string; columns: Record<string, string[]> };
}

export interface TableSource {
  dataset: Dataset;
  manifest: Manifest;
  reader: ColumnReader;
  /** The selected cells that are drawn; `null` for no selection. */
  selection(): Selection | null;
  /** Told of every file R made. */
  exported(file: ProbeFileExport): void;
  extra?: ExtraColumns;
}

/** The rows of a selection, ascending. */
export function rowsOf(sel: Selection): Uint32Array {
  let count = 0;
  for (let i = 0; i < sel.n; i++) if (((sel.words[i >>> 5] as number) >>> (i & 31)) & 1) count++;
  const out = new Uint32Array(count);
  let k = 0;
  for (let i = 0; i < sel.n; i++) if (((sel.words[i >>> 5] as number) >>> (i & 31)) & 1) out[k++] = i;
  return out;
}

function saveFile(url: string, name: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export class SelectionTable {
  readonly open = signal(false);
  /** The columns chosen, in the order they are shown and written. */
  readonly columns = signal<string[]>([]);
  /** Counts up whenever more of the table is loaded, so a view of it draws again. */
  readonly version = signal(0);
  readonly busy = signal<TableFormat | null>(null);
  readonly error = signal<string | null>(null);
  /** Columns being read now. */
  private readonly reading = signal(0);
  private readonly texts = new Map<string, (row: number) => string>();
  private names: readonly string[] | null = null;
  private rowsFor: { sel: Selection; rows: Uint32Array } | null = null;
  /** The extra columns the table listed the last time, so that the ones that went away are taken out. */
  private extras: readonly string[] = [];
  private latest = 0;
  /** What hands a file to the browser to save; a test puts its own here. */
  saver: (url: string, name: string) => void = saveFile;

  constructor(private readonly src: TableSource) {
    const named = src.manifest.groups.columns.length > 0 ? src.manifest.groups.columns : src.manifest.meta.map((m) => m.name);
    this.columns.value = [CELL_COLUMN, ...named.slice(0, FIRST_COLUMNS)];
  }

  /** Every column the table can show, in the order the choice lists them. */
  choices(): Array<{ value: string; label: string }> {
    return [{ value: CELL_COLUMN, label: "Barcode" }, ...this.src.manifest.meta.map((m) => ({ value: m.name, label: m.name })), ...(this.src.extra?.names() ?? []).map((n) => ({ value: n, label: n }))];
  }

  /**
   * The extra columns changed (other genes on show): the ones that went away leave the table, the new ones join it at the end.
   * The page calls this when what it shows changes; the cells of the rows are read from memory, nothing is requested.
   */
  syncExtra(): void {
    const now = this.src.extra?.names() ?? [];
    const keep = this.columns.value.filter((c) => !this.extras.includes(c) || now.includes(c));
    const next = [...keep, ...now.filter((c) => !keep.includes(c) && !this.extras.includes(c))];
    // columns that were taken out by hand stay out; the ones that are new are added
    this.extras = [...now];
    if (next.length === 0) next.push(CELL_COLUMN);
    const same = next.length === this.columns.value.length && next.every((c, i) => c === this.columns.value[i]);
    if (!same) this.columns.value = next;
    this.version.value++;
  }

  /** The rows of the table: the selected cells that are drawn. */
  rows(): Uint32Array {
    const sel = this.src.selection();
    if (sel === null) return new Uint32Array(0);
    if (this.rowsFor === null || this.rowsFor.sel !== sel) this.rowsFor = { sel, rows: rowsOf(sel) };
    return this.rowsFor.rows;
  }

  private isExtra(name: string): boolean {
    return this.src.extra?.names().includes(name) ?? false;
  }

  /** The text of a cell of the table; empty until its column is here. */
  cell(row: number, col: number): string {
    const name = this.columns.value[col];
    if (name === undefined) return "";
    const at = this.rows()[row];
    if (at === undefined) return "";
    if (name === CELL_COLUMN) return this.names?.[at] ?? "";
    if (this.src.extra?.names().includes(name)) return this.src.extra.text(name, at);
    return this.texts.get(name)?.(at) ?? "";
  }

  /** Reads what the chosen columns need; the table draws again when it is here. */
  async load(): Promise<void> {
    const ticket = ++this.latest;
    try {
      const wanted = this.columns.value;
      this.reading.value++;
      const jobs: Array<Promise<unknown>> = [];
      if (wanted.includes(CELL_COLUMN) && this.names === null) jobs.push(this.src.dataset.cellNames().then((n) => (this.names = n)));
      for (const name of wanted) {
        if (name !== CELL_COLUMN && !this.isExtra(name) && !this.texts.has(name)) jobs.push(this.src.reader.text(name).then((t) => this.texts.set(name, t)));
      }
      await Promise.all(jobs);
      if (ticket === this.latest) {
        this.error.value = null;
        this.version.value++;
      }
    } catch (e) {
      if (ticket === this.latest) this.error.value = e instanceof Error ? e.message : String(e);
    } finally {
      this.reading.value--;
    }
  }

  async show(): Promise<void> {
    this.open.value = true;
    await this.load();
  }

  hide(): void {
    this.open.value = false;
  }

  /** Sets the columns (at least one); the new ones are read. */
  async choose(columns: readonly string[]): Promise<void> {
    if (columns.length === 0) return;
    this.columns.value = [...columns];
    await this.load();
  }

  /** Asks R for the file of the whole table and hands it to the browser to save. */
  async download(format: TableFormat, bridge: Bridge | null): Promise<void> {
    const sel = this.src.selection();
    if (bridge === null) {
      this.error.value = "R is not connected";
      return;
    }
    if (sel === null || this.rows().length === 0) {
      this.error.value = "nothing is selected";
      return;
    }
    this.busy.value = format;
    this.error.value = null;
    try {
      const res = await bridge.derive({
        fingerprint: this.src.dataset.fingerprint,
        kind: "selection_table",
        params: { selection: encodeSelection(sel), columns: [...this.columns.value], format, ...this.expressionParams() },
      });
      const url = res.url;
      const name = res.name;
      if (typeof url !== "string" || typeof name !== "string") throw new Error("R answered without a file");
      this.src.exported({ kind: format, file: name, url, nRows: this.rows().length, columns: [...this.columns.value] });
      this.saver(url, name);
    } catch (e) {
      this.error.value = e instanceof Error ? e.message : String(e);
    } finally {
      this.busy.value = null;
    }
  }

  /** What R needs to write the extra columns that are chosen: which genes each is the mean of (spec 9.3). */
  private expressionParams(): { expression?: { space: string; columns: Record<string, string[]> } } {
    const recipe = this.src.extra?.recipe();
    if (recipe === undefined) return {};
    const columns = Object.fromEntries(Object.entries(recipe.columns).filter(([name]) => this.columns.value.includes(name)));
    return Object.keys(columns).length === 0 ? {} : { expression: { space: recipe.space, columns } };
  }

  /** The text of the cells of some rows of the table. */
  cells(rows: readonly number[]): string[][] {
    return rows.map((r) => this.columns.value.map((_, c) => this.cell(r, c)));
  }

  report(): ProbeTable {
    return { open: this.open.value, nRows: this.rows().length, columns: [...this.columns.value], loading: this.reading.value > 0, error: this.error.value };
  }
}
