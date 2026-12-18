// What an R-hosted statistics page shows, read from the page itself: the
// controls R filled, the sentence it wrote, and the table it drew. The probe
// takes its numbers from here, so it says what a person would see.

import { downloadLinks } from "./downloads";

export interface Choice {
  value: string;
  label: string;
}

export interface SelectState {
  label: string;
  value: string | null;
  choices: Choice[];
}

export interface TableState {
  /** The headers of the columns shown (those hidden are not in the page). */
  columns: string[];
  /** The rows of the page shown, as text. */
  rows: string[][];
  /** "Showing 1 to 20 of 3,458 entries", as written. */
  info: string;
  /** The rows of the whole table after the filters, from `info`. */
  total: number;
  /** The rows in the data before the filters, from `info`. */
  unfiltered: number;
  /** The page length menu's value. */
  pageLength: number | null;
  /** The columns' filter boxes are there. */
  filters: boolean;
  /** The "Column visibility" button is there. */
  columnMenu: boolean;
  /** The "Download" button is there (it opens CSV and Excel). */
  downloadMenu: boolean;
}

export interface RPageState {
  kind: string;
  ready: boolean;
  first: SelectState | null;
  second: SelectState | null;
  subgroup: SelectState | null;
  showAll: boolean | null;
  format: boolean | null;
  highlight: boolean | null;
  note: string;
  message: string;
  table: TableState | null;
  downloads: string[];
}

const text = (el: Element | null | undefined): string => (el?.textContent ?? "").replace(/\s+/g, " ").trim();

const visible = (el: Element | null): boolean => el !== null && (el as HTMLElement).getClientRects().length > 0;

function selectOf(root: ParentNode, id: string): SelectState | null {
  const el = root.querySelector<HTMLSelectElement>(`select[id="${id}"]`);
  if (el === null || !visible(el)) return null;
  const label = text(root.querySelector(`label[for="${id}"]`));
  const choices = Array.from(el.options).map((o) => ({ value: o.value, label: o.text }));
  return { label, value: el.value === "" && choices.length === 0 ? null : el.value, choices };
}

function checkOf(root: ParentNode, id: string): boolean | null {
  const el = root.querySelector<HTMLInputElement>(`input[id="${id}"]`);
  return el === null || !visible(el) ? null : el.checked;
}

const count = (s: string): number => Number(s.replace(/,/g, ""));

export function tableOf(root: ParentNode, id: string): TableState | null {
  const holder = root.querySelector(`[id="${id}-table"]`);
  // with a horizontal scroll the header is a table of its own; the rows are in the body's
  const table = holder?.querySelector(".dataTables_scrollBody table.dataTable") ?? holder?.querySelector("table.dataTable") ?? null;
  if (holder === null || table === null || !visible(table)) return null;
  const head = table.closest(".dataTables_wrapper")?.querySelector(".dataTables_scrollHead table") ?? table;
  const columns = Array.from(head.querySelectorAll("thead tr:first-child th")).map((th) => text(th.querySelector("button") ?? th).replace(/ [\u25be\u25b4]$/, ""));
  const rows = Array.from(table.querySelectorAll("tbody tr"))
    .filter((tr) => tr.querySelector("td.dataTables_empty, td.cnx-table-empty") === null)
    .map((tr) => Array.from(tr.querySelectorAll("td")).map((td) => text(td)));
  const info = text(holder.querySelector(".cnx-paged-info, .dataTables_info"));
  // the rows of a server-side table come after the table is drawn
  if (!/^Showing/.test(info)) return null;
  const numbers = (info.match(/[\d,]+/g) ?? []).map(count);
  const total = numbers[2] ?? 0;
  const length = holder.querySelector<HTMLSelectElement>(".cnx-paged-foot select, .dataTables_length select");
  return {
    columns,
    rows,
    info,
    total,
    unfiltered: Number(holder.querySelector(".cnx-native-wrap")?.getAttribute("data-unfiltered") ?? numbers[3] ?? total),
    // A table without the length menu (dom "Bfrtip", as the old Gene ID page has) shows the page length in its info line.
    pageLength: length !== null ? Number(length.value) : numbers[0] === 1 && (numbers[1] ?? 0) < total ? (numbers[1] ?? null) : null,
    filters: holder.querySelector(".dataTables_scrollHead thead tr:nth-child(2) input, thead tr:nth-child(2) input, thead tr:nth-child(2) select") !== null,
    columnMenu: Array.from(holder.querySelectorAll("button")).some((b) => /column visibility/i.test(text(b))),
    downloadMenu: Array.from(holder.querySelectorAll("button")).some((b) => /^(Download|CSV|Excel)/i.test(text(b))),
  };
}

export function readRPage(page: string): RPageState {
  const root = document.getElementById(`cnx-stat-${page}`);
  if (root === null) {
    return { kind: page, ready: false, first: null, second: null, subgroup: null, showAll: null, format: null, highlight: null, note: "", message: "", table: null, downloads: [] };
  }
  const message = text(root.querySelector(`[id="${page}-message"]`));
  const note = text(root.querySelector(`[id="${page}-note"]`));
  const table = tableOf(root, page);
  const first = selectOf(root, `${page}-first`);
  const busy = document.documentElement.classList.contains("shiny-busy") || root.querySelector(".recalculating") !== null;
  // R has answered when a table or a sentence is there and nothing is being worked on
  const ready = !busy && first !== null && (table !== null || message !== "");
  return {
    kind: page,
    ready,
    first,
    second: selectOf(root, `${page}-second`),
    subgroup: selectOf(root, `${page}-subgroup`),
    showAll: checkOf(root, `${page}-show_all`),
    format: checkOf(root, `${page}-format`),
    highlight: checkOf(root, `${page}-highlight`),
    note,
    message,
    table,
    // the links stay out of sight: the table's "Download" button presses them
    downloads: downloadLinks(root),
  };
}
