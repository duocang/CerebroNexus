// A small table with a page length menu and page buttons, for tables of a few
// hundred rows that are already in the page (the Groups page's composition).
// The cells come as text; a column is right-aligned when `numeric` says so.
import type { VNode } from "preact";
import { useState } from "preact/hooks";

export interface PagedTableProps {
  columns: readonly string[];
  rows: ReadonlyArray<readonly string[]>;
  /** From this column on the cells are numbers. */
  numericFrom?: number;
  sizes?: readonly number[];
  label: string;
}

export const PAGE_SIZES: readonly number[] = [15, 30, 50, 100, 1000];

export function PagedTable({ columns, rows, numericFrom = 1, sizes = PAGE_SIZES, label }: PagedTableProps): VNode {
  const [size, setSize] = useState(sizes[0] ?? 15);
  const [page, setPage] = useState(0);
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
                <th key={c + k} class={k >= numericFrom ? "cnx-num" : undefined}>
                  {c}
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
