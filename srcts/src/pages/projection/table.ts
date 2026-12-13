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
import type { ColumnReader, TypedColumn } from "./columnreader";
import type { DataColumn, RowFilter, Sort } from "./tablemodel";
import { PAGE_SIZES } from "./tablemodel";

/** The name of the cell names among the columns; R writes the header `barcode` for it. */
export const CELL_COLUMN = "@cell";
export type TableFormat = "csv" | "xlsx";

/** Columns shown the first time the table opens, besides the barcode. */
const FIRST_COLUMNS = 3;

/** A column that does not come from the metadata but from the page itself, such as a position in a trajectory. */
export interface TableExtra {
  /** What the column is chosen by; starts with `@x:`. */
  key: string;
  /** The header. */
  label: string;
  /** The text of the cell of a row of the data set. */
  text(row: number): string;
}

/** The key of an extra column called `name`. */
export const extraKey = (name: string): string => `@x:${name}`;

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
  /** Columns the page adds to the metadata; a file with them is made here, not by R. */
  extras?(): readonly TableExtra[];
  /** The name of the files, without the extension. */
  fileStem?: string | (() => string);
  extra?: ExtraColumns;
}

const csvField = (s: string): string => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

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
  private readonly typed = new Map<string, TypedColumn>();
  private names: readonly string[] | null = null;
  private rowsFor: { sel: Selection; rows: Uint32Array } | null = null;
  /** The extra columns the table listed the last time, so that the ones that went away are taken out. */
  private extras: readonly string[] = [];
  private latest = 0;
  /** What the table in view shows: kept while the table is hidden and shown again. */
  readonly look = {
    format: signal(true),
    highlight: signal(true),
    sort: signal<Sort | null>(null),
    filters: signal<ReadonlyMap<string, RowFilter>>(new Map()),
    page: signal(0),
    size: signal<number>(PAGE_SIZES[0] ?? 15),
  };
  /** What hands a file to the browser to save; a test puts its own here. */
  saver: (url: string, name: string) => void = saveFile;

  constructor(private readonly src: TableSource) {
    const named = src.manifest.groups.columns.length > 0 ? src.manifest.groups.columns : src.manifest.meta.map((m) => m.name);
    this.columns.value = [CELL_COLUMN, ...named.slice(0, FIRST_COLUMNS)];
  }

  /** Puts the page's own columns after the ones that are chosen (a page does this once, when its data is first there). */
  addExtras(): void {
    const mine = (this.src.extras?.() ?? []).map((x) => x.key).filter((k) => !this.columns.value.includes(k));
    if (mine.length > 0) this.columns.value = [...this.columns.value, ...mine];
  }

  /** Every column the table can show, in the order the choice lists them. */
  choices(): Array<{ value: string; label: string }> {
    return [
      { value: CELL_COLUMN, label: "Barcode" },
      ...this.src.manifest.meta.map((m) => ({ value: m.name, label: m.name })),
      ...(this.src.extras?.() ?? []).map((x) => ({ value: x.key, label: x.label })),
      ...(this.src.extra?.names() ?? []).map((n) => ({ value: n, label: n })),
    ];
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
    const own = this.extra(name);
    if (own !== undefined) return own.text(at);
    if (this.src.extra?.names().includes(name)) return this.src.extra.text(name, at);
    return this.texts.get(name)?.(at) ?? "";
  }

  private extra(key: string): TableExtra | undefined {
    return key.startsWith("@x:") ? this.src.extras?.().find((x) => x.key === key) : undefined;
  }

  /** The value of a column the page holds as numbers; not a number when the page has none for the row. */
  private number(key: string, row: number): number {
    const text = this.src.extra?.text(key, row) ?? "";
    return text === "" ? Number.NaN : Number(text);
  }

  /** The chosen columns as the table filters, sorts and colours them: row `i` of a column is the `i`-th row of the table. */
  dataColumns(): DataColumn[] {
    const rows = this.rows();
    return this.columns.value.map((key): DataColumn => {
      if (key === CELL_COLUMN) return { key, name: "Barcode", kind: "text", value: (i) => this.names?.[rows[i] as number] ?? "" };
      const own = this.extra(key);
      if (own !== undefined) return { key, name: own.label, kind: "text", value: (i) => own.text(rows[i] as number) };
      if (this.isExtra(key)) return { key, name: key, kind: "numeric", value: (i) => this.number(key, rows[i] as number) };
      const t = this.typed.get(key);
      if (t === undefined) return { key, name: key, kind: "text", value: () => "" };
      if (t.kind === "numeric") return { key, name: key, kind: "numeric", value: (i) => t.values[rows[i] as number] as number };
      return { key, name: key, kind: "categorical", value: (i) => t.codes[rows[i] as number] as number, levels: t.levels, colors: t.colors };
    });
  }

  /** The header of a column as the page and the files write it. */
  title(key: string): string {
    if (key === CELL_COLUMN) return "Barcode";
    return this.extra(key)?.label ?? key;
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
        if (name !== CELL_COLUMN && this.extra(name) === undefined && !this.isExtra(name) && !this.texts.has(name)) {
          jobs.push(this.src.reader.text(name).then((t) => this.texts.set(name, t)));
          jobs.push(this.src.reader.typed(name).then((t) => (t === null ? undefined : this.typed.set(name, t))));
        }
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
    if (this.columns.value.some((c) => this.extra(c) !== undefined)) {
      // R does not know these columns: the file is a CSV made here
      try {
        if (format !== "csv") throw new Error("Excel files cannot hold the columns of this page; download the CSV");
        await this.load();
        this.saveLocal();
      } catch (e) {
        this.error.value = e instanceof Error ? e.message : String(e);
      } finally {
        this.busy.value = null;
      }
      return;
    }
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

  /** Writes the whole table as a CSV and hands it to the browser; the empty cell is empty, a name with a comma is quoted. */
  private saveLocal(): void {
    const cols = this.columns.value;
    const n = this.rows().length;
    const lines: string[] = [cols.map((c) => csvField(c === CELL_COLUMN ? "barcode" : this.title(c))).join(",")];
    for (let r = 0; r < n; r++) lines.push(cols.map((_, c) => csvField(this.cell(r, c))).join(","));
    const stem = this.src.fileStem;
    const name = `${(typeof stem === "function" ? stem() : stem) ?? "selected_cells"}.csv`;
    const url = URL.createObjectURL(new Blob([`${lines.join("\n")}\n`], { type: "text/csv" }));
    this.src.exported({ kind: "csv", file: name, url, nRows: n, columns: cols.map((c) => this.title(c)) });
    this.saver(url, name);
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
    return { open: this.open.value, nRows: this.rows().length, columns: this.columns.value.map((c) => (this.extra(c) === undefined ? c : this.title(c))), loading: this.reading.value > 0, error: this.error.value };
  }
}
