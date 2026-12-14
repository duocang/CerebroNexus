// A table of any number of rows that draws only the rows in view. The cells
// come from `cell(row, col)`, so nothing is held for rows never shown.
import { useRef, useState } from "preact/hooks";

export interface Column {
  key: string;
  title: string;
  /** Pixels. */
  width: number;
}

export interface VirtualTableProps {
  label: string;
  columns: readonly Column[];
  rowCount: number;
  cell: (row: number, col: number) => string;
  rowHeight?: number;
  /** Height of the body in pixels. */
  height: number;
  overscan?: number;
  onActiveRow?: (row: number) => void;
  /** The column the rows are sorted by; with `onSort` the titles are buttons that sort by their column. */
  sort?: { column: number; descending: boolean } | null;
  onSort?: (column: number) => void;
  /** The text of the filter of every column; with `onFilter` a row of filter boxes sits under the titles. */
  filters?: readonly string[];
  onFilter?: (column: number, text: string) => void;
}

/** `[start, end)`: the rows to draw for a scroll position. */
export function visibleRange(scrollTop: number, height: number, rowHeight: number, count: number, overscan: number): [number, number] {
  const first = Math.floor(Math.max(0, scrollTop) / rowHeight);
  const last = Math.ceil((Math.max(0, scrollTop) + height) / rowHeight);
  return [Math.max(0, first - overscan), Math.min(count, last + overscan)];
}

export function VirtualTable({ label, columns, rowCount, cell, rowHeight = 24, height, overscan = 4, onActiveRow, sort = null, onSort, filters, onFilter }: VirtualTableProps) {
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(0);
  const [active, setActive] = useState(0);
  const [start, end] = visibleRange(top, height, rowHeight, rowCount, overscan);
  const width = columns.reduce((s, c) => s + c.width, 0);

  const goTo = (row: number) => {
    const r = Math.max(0, Math.min(rowCount - 1, row));
    setActive(r);
    onActiveRow?.(r);
    let t = top;
    if (r * rowHeight < t) t = r * rowHeight;
    else if ((r + 1) * rowHeight > t + height) t = (r + 1) * rowHeight - height;
    if (t !== top) {
      setTop(t);
      if (box.current !== null) box.current.scrollTop = t;
    }
  };
  const page = Math.max(1, Math.floor(height / rowHeight) - 1);
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (k === "ArrowDown") goTo(active + 1);
    else if (k === "ArrowUp") goTo(active - 1);
    else if (k === "PageDown") goTo(active + page);
    else if (k === "PageUp") goTo(active - page);
    else if (k === "Home") goTo(0);
    else if (k === "End") goTo(rowCount - 1);
    else return;
    e.preventDefault();
  };

  const rows = [];
  for (let r = start; r < end; r++) {
    rows.push(
      <div
        key={r}
        role="row"
        aria-rowindex={r + 2}
        aria-selected={r === active}
        class={r === active ? "cnx-row cnx-active" : "cnx-row"}
        style={{ position: "absolute", top: `${r * rowHeight}px`, height: `${rowHeight}px`, width: `${width}px` }}
        onClick={() => goTo(r)}
      >
        {columns.map((c, j) => (
          <div key={c.key} role="gridcell" aria-colindex={j + 1} style={{ display: "inline-block", width: `${c.width}px` }}>
            {cell(r, j)}
          </div>
        ))}
      </div>,
    );
  }

  return (
    <div class="cnx-table" role="grid" aria-label={label} aria-rowcount={rowCount + 1} aria-colcount={columns.length}>
      <div ref={head} class="cnx-head-scroll" style={{ overflow: "hidden" }}>
        <div role="row" aria-rowindex={1} class="cnx-head" style={{ width: `${width}px` }}>
          {columns.map((c, j) => (
            <div
              key={c.key}
              role="columnheader"
              aria-colindex={j + 1}
              aria-sort={onSort === undefined ? undefined : sort !== null && sort.column === j ? (sort.descending ? "descending" : "ascending") : "none"}
              style={{ display: "inline-block", width: `${c.width}px` }}
            >
              {onSort === undefined ? (
                c.title
              ) : (
                <button type="button" class="cnx-head-sort" onClick={() => onSort(j)}>
                  {c.title}
                </button>
              )}
            </div>
          ))}
        </div>
        {filters !== undefined && onFilter !== undefined && (
          <div class="cnx-head-filters" style={{ width: `${width}px` }}>
            {columns.map((c, j) => (
              <div key={c.key} style={{ display: "inline-block", width: `${c.width}px` }}>
                <input type="text" placeholder="All" aria-label={`Filter ${c.title}`} value={filters[j] ?? ""} onInput={(e) => onFilter(j, (e.currentTarget as HTMLInputElement).value)} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div
        ref={box}
        class="cnx-body"
        tabIndex={0}
        style={{ height: `${height}px`, overflow: "auto", position: "relative" }}
        onScroll={(e) => {
          const el = e.currentTarget as HTMLDivElement;
          setTop(el.scrollTop);
          if (head.current !== null) head.current.scrollLeft = el.scrollLeft;
        }}
        onKeyDown={onKey}
      >
        <div style={{ height: `${rowCount * rowHeight}px`, width: `${width}px`, position: "relative" }}>{rows}</div>
      </div>
    </div>
  );
}
