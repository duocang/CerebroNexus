// A list of choices with a check box each, for picking several. Space toggles
// the one in focus; the arrows move; Home and End jump.
import { useId, useRef, useState } from "preact/hooks";
import { nextEnabled } from "./select";
import type { Option } from "./select";

export interface MultiSelectProps {
  label: string;
  options: readonly Option[];
  values: readonly string[];
  onChange: (values: string[]) => void;
  /** Most that may be chosen; further boxes are disabled once reached. */
  max?: number;
}

export function MultiSelect({ label, options, values, onChange, max }: MultiSelectProps) {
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
        <button type="button" onClick={() => onChange(options.filter((o) => o.disabled !== true).map((o) => o.value).slice(0, max))}>
          All
        </button>{" "}
        <button type="button" onClick={() => onChange([])}>
          None
        </button>
      </div>
    </fieldset>
  );
}
