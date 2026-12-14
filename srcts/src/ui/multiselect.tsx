// A list of choices for picking several. As a list (the default): a check box each, Space toggles the one in focus,
// the arrows move, Home and End jump. As chips (`chips`, C-26): the old Viewer's selectize field, the chosen ones as
// chips with a cross (the first one and "3+" when there are several), and a pop-up list of check boxes that opens when
// the field has the focus and starts with all the chosen ones.
import type { VNode } from "preact";
import { useId, useRef, useState } from "preact/hooks";
import { Held } from "./geneselector";
import { nextEnabled } from "./select";
import type { Option } from "./select";

export interface MultiSelectProps {
  label: string;
  options: readonly Option[];
  values: readonly string[];
  onChange: (values: string[]) => void;
  /** Most that may be chosen; further boxes are disabled once reached. */
  max?: number;
  /** The shape of a toolbar field: chips and a pop-up list, not a list that is always open. */
  chips?: boolean;
  /** What the empty chips field says. */
  placeholder?: string;
  /** At least one stays chosen: the last chip has no cross (the old Sections and Panels fields). */
  keepOne?: boolean;
  /** Chips only: "N of M" and the buttons in the label's row; "one" is All and One, "none" is All and None. */
  tools?: "one" | "none" | undefined;
  /** Chips only: the pointer or the focus is on a chosen or listed option (`null` when it leaves). */
  onHover?: (value: string | null) => void;
}

/** The values that "All" chooses: every option that can be, at most `max`. */
export function allValues(options: readonly Option[], max?: number): string[] {
  return options.filter((o) => o.disabled !== true).map((o) => o.value).slice(0, max);
}

export function MultiSelect(props: MultiSelectProps): VNode {
  return props.chips === true ? <ChipsSelect {...props} /> : <ListSelect {...props} />;
}

function ListSelect({ label, options, values, onChange, max }: MultiSelectProps): VNode {
  const uid = useId();
  const [focus, setFocus] = useState(0);
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const chosen = new Set(values);
  const full = max !== undefined && values.length >= max;

  const toggle = (value: string) => {
    if (chosen.has(value)) onChange(values.filter((v) => v !== value));
    else if (!full) onChange([...values, value]);
  };
  // a box that cannot be chosen cannot take the focus, so the arrows step over it
  const move = (from: number, dir: 1 | -1) => {
    const j = nextEnabled(options, from, dir);
    setFocus(j);
    refs.current[j]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === "ArrowDown") move(i, 1);
    else if (e.key === "ArrowUp") move(i, -1);
    else if (e.key === "Home") move(-1, 1);
    else if (e.key === "End") move(options.length, -1);
    else return;
    e.preventDefault();
  };

  return (
    <fieldset class="cnx-multiselect" aria-labelledby={`${uid}-label`}>
      <legend id={`${uid}-label`}>{label}</legend>
      <div role="group" aria-label={label}>
        {options.map((o, i) => (
          <label key={o.value} class="cnx-check">
            <input
              type="checkbox"
              ref={(el) => {
                refs.current[i] = el;
              }}
              tabIndex={i === focus ? 0 : -1}
              checked={chosen.has(o.value)}
              disabled={o.disabled === true || (full && !chosen.has(o.value))}
              onFocus={() => setFocus(i)}
              onKeyDown={(e) => onKey(e, i)}
              onChange={() => toggle(o.value)}
            />{" "}
            {o.label}
          </label>
        ))}
      </div>
      <div class="cnx-multiselect-actions">
        <button type="button" onClick={() => onChange(allValues(options, max))}>
          All
        </button>{" "}
        <button type="button" onClick={() => onChange([])}>
          None
        </button>
      </div>
    </fieldset>
  );
}

function ChipsSelect({ label, options, values, onChange, max, placeholder = "Select…", keepOne = false, tools, onHover }: MultiSelectProps): VNode {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const chosen = new Set(values);
  const full = max !== undefined && values.length >= max;
  const labelOf = (v: string): string => options.find((o) => o.value === v)?.label ?? v;
  const shown = text.trim() === "" ? options : options.filter((o) => o.label.toLowerCase().includes(text.trim().toLowerCase()));
  const several = values.length > 1;
  const last = keepOne && values.length <= 1;

  const toggle = (value: string): void => {
    if (chosen.has(value)) {
      if (!(keepOne && values.length <= 1)) onChange(values.filter((v) => v !== value));
    } else if (!full) onChange([...values, value]);
  };
  const chip = (v: string): VNode => (
    <li key={v} class="cnx-tag" onMouseEnter={() => onHover?.(v)} onMouseLeave={() => onHover?.(null)}>
      {labelOf(v)}
      {!last && (
        <button type="button" aria-label={`Remove ${labelOf(v)}`} onMouseDown={(e) => e.preventDefault()} onClick={() => toggle(v)}>
          ×
        </button>
      )}
    </li>
  );
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      const from = active < 0 ? (dir === 1 ? -1 : shown.length) : active;
      setActive(nextEnabled(shown, from, dir));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = active >= 0 ? shown[active] : undefined;
      if (o !== undefined && o.disabled !== true) toggle(o.value);
    } else if (e.key === "Backspace" && text === "" && values.length > 0) {
      toggle(values[values.length - 1] as string);
    } else if (e.key === "Escape") {
      input.current?.blur();
    }
  };
  const total = options.filter((o) => o.disabled !== true).length;
  return (
    <div
      class={open ? "cnx-multiselect cnx-chips cnx-open" : "cnx-multiselect cnx-chips"}
      onFocusIn={() => setOpen(true)}
      onFocusOut={(e) => {
        if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) {
          setOpen(false);
          setText("");
          setActive(-1);
          onHover?.(null);
        }
      }}
    >
      <div class="cnx-field-head">
        <label class="cnx-label" for={`${uid}-input`}>
          {label}
        </label>
        {tools !== undefined && total > 1 && (
          <span class="cnx-field-tools">
            <span class="cnx-field-count">
              {values.length} of {total}
            </span>
            <button type="button" disabled={values.length >= total || full} onClick={() => onChange(allValues(options, max))}>
              All
            </button>
            {tools === "one" ? (
              <button type="button" disabled={values.length <= 1} onClick={() => onChange(values.slice(0, 1))}>
                One
              </button>
            ) : (
              <button type="button" disabled={values.length < 1} onClick={() => onChange([])}>
                None
              </button>
            )}
          </span>
        )}
      </div>
      <div class="cnx-field" title={last ? "At least one is needed" : undefined} onMouseDown={(e) => e.target === e.currentTarget && (e.preventDefault(), input.current?.focus())}>
        {values.length > 0 && open && several && <Held label={labelOf(values[0] as string)} count={values.length} />}
        {values.length > 0 && !(open && several) && <ul class="cnx-field-chips">{chip(values[0] as string)}</ul>}
        <input
          ref={input}
          id={`${uid}-input`}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${uid}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 ? `${uid}-o${active}` : undefined}
          value={text}
          placeholder={values.length === 0 ? placeholder : ""}
          autocomplete="off"
          spellcheck={false}
          onInput={(e) => {
            setText((e.currentTarget as HTMLInputElement).value);
            setActive(-1);
          }}
          onKeyDown={onKey}
        />
        {several && !open && (
          <button type="button" class="cnx-more" aria-label={`Show all ${values.length}`} onClick={() => input.current?.focus()}>
            {values.length}+
          </button>
        )}
      </div>
      {open && (
        <div class="cnx-chips-popup">
          {several && (
            <div class="cnx-chosen-block">
              <div class="cnx-chosen-head">Chosen ({values.length})</div>
              <ul class="cnx-chosen" aria-label={`Chosen: ${label}`}>
                {values.map(chip)}
              </ul>
            </div>
          )}
          <div role="group" aria-label={label} id={`${uid}-list`} class="cnx-chips-list">
            {shown.map((o, i) => (
              <label
                key={o.value}
                id={`${uid}-o${i}`}
                class={`cnx-check cnx-option${i === active ? " cnx-active" : ""}`}
                onMouseEnter={() => onHover?.(o.value)}
                onMouseLeave={() => onHover?.(null)}
              >
                <input
                  type="checkbox"
                  checked={chosen.has(o.value)}
                  disabled={o.disabled === true || (full && !chosen.has(o.value)) || (keepOne && chosen.has(o.value) && values.length <= 1)}
                  onChange={() => toggle(o.value)}
                />{" "}
                {o.label}
                {o.hint !== undefined && <small> {o.hint}</small>}
              </label>
            ))}
            {shown.length === 0 && <p class="cnx-hint">No match</p>}
          </div>
        </div>
      )}
    </div>
  );
}
