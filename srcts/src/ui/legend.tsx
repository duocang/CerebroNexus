// The levels of a categorical column as one row of chips above the picture:
// the name of the column, then each level with its colour and count (the old
// Viewer's legend). A click hides or shows a level; a double click keeps only
// that one. A long legend keeps three rows and opens with a button. A split
// page adds a row for the column it splits by: its name, its first levels and
// "+N more" (the old Viewer's `cv-split-legend`).
import { useState } from "preact/hooks";

export interface LegendItem {
  label: string;
  color: string;
  count: number;
  hidden: boolean;
}

/** The row of the column a page is split by: only the colours of its levels, nothing to click. */
export interface LegendGroups {
  title: string;
  items: readonly { label: string; color: string }[];
}

export interface LegendProps {
  title: string;
  /** The Split by row, written after the legend; given when the picture is split by a column other than the one it is coloured by. */
  groups?: LegendGroups | undefined;
  items: readonly LegendItem[];
  onToggle: (index: number) => void;
  /** Keep only this level shown (or, when it already is the only one, show all). */
  onIsolate: (index: number) => void;
  /** How a count is written; default groups digits by thousands. */
  format?: (count: number) => string;
}

/** More levels than this make a long legend. */
export const LEGEND_LONG = 24;
/** The levels the Split by row names; the rest is "+N more". */
export const LEGEND_GROUPS = 24;

const thousands = (n: number): string => n.toLocaleString("en-US");

export function Legend({ title, groups, items, onToggle, onIsolate, format = thousands }: LegendProps) {
  const [open, setOpen] = useState(false);
  const long = items.length > LEGEND_LONG;
  return (
    <section class={`cnx-legend${long ? " cnx-legend-long" : ""}${long && open ? " cnx-legend-open" : ""}`} aria-label={title}>
      <div class="cnx-legend-levels">
        <h4>{title}:</h4>
        <ul>
          {items.map((it, i) => (
            <li key={it.label}>
              <button
                type="button"
                aria-pressed={!it.hidden}
                class={it.hidden ? "cnx-hidden" : undefined}
                onClick={() => onToggle(i)}
                onDblClick={() => onIsolate(i)}
                onKeyDown={(e) => {
                  if (e.key === "i" || e.key === "I") {
                    e.preventDefault();
                    onIsolate(i);
                  }
                }}
              >
                <span class="cnx-dot" style={{ background: it.color }} aria-hidden="true" />
                <span class="cnx-legend-label">{it.label}</span>
                {items.length > 1 && <span class="cnx-legend-count">({format(it.count)})</span>}
              </button>
            </li>
          ))}
        </ul>
        {long && (
          <button type="button" class="cnx-legend-more" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Show less" : `Show all ${items.length}`}
          </button>
        )}
      </div>
      {groups !== undefined && groups.items.length > 0 && (
        <div class="cnx-legend-groups" aria-label={`${groups.title} groups`}>
          <h4>{groups.title}:</h4>
          {groups.items.slice(0, LEGEND_GROUPS).map((it) => (
            <span key={it.label} class="cnx-legend-group">
              <span class="cnx-dot" style={{ background: it.color }} aria-hidden="true" />
              {it.label}
            </span>
          ))}
          {groups.items.length > LEGEND_GROUPS && <span class="cnx-legend-count">+{groups.items.length - LEGEND_GROUPS} more</span>}
        </div>
      )}
    </section>
  );
}
