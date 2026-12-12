// The levels of a categorical column with their colour and count. A click
// hides or shows a level; a double click keeps only that one.
export interface LegendItem {
  label: string;
  color: string;
  count: number;
  hidden: boolean;
}

export interface LegendProps {
  title: string;
  items: readonly LegendItem[];
  onToggle: (index: number) => void;
  /** Keep only this level shown (or, when it already is the only one, show all). */
  onIsolate: (index: number) => void;
  /** How a count is written; default groups digits by thousands. */
  format?: (count: number) => string;
}

const thousands = (n: number): string => n.toLocaleString("en-US");

export function Legend({ title, items, onToggle, onIsolate, format = thousands }: LegendProps) {
  return (
    <section class="cnx-legend" aria-label={title}>
      <h4>{title}</h4>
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
              <span class="cnx-legend-count">{format(it.count)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
