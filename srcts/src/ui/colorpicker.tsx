// A colour from a set of swatches or typed as `#rrggbb`. The arrows move
// between swatches; only a valid hex code is sent out.
import { useId, useRef, useState } from "preact/hooks";

export const HEX = /^#[0-9a-fA-F]{6}$/;

export interface ColorPickerProps {
  label: string;
  value: string;
  swatches: readonly string[];
  onChange: (color: string) => void;
}

export function ColorPicker({ label, value, swatches, onChange }: ColorPickerProps) {
  const uid = useId();
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const [text, setText] = useState(value);
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setText(value);
  }
  const at = swatches.findIndex((s) => s.toLowerCase() === value.toLowerCase());
  const [focus, setFocus] = useState(Math.max(0, at));

  const move = (i: number) => {
    const j = (i + swatches.length) % swatches.length;
    setFocus(j);
    refs.current[j]?.focus();
  };
  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === "ArrowRight" || e.key === "ArrowDown") move(i + 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") move(i - 1);
    else if (e.key === "Home") move(0);
    else if (e.key === "End") move(swatches.length - 1);
    else return;
    e.preventDefault();
  };

  return (
    <div class="cnx-color" role="group" aria-labelledby={`${uid}-label`}>
      <span id={`${uid}-label`} class="cnx-label">
        {label}
      </span>
      <div class="cnx-swatches">
        {swatches.map((c, i) => (
          <button
            key={c}
            type="button"
            ref={(el) => {
              refs.current[i] = el;
            }}
            class="cnx-swatch"
            style={{ background: c }}
            aria-label={c}
            aria-pressed={i === at}
            tabIndex={i === focus ? 0 : -1}
            onFocus={() => setFocus(i)}
            onKeyDown={(e) => onKey(e, i)}
            onClick={() => onChange(c)}
          />
        ))}
      </div>
      <input
        type="text"
        value={text}
        maxLength={7}
        spellcheck={false}
        aria-label={`${label} (hex)`}
        aria-invalid={!HEX.test(text)}
        onInput={(e) => {
          const t = (e.currentTarget as HTMLInputElement).value;
          setText(t);
          if (HEX.test(t)) onChange(t.toLowerCase());
        }}
      />
    </div>
  );
}
