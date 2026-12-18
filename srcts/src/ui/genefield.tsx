// The parts of the gene fields (GeneSelector, RgbFields): what a list of gene names must offer, the list that
// draws only the rows in view (a whole transcriptome is no heavier than ten genes), and the one-gene field, a text
// box with that list under it, as the old Viewer's single selectize (C-25).
import type { VNode } from "preact";
import { useMemo, useRef, useState } from "preact/hooks";
import { visibleRange } from "./virtualtable";

/** What the fields need of the names of a feature space (`GeneNames` of the Expression page has it). */
export interface GeneIndex {
  readonly names: readonly string[];
  readonly size: number;
  /** The numbers of the genes with the query in their name, best first; an empty query lists the first ones. */
  search(query: string, limit?: number): number[];
}

export const GENE_ROW = 24;

const alphabetical = new WeakMap<GeneIndex, number[]>();
/** The genes that match the query as a list: an empty query lists them in alphabetical order (as the old Viewer's list), a query by how well it fits. */
export function matchGenes(names: GeneIndex, query: string, limit: number): number[] {
  if (query.trim() !== "") return names.search(query, limit);
  let order = alphabetical.get(names);
  if (order === undefined) {
    const compare = new Intl.Collator("en", { numeric: true }).compare;
    order = Array.from({ length: names.size }, (_, i) => i).sort((a, b) => compare(names.names[a] as string, names.names[b] as string));
    alphabetical.set(names, order);
  }
  return order.slice(0, limit);
}
const BODY = 192;
/** Most matches a list keeps; more are said as a count. */
export const MOST_MATCHES = 5000;

export interface GeneListProps {
  names: GeneIndex;
  matches: readonly number[];
  /** The genes marked as chosen. */
  picked: ReadonlySet<string>;
  /** The row that the arrow keys are on, or -1. */
  active?: number;
  /** The id of the list, for `aria-controls`. */
  id?: string;
  optionId?: (row: number) => string;
  onPick: (gene: string) => void;
  onHover?: ((gene: string | null) => void) | undefined;
  multiple?: boolean;
}

/** The scroll position that brings row `row` into a box of `height`, given where it is now. */
export function scrollFor(top: number, row: number, height: number, rowHeight: number): number {
  const from = row * rowHeight;
  if (from < top) return from;
  if (from + rowHeight > top + height) return from + rowHeight - height;
  return top;
}

/** The list of genes: draws the rows in view and the room of the rest. */
export function GeneList({ names, matches, picked, active = -1, id, optionId, onPick, onHover, multiple = false }: GeneListProps): VNode {
  const [top, setTop] = useState(0);
  const box = useRef<HTMLUListElement>(null);
  const [start, end] = visibleRange(top, BODY, GENE_ROW, matches.length, 4);
  // the arrow keys move the active row into view
  const seen = useRef(-1);
  if (active >= 0 && active !== seen.current && box.current !== null) {
    seen.current = active;
    const to = scrollFor(box.current.scrollTop, active, BODY, GENE_ROW);
    if (to !== box.current.scrollTop) box.current.scrollTop = to;
  }
  if (active < 0) seen.current = -1;
  const rows: VNode[] = [];
  for (let r = start; r < end; r++) {
    const gene = names.names[matches[r] as number] as string;
    const on = picked.has(gene);
    rows.push(
      <li
        key={gene}
        id={optionId?.(r)}
        role="option"
        aria-selected={on}
        class={`cnx-gene${on ? " cnx-picked" : ""}${r === active ? " cnx-active" : ""}`}
        style={{ position: "absolute", top: `${r * GENE_ROW}px`, height: `${GENE_ROW}px`, left: 0, right: 0 }}
        onMouseDown={(e) => {
          // the box keeps the focus: a pick is not a blur
          e.preventDefault();
          onPick(gene);
        }}
        onMouseEnter={() => onHover?.(gene)}
        onMouseLeave={() => onHover?.(null)}
      >
        {gene}
      </li>,
    );
  }
  return (
    <ul ref={box} id={id} class="cnx-gene-list" role="listbox" aria-label="Genes" aria-multiselectable={multiple ? "true" : undefined} tabIndex={-1} style={{ height: `${BODY}px` }} onScroll={(e) => setTop((e.currentTarget as HTMLElement).scrollTop)}>
      <li class="cnx-gene-room" role="presentation" style={{ height: `${matches.length * GENE_ROW}px` }} />
      {rows}
    </ul>
  );
}

/** "N of M genes", as the pop-up's first line. */
export function geneCount(shown: number, total: number): string {
  return `${shown.toLocaleString("en-US")}${shown === MOST_MATCHES ? "+" : ""} of ${total.toLocaleString("en-US")} genes`;
}

/** The next row for an arrow key, or -1 when there are no rows: it stops at the ends. */
export function stepRow(active: number, dir: 1 | -1, count: number): number {
  if (count === 0) return -1;
  if (active < 0) return dir === 1 ? 0 : count - 1;
  return Math.min(count - 1, Math.max(0, active + dir));
}

export interface GeneFieldProps {
  names: GeneIndex;
  /** The gene now chosen (empty for none). */
  value: string;
  /** What the text box says when it is empty. */
  placeholder?: string;
  inputId?: string;
  /** The box's `aria-label`, for a field without a visible label. */
  ariaLabel?: string;
  /** A gene of the list was picked. */
  onPick: (gene: string) => void;
  /** Text was typed and left, or Enter pressed: the field's own text, empty when it was cleared. */
  onCommit: (text: string) => void;
  onHover?: ((gene: string | null) => void) | undefined;
  /** A small "×" in the box that puts the gene away. */
  onClear?: () => void;
}

/** One gene: the box shows the chosen gene; typing searches, a pick or Enter takes the name, leaving the box takes what was typed. */
export function GeneField({ names, value, placeholder = "", inputId, ariaLabel, onPick, onCommit, onHover, onClear }: GeneFieldProps): VNode {
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  // a pick or Enter has taken the gene: the blur that follows must not take the text again
  const taken = useRef(false);
  const shown = draft ?? value;
  // while the box still holds the chosen gene the list is the whole one, not the one match
  const query = draft ?? "";
  const matches = useMemo(() => (open ? matchGenes(names, query, MOST_MATCHES) : []), [names, open, query]);
  const picked = useMemo(() => new Set(value === "" ? [] : [value]), [value]);
  const finish = (): void => {
    onHover?.(null);
    setOpen(false);
    setActive(-1);
    setDraft(null);
  };
  const commit = (): void => {
    if (taken.current) {
      taken.current = false;
      return finish();
    }
    if (draft !== null && draft.trim() !== value) onCommit(draft.trim());
    finish();
  };
  /** Closes the field and gives up the focus; the blur does not take the text. */
  const leave = (): void => {
    taken.current = true;
    finish();
    input.current?.blur();
    taken.current = false;
  };
  const pick = (gene: string): void => {
    if (gene !== value) onPick(gene);
    leave();
  };
  const listId = `${inputId ?? "cnx-gene-field"}-list`;
  return (
    <div
      class="cnx-genefield"
      onFocusIn={() => {
        taken.current = false;
        setOpen(true);
      }}
      onFocusOut={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) commit();
      }}
    >
      <div class="cnx-field">
        <input
          ref={input}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label={ariaLabel}
          value={shown}
          placeholder={placeholder}
          autocomplete="off"
          spellcheck={false}
          onFocus={(e) => (e.currentTarget as HTMLInputElement).select()}
          onInput={(e) => {
            setDraft((e.currentTarget as HTMLInputElement).value);
            setActive(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive(stepRow(active, e.key === "ArrowDown" ? 1 : -1, matches.length));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const gene = active >= 0 ? names.names[matches[active] as number] : undefined;
              if (gene !== undefined) pick(gene);
              else {
                commit();
                leave();
              }
            } else if (e.key === "Escape") {
              leave();
            }
          }}
        />
        {onClear !== undefined && value !== "" && draft === null && (
          <button type="button" class="cnx-field-clear" aria-label="Clear the gene" onMouseDown={(e) => e.preventDefault()} onClick={onClear}>
            ×
          </button>
        )}
      </div>
      {open && (
        <div class="cnx-gene-popup">
          <p class="cnx-hint">{geneCount(matches.length, names.size)}</p>
          <GeneList names={names} matches={matches} picked={picked} active={active} id={listId} onPick={pick} onHover={onHover} />
        </div>
      )}
    </div>
  );
}
