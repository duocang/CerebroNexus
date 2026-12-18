// A drop-down with one choice. Everything comes in as props; the one change it
// makes goes out through `onChange`. Keyboard: arrows, Home, End, Enter,
// Space, Escape, and typing the start of a label.
import { Fragment } from "preact";
import { useId, useRef, useState } from "preact/hooks";

export interface Option {
  value: string;
  label: string;
  disabled?: boolean;
  /** Small text after the label, e.g. "too many levels". */
  hint?: string;
  /** The heading the option is listed under; a heading is written where the group begins, so the options of a group are next to each other. */
  group?: string;
}

/** The index of the next enabled option from `from` in direction `dir` (+1 or -1), or `from` if there is none. */
export function nextEnabled(options: readonly Option[], from: number, dir: 1 | -1): number {
  for (let i = from + dir; i >= 0 && i < options.length; i += dir) if (options[i]?.disabled !== true) return i;
  return from;
}

/** The first enabled option after `from` (wrapping) whose label starts with `typed`, or -1. */
export function typeAhead(options: readonly Option[], from: number, typed: string): number {
  const t = typed.toLowerCase();
  const n = options.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    const o = options[i] as Option;
    if (o.disabled !== true && o.label.toLowerCase().startsWith(t)) return i;
  }
  return -1;
}

export interface SelectProps {
  label: string;
  options: readonly Option[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Each option's hint on a line of its own under the label, as the old Viewer's two-line options. */
  stacked?: boolean;
}

export function Select({ label, options, value, onChange, placeholder = "", stacked = false }: SelectProps) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const selected = options.findIndex((o) => o.value === value);
  const [active, setActive] = useState(selected);
  const typed = useRef({ text: "", at: 0 });

  const show = () => {
    setActive(selected >= 0 ? selected : nextEnabled(options, -1, 1));
    setOpen(true);
  };
  const choose = (i: number) => {
    const o = options[i];
    if (o === undefined || o.disabled === true) return;
    onChange(o.value);
    setOpen(false);
  };
  const onKey = (e: KeyboardEvent) => {
    const k = e.key;
    if (k === "ArrowDown" || k === "ArrowUp") {
      e.preventDefault();
      if (!open) return show();
      setActive(nextEnabled(options, active, k === "ArrowDown" ? 1 : -1));
    } else if (k === "Home" || k === "End") {
      e.preventDefault();
      if (!open) show();
      setActive(k === "Home" ? nextEnabled(options, -1, 1) : nextEnabled(options, options.length, -1));
    } else if (k === "Enter" || k === " ") {
      e.preventDefault();
      if (open) choose(active);
      else show();
    } else if (k === "Escape") {
      if (open) {
        e.preventDefault();
        setOpen(false);
      }
    } else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current.text = now - typed.current.at < 700 ? typed.current.text + k : k;
      typed.current.at = now;
      const i = typeAhead(options, typed.current.text.length > 1 ? active - 1 : active, typed.current.text);
      if (i >= 0) {
        if (!open) show();
        setActive(i);
      }
    }
  };

  const listId = `${uid}-list`;
  return (
    <div class="cnx-select">
      <span id={`${uid}-label`} class="cnx-label">
        {label}
      </span>
      <button
        type="button"
        role="combobox"
        class="cnx-select-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-labelledby={`${uid}-label`}
        aria-activedescendant={open && active >= 0 ? `${uid}-o${active}` : undefined}
        onClick={(event) => {
          if (open) {
            setOpen(false);
          } else {
            // A pointer click does not focus buttons in every browser.
            event.currentTarget.focus({ preventScroll: true });
            show();
          }
        }}
        onKeyDown={onKey}
        onBlur={() => setOpen(false)}
      >
        {selected >= 0 ? (options[selected] as Option).label : placeholder}
      </button>
      {open && (
        <ul role="listbox" id={listId} aria-labelledby={`${uid}-label`} class={stacked ? "cnx-select-list cnx-select-stacked" : "cnx-select-list"}>
          {options.map((o, i) => (
            <Fragment key={o.value}>
              {o.group !== undefined && o.group !== options[i - 1]?.group && (
                <li role="presentation" class="cnx-select-group">
                  {o.group}
                </li>
              )}
              <li
                id={`${uid}-o${i}`}
                role="option"
                aria-selected={i === selected}
                aria-disabled={o.disabled === true}
                class={i === active ? "cnx-active" : undefined}
                onMouseDown={(e) => {
                  e.preventDefault();
                  choose(i);
                }}
              >
                {o.label}
                {o.hint !== undefined && <small> {o.hint}</small>}
              </li>
            </Fragment>
          ))}
        </ul>
      )}
    </div>
  );
}
