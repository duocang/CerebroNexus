// The controls the pages are made of. A field shows what R holds; what the
// user types is a draft until they commit it (Enter or leaving the field),
// and the draft gives way to R's value when R sends a different one or
// refuses the change.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";

export interface TextFieldProps {
  /** The path of the field in the recipe: the problems of this field point here. */
  field: string;
  label: string;
  value: string;
  /** Counts the refusals; a new count puts R's value back into the field. */
  refusals: number;
  disabled?: boolean;
  /** What applies while the box is empty. */
  placeholder?: string;
  onCommit(value: string): void;
}

export function TextField({ field, label, value, refusals, disabled, placeholder, onCommit }: TextFieldProps): VNode {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value, refusals]);
  const commit = (): void => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <label class="bld-field">
      <span class="bld-field-label">{label}</span>
      <input
        type="text"
        data-field={field}
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        onInput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setDraft(value);
        }}
      />
    </label>
  );
}

export interface ChoiceFieldProps {
  field: string;
  label: string;
  value: string;
  options: ReadonlyArray<{ value: string; label: string }>;
  disabled?: boolean;
  onCommit(value: string): void;
}

export function ChoiceField({ field, label, value, options, disabled, onCommit }: ChoiceFieldProps): VNode {
  // Large metadata lists otherwise repeat thousands of option nodes on
  // every page. Expand before the native picker opens, including by keyboard.
  const [active, setActive] = useState(false);
  const large = options.length > 200;
  const shown = large && !active ? options.filter((o) => o.value === value) : options;
  return (
    <label class="bld-field">
      <span class="bld-field-label">{label}</span>
      <select
        data-field={field}
        value={value}
        disabled={disabled}
        onPointerDown={() => large && setActive(true)}
        onFocus={() => setActive(true)}
        onBlur={() => setActive(false)}
        onChange={(e) => onCommit((e.currentTarget as HTMLSelectElement).value)}
      >
        {shown.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export interface CheckFieldProps {
  field: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onCommit(value: boolean): void;
}

export function CheckField({ field, label, checked, disabled, onCommit }: CheckFieldProps): VNode {
  return (
    <label class="bld-check">
      <input
        type="checkbox"
        data-field={field}
        checked={checked}
        disabled={disabled}
        onChange={(e) => {
          const box = e.currentTarget as HTMLInputElement;
          onCommit(box.checked);
          // the box shows what R holds: it turns over when R's state says so, and stays as it was when R refuses
          box.checked = checked;
        }}
      />
      <span>{label}</span>
    </label>
  );
}

export interface NumberFieldProps {
  field: string;
  label: string;
  value: number | null;
  min: number;
  max: number;
  refusals: number;
  disabled?: boolean;
  placeholder?: string;
  /** `null` when the box was emptied: the default applies again. */
  onCommit(value: number | null): void;
}

export function NumberField({ field, label, value, min, max, refusals, disabled, placeholder, onCommit }: NumberFieldProps): VNode {
  const shown = value === null ? "" : String(value);
  const [draft, setDraft] = useState(shown);
  useEffect(() => setDraft(shown), [shown, refusals]);
  const commit = (): void => {
    if (draft === shown) return;
    const n = draft.trim() === "" ? null : Number(draft);
    if (n !== null && !Number.isInteger(n)) setDraft(shown);
    else onCommit(n);
  };
  return (
    <label class="bld-field">
      <span class="bld-field-label">{label}</span>
      <input
        type="number"
        data-field={field}
        min={min}
        max={max}
        step={1}
        value={draft}
        disabled={disabled}
        placeholder={placeholder}
        onInput={(e) => setDraft((e.currentTarget as HTMLInputElement).value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") commit();
          else if (e.key === "Escape") setDraft(shown);
        }}
      />
    </label>
  );
}
