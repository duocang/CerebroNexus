// A small table with a page length menu and page buttons, for tables of a few
// hundred rows that are already in the page (the Groups page's composition).
// The cells come as text; a column is right-aligned when `numeric` says so.
import type { VNode } from "preact";
import { useMemo, useState } from "preact/hooks";

export interface PagedTableProps {
  columns: readonly string[];
  rows: ReadonlyArray<readonly string[]>;
  /** From this column on the cells are numbers. */
  numericFrom?: number;
  sizes?: readonly number[];
  label: string;
}

export const PAGE_SIZES: readonly number[] = [15, 30, 50, 100, 1000];

/** The number a cell of a numeric column writes ("1,234", "12.50%"), or NaN. */
export const cellNumber = (text: string): number => Number(text.replace(/[,%\s]/g, ""));

/** The rows in the order of a column (the old table's click on a heading): numbers by value, text by locale; ties keep their order. */
export function sortRows(rows: ReadonlyArray<readonly string[]>, column: number, numeric: boolean, descending: boolean): Array<readonly string[]> {
  const sign = descending ? -1 : 1;
  const key = (r: readonly string[]): string => r[column] ?? "";
  return rows
    .map((r, i) => ({ r, i }))
    .sort((a, b) => {
      const x = key(a.r);
      const y = key(b.r);
      const order = numeric ? cellNumber(x) - cellNumber(y) : x.localeCompare(y, "en", { numeric: true });
      return order === 0 || Number.isNaN(order) ? a.i - b.i : sign * order;
    })
    .map((e) => e.r);
}

export function PagedTable({ columns, rows: given, numericFrom = 1, sizes = PAGE_SIZES, label }: PagedTableProps): VNode {
  const [size, setSize] = useState(sizes[0] ?? 15);
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ column: number; descending: boolean } | null>(null);
  const rows = useMemo(() => (sort === null ? given : sortRows(given, sort.column, sort.column >= numericFrom, sort.descending)), [given, sort, numericFrom]);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const at = Math.min(page, pages - 1);
  const from = at * size;
  const shown = rows.slice(from, from + size);
  return (
    <div class="cnx-paged" aria-label={label}>
      <div class="cnx-paged-scroll">
        <table>
          <thead>
            <tr>
              {columns.map((c, k) => (
                <th key={c + k} class={k >= numericFrom ? "cnx-num" : undefined} aria-sort={sort?.column === k ? (sort.descending ? "descending" : "ascending") : "none"}>
                  <button type="button" class="cnx-paged-sort" onClick={() => setSort(sort?.column === k ? { column: k, descending: !sort.descending } : { column: k, descending: false })}>
                    {c}
                    {sort?.column === k && <span aria-hidden="true">{sort.descending ? " ▾" : " ▴"}</span>}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => (
              <tr key={from + i}>
                {r.map((cell, k) => (
                  <td key={k} class={k >= numericFrom ? "cnx-num" : undefined}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div class="cnx-paged-foot">
        <label>
          Show{" "}
          <select
            value={String(size)}
            onChange={(e) => {
              setSize(Number((e.currentTarget as HTMLSelectElement).value));
              setPage(0);
            }}
          >
            {sizes.map((s) => (
              <option key={s} value={String(s)}>
                {s}
              </option>
            ))}
          </select>{" "}
          entries
        </label>
        <span class="cnx-paged-info">{rows.length === 0 ? "No entries" : `Showing ${from + 1} to ${from + shown.length} of ${rows.length} entries`}</span>
        <span class="cnx-paged-nav">
          <button type="button" disabled={at === 0} onClick={() => setPage(at - 1)}>
            Previous
          </button>
          <button type="button" disabled={at >= pages - 1} onClick={() => setPage(at + 1)}>
            Next
          </button>
        </span>
      </div>
    </div>
  );
}
