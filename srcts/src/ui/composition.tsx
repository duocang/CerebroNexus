// The card on the picture that says what the selected cells are made of (the old
// Viewer's selection composition, CP-08): a title with "n / total", a handle to
// drag the card, a button that folds it to its title, and a bar for each group.
import type { VNode } from "preact";
import { useRef } from "preact/hooks";
import { signal } from "@preact/signals";
import { Icon } from "./icon";

export interface CompositionItem {
  label: string;
  color: string;
  count: number;
  percent: number;
}

export interface CompositionCardProps {
  rows: readonly CompositionItem[];
  selected: number;
  total: number;
  /** The column the groups are of. */
  column: string | null;
  bottomInset?: number;
}

/** Where the card was left on the picture, in pixels from its top left corner; `null` is its place at the bottom left. Kept while the page stays open. */
export const compositionAt = signal<{ x: number; y: number } | null>(null);
/** Whether the card is folded. */
export const compositionFolded = signal(false);

/** How far an arrow key moves the card, in pixels. */
const STEP = 16;
const thousands = (n: number): string => n.toLocaleString("en-US");

export function CompositionCard({ rows, selected, total, column, bottomInset }: CompositionCardProps): VNode {
  const card = useRef<HTMLDivElement>(null);
  const hold = useRef<{ pointer: number; x: number; y: number; from: { x: number; y: number } } | null>(null);
  const at = compositionAt.value;
  const folded = compositionFolded.value;
  /** The card's place now, whether it was moved or not. */
  const current = (): { x: number; y: number } => ({ x: at?.x ?? card.current?.offsetLeft ?? 0, y: at?.y ?? card.current?.offsetTop ?? 0 });
  const put = (x: number, y: number): void => {
    const parent = card.current?.offsetParent;
    const room = { x: Math.max(0, (parent?.clientWidth ?? 0) - (card.current?.offsetWidth ?? 0)), y: Math.max(0, (parent?.clientHeight ?? 0) - (card.current?.offsetHeight ?? 0)) };
    compositionAt.value = { x: Math.max(0, Math.min(room.x, x)), y: Math.max(0, Math.min(room.y, y)) };
  };
  return (
    <div ref={card} class={`cnx-compcard${folded ? " cnx-folded" : ""}${hold.current === null ? "" : " cnx-dragging"}`} aria-label="Selection composition" style={at === null ? (bottomInset === undefined ? undefined : { bottom: `${bottomInset}px` }) : { left: `${at.x}px`, top: `${at.y}px`, bottom: "auto" }}>
      <header>
        <button
          type="button"
          class="cnx-compcard-handle"
          aria-label="Move the composition card"
          title="Drag to move"
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            hold.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY, from: current() };
          }}
          onPointerMove={(e) => {
            const h = hold.current;
            if (h !== null && h.pointer === e.pointerId) put(h.from.x + e.clientX - h.x, h.from.y + e.clientY - h.y);
          }}
          onPointerUp={() => (hold.current = null)}
          onPointerCancel={() => (hold.current = null)}
          onKeyDown={(e) => {
            const move = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[e.key];
            if (move === undefined) return;
            e.preventDefault();
            const now = current();
            put(now.x + (move[0] as number), now.y + (move[1] as number));
          }}
        >
          <span aria-hidden="true">⋮</span>
        </button>
        <h4>Composition</h4>
        <span class="cnx-compcard-count">
          {thousands(selected)} / {thousands(total)}
        </span>
        <button type="button" class="cnx-compcard-fold" aria-expanded={!folded} aria-label={folded ? "Show the composition" : "Hide the composition"} onClick={() => (compositionFolded.value = !folded)}>
          <Icon name={folded ? "plus" : "minus"} />
        </button>
      </header>
      {!folded && (
        <>
          <p class="cnx-compcard-sub">{column === null ? "Selected cells" : `Selected cells · by ${column}`}</p>
          <ul>
            {rows.map((r) => (
              <li key={r.label}>
                <span class="cnx-dot" style={{ background: r.color }} aria-hidden="true" />
                <span class="cnx-compcard-label">{r.label}</span>
                <span class="cnx-compcard-track" aria-hidden="true">
                  <span style={{ width: `${Math.max(0, Math.min(100, r.percent))}%`, background: r.color }} />
                </span>
                <span class="cnx-compcard-value">
                  {thousands(r.count)} · {Math.round(r.percent)}%
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
