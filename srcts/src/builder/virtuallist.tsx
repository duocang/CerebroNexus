// A list of any length that draws only the rows in view (rows of one height),
// for the columns of a data set: one with a thousand columns has a thousand
// rows to choose from and the page holds a screenful of them. A row is made by
// `row(index)`, so nothing is made for the rows never shown. The list is a
// scroll box the keyboard reaches; the position of the row is said to
// assistive technology (`aria-posinset`), since most of the rows are not there.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import { visibleRange } from "@cnx/ui";

export interface VirtualListProps {
  label: string;
  /** The field of the recipe this list stands for: the place problems about it lead to. */
  field?: string;
  count: number;
  /** Pixels. */
  rowHeight: number;
  /** Pixels. */
  height: number;
  overscan?: number;
  /** The row at `index`; the same row for the same index while nothing changed. */
  row(index: number): VNode;
  /** A text that identifies the row, for the key (the index when a row has none). */
  rowKey?(index: number): string;
}

export function VirtualList({ label, field, count, rowHeight, height, overscan = 3, row, rowKey }: VirtualListProps): VNode {
  const [top, setTop] = useState(0);
  const [start, end] = visibleRange(top, height, rowHeight, count, overscan);
  const rows: VNode[] = [];
  for (let i = start; i < end; i++) {
    rows.push(
      <div key={rowKey === undefined ? i : rowKey(i)} role="listitem" aria-posinset={i + 1} aria-setsize={count} class="bld-vrow" style={{ top: `${i * rowHeight}px`, height: `${rowHeight}px` }}>
        {row(i)}
      </div>,
    );
  }
  return (
    <div
      class="bld-vlist"
      role="list"
      aria-label={label}
      data-field={field}
      data-count={count}
      data-rendered={rows.length}
      tabIndex={0}
      style={{ height: `${height}px` }}
      onScroll={(e) => setTop((e.currentTarget as HTMLDivElement).scrollTop)}
    >
      <div class="bld-vspace" style={{ height: `${count * rowHeight}px` }}>
        {rows}
      </div>
    </div>
  );
}
