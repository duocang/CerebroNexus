// The gene box of the Gene expression page (EXP-003, EXP-004): type to search
// the genes of the data set, press Enter or paste a list to take the names, or
// pick from the list below. The list draws only the rows in view, so a whole
// transcriptome is no heavier than ten genes.
import type { VNode } from "preact";
import { useMemo, useState } from "preact/hooks";
import { visibleRange } from "@cnx/ui";
import type { GeneNames } from "./genes";

const ROW = 24;
const BODY = 192;
/** Most matches the list keeps; more are said as a count. */
const MOST_MATCHES = 5000;

export interface GeneSelectorProps {
  names: GeneNames;
  chosen: readonly string[];
  missing: readonly string[];
  /** Genes typed or pasted as text. */
  onText: (text: string) => void;
  /** A gene of the list picked or put away. */
  onToggle: (gene: string) => void;
  onClear: () => void;
  /** The pointer is over a gene of the list (`null` when it leaves). */
  onHover?: (gene: string | null) => void;
  /** The id of the text box, when a page has more than one gene box; and the words above it. */
  inputId?: string;
  label?: string;
  /** The field of a toolbar: the list of genes is a pop-up under it, open while the focus is in the selector, and the names not found are said by the page. */
  compact?: boolean;
}

export function GeneSelector({ names, chosen, missing, onText, onToggle, onClear, onHover, inputId = "cnx-gene-input", label = "Genes", compact = false }: GeneSelectorProps): VNode {
  const [text, setText] = useState("");
  const [top, setTop] = useState(0);
  const [open, setOpen] = useState(false);
  const matches = useMemo(() => names.search(text, MOST_MATCHES), [names, text]);
  const picked = new Set(chosen);
  const [start, end] = visibleRange(top, BODY, ROW, matches.length, 4);
  const take = (): void => {
    if (text.trim() === "") return;
    onText(text);
    setText("");
  };
  const rows: VNode[] = [];
  for (let r = start; r < end; r++) {
    const gene = names.names[matches[r] as number] as string;
    rows.push(
      <li
        key={gene}
        role="option"
        aria-selected={picked.has(gene)}
        class={picked.has(gene) ? "cnx-gene cnx-picked" : "cnx-gene"}
        style={{ position: "absolute", top: `${r * ROW}px`, height: `${ROW}px`, left: 0, right: 0 }}
        onClick={() => onToggle(gene)}
        onMouseEnter={() => onHover?.(gene)}
        onMouseLeave={() => onHover?.(null)}
      >
        {gene}
      </li>,
    );
  }
  return (
    <div
      class={compact ? "cnx-geneselector cnx-compact" : "cnx-geneselector"}
      onFocusIn={compact ? () => setOpen(true) : undefined}
      onFocusOut={
        compact
          ? (e) => {
              if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) setOpen(false);
            }
          : undefined
      }
    >
      <label class="cnx-label" for={inputId}>
        {label}
      </label>
      <div class="cnx-gene-entry">
        <input
          id={inputId}
          type="text"
          value={text}
          placeholder="Search, or paste a list of genes"
          autocomplete="off"
          spellcheck={false}
          onInput={(e) => {
            const v = (e.currentTarget as HTMLInputElement).value;
            setText(v);
            setTop(0);
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData("text") ?? "";
            if (/[\s,;]/.test(pasted.trim())) {
              e.preventDefault();
              onText(pasted);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              take();
            }
          }}
        />
        <button type="button" onClick={take} disabled={text.trim() === ""}>
          Add
        </button>
        <button type="button" onClick={onClear} disabled={chosen.length === 0}>
          Clear
        </button>
      </div>
      {chosen.length > 0 && (
        <ul class="cnx-chosen" aria-label="Chosen genes">
          {chosen.map((g) => (
            <li key={g}>
              {g}
              <button type="button" aria-label={`Remove ${g}`} onClick={() => onToggle(g)}>
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      {!compact && missing.length > 0 && (
        <p class="cnx-error" role="status">
          Not found in the data set: {missing.join(", ")}
        </p>
      )}
      <div class="cnx-gene-popup" hidden={compact && !open}>
        <p class="cnx-hint">
          {matches.length.toLocaleString("en-US")}
          {matches.length === MOST_MATCHES ? "+" : ""} of {names.size.toLocaleString("en-US")} genes
        </p>
        <ul class="cnx-gene-list" role="listbox" aria-label="Genes" aria-multiselectable="true" tabIndex={0} style={{ height: `${BODY}px` }} onScroll={(e) => setTop((e.currentTarget as HTMLElement).scrollTop)}>
          <li class="cnx-gene-room" role="presentation" style={{ height: `${matches.length * ROW}px` }} />
          {rows}
        </ul>
      </div>
    </div>
  );
}
