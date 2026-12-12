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
  onCommit(value: string): void;
}

export function TextField({ field, label, value, refusals, disabled, onCommit }: TextFieldProps): VNode {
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
  return (
    <label class="bld-field">
      <span class="bld-field-label">{label}</span>
      <select data-field={field} value={value} disabled={disabled} onChange={(e) => onCommit((e.currentTarget as HTMLSelectElement).value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}
