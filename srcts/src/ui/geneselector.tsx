// The gene field of the pages (C-25), in the shape of the old Viewer's selectize: a field with the chosen genes as
// chips (more than one is a first chip and a "3+" badge; the pop-up under the field then starts with all of them),
// a text box to search or to type or paste names in (Enter takes them), and a pop-up list that draws only the rows in
// view. `single` makes it a one-gene field. "N chosen" and "None" sit in the label's row.
import type { VNode } from "preact";
import { useMemo, useRef, useState } from "preact/hooks";
import { GeneField, GeneList, geneCount, matchGenes, MOST_MATCHES, stepRow } from "./genefield";
import type { GeneIndex } from "./genefield";

export interface GeneSelectorProps {
  names: GeneIndex;
  chosen: readonly string[];
  missing: readonly string[];
  /** Genes typed or pasted as text. */
  onText: (text: string) => void;
  /** A gene of the list picked or put away. */
  onToggle: (gene: string) => void;
  onClear: () => void;
  /** The pointer is over a gene of the list (`null` when it leaves). */
  onHover?: ((gene: string | null) => void) | undefined;
  /** The id of the text box, when a page has more than one gene box; and the words above it. */
  inputId?: string;
  label?: string;
  /** The field of a toolbar: the names not found are said by the page, not under the field. */
  compact?: boolean;
  /** One gene: the field holds a name, not chips. */
  single?: boolean;
  /** What the empty box says; the default is the old Viewer's for the kind of field. */
  placeholder?: string;
}

export const MULTI_PLACEHOLDER = "Search, or paste a list of genes";
export const SINGLE_PLACEHOLDER = "Select a gene...";

export function GeneSelector({ names, chosen, missing, onText, onToggle, onClear, onHover, inputId = "cnx-gene-input", label = "Genes", compact = false, single = false, placeholder }: GeneSelectorProps): VNode {
  const head = (
    <div class="cnx-field-head">
      <label class="cnx-label" for={inputId}>
        {label}
      </label>
      {!single && chosen.length > 1 && (
        <span class="cnx-field-tools">
          <span class="cnx-field-count">{chosen.length} chosen</span>
          <button type="button" onClick={onClear}>
            None
          </button>
        </span>
      )}
    </div>
  );
  const absent =
    !compact && missing.length > 0 ? (
      <p class="cnx-error" role="status">
        Not found in the data set: {missing.join(", ")}
      </p>
    ) : null;
  if (single) {
    return (
      <div class={compact ? "cnx-geneselector cnx-compact cnx-single" : "cnx-geneselector cnx-single"}>
        {head}
        <GeneField names={names} value={chosen[0] ?? ""} placeholder={placeholder ?? SINGLE_PLACEHOLDER} inputId={inputId} onPick={onToggle} onCommit={(t) => (t === "" ? onClear() : onText(t))} onHover={onHover} onClear={onClear} />
        {absent}
      </div>
    );
  }
  return (
    <ManyGenes head={head} absent={absent} compact={compact} names={names} chosen={chosen} onText={onText} onToggle={onToggle} onHover={onHover} inputId={inputId} placeholder={placeholder ?? MULTI_PLACEHOLDER} />
  );
}

interface ManyProps {
  head: VNode;
  absent: VNode | null;
  compact: boolean;
  names: GeneIndex;
  chosen: readonly string[];
  onText: (text: string) => void;
  onToggle: (gene: string) => void;
  onHover?: ((gene: string | null) => void) | undefined;
  inputId: string;
  placeholder: string;
}

/** The chips field: the genes as chips (the first one and "N+" when there are several), the box, the pop-up. */
function ManyGenes({ head, absent, compact, names, chosen, onText, onToggle, onHover, inputId, placeholder }: ManyProps): VNode {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const matches = useMemo(() => (open ? matchGenes(names, text, MOST_MATCHES) : []), [names, open, text]);
  const picked = useMemo(() => new Set(chosen), [chosen]);
  const several = chosen.length > 1;
  const take = (): void => {
    if (text.trim() === "") return;
    onText(text);
    setText("");
    setActive(-1);
  };
  const listId = `${inputId}-list`;
  return (
    <div
      class={compact ? "cnx-geneselector cnx-compact" : "cnx-geneselector"}
      onFocusIn={() => setOpen(true)}
      onFocusOut={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setActive(-1);
          setText("");
          onHover?.(null);
        }
      }}
    >
      {head}
      <div class={open ? "cnx-gene-entry cnx-field cnx-open" : "cnx-gene-entry cnx-field"} onMouseDown={(e) => e.target === e.currentTarget && (e.preventDefault(), input.current?.focus())}>
        {chosen.length > 0 && open && several && <Held label={chosen[0] as string} count={chosen.length} />}
        {chosen.length > 0 && !(open && several) && (
          <ul class="cnx-field-chips" aria-label={several ? "First chosen gene" : "Chosen genes"}>
            {chosen.slice(0, 1).map((g) => (
              <li key={g} class="cnx-tag">
                {g}
                <button type="button" aria-label={`Remove ${g}`} onMouseDown={(e) => e.preventDefault()} onClick={() => onToggle(g)}>
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          ref={input}
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          value={text}
          placeholder={chosen.length === 0 || open ? placeholder : ""}
          autocomplete="off"
          spellcheck={false}
          onInput={(e) => {
            setText((e.currentTarget as HTMLInputElement).value);
            setActive(-1);
          }}
          onPaste={(e) => {
            const pasted = e.clipboardData?.getData("text") ?? "";
            if (/[\s,;]/.test(pasted.trim())) {
              e.preventDefault();
              onText(pasted);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive(stepRow(active, e.key === "ArrowDown" ? 1 : -1, matches.length));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const gene = active >= 0 ? names.names[matches[active] as number] : undefined;
              if (gene !== undefined) onToggle(gene);
              else take();
            } else if (e.key === "Backspace" && text === "" && chosen.length > 0) {
              onToggle(chosen[chosen.length - 1] as string);
            } else if (e.key === "Escape") {
              input.current?.blur();
            }
          }}
        />
        {several && !open && (
          <button type="button" class="cnx-more" aria-label={`Show all ${chosen.length}`} onClick={() => input.current?.focus()}>
            {chosen.length}+
          </button>
        )}
      </div>
      {absent}
      {open && (
        <div class="cnx-gene-popup">
          {several && (
            <div class="cnx-chosen-block">
              <div class="cnx-chosen-head">Chosen ({chosen.length})</div>
              <ul class="cnx-chosen" aria-label="Chosen genes">
                {chosen.map((g) => (
                  <li key={g} class="cnx-tag">
                    {g}
                    <button type="button" aria-label={`Remove ${g}`} onMouseDown={(e) => e.preventDefault()} onClick={() => onToggle(g)}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p class="cnx-hint">{geneCount(matches.length, names.size)}</p>
          <GeneList names={names} matches={matches} picked={picked} active={active} id={listId} onPick={onToggle} onHover={onHover} multiple />
        </div>
      )}
    </div>
  );
}

/** While the list is open the chips are in the list: this keeps the field as wide as it was, so the controls beside it do not move. */
export function Held({ label, count }: { label: string; count: number }): VNode {
  return (
    <>
      <ul class="cnx-field-chips cnx-hold" aria-hidden="true">
        <li class="cnx-tag">
          {label}
          <span>×</span>
        </li>
      </ul>
      <span class="cnx-more cnx-hold" aria-hidden="true">
        {count}+
      </span>
    </>
  );
}
