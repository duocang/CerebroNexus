// A colour chosen from a button that shows it: a chip and its hex code. The
// swatches and the hex box (the ColorPicker) are made only for the one that
// is open, so a column of a thousand levels holds a thousand buttons, not
// forty thousand. One is open at a time: a click anywhere else closes it.
import type { VNode } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { ColorPicker } from "./colorpicker";

export interface ColorFieldProps {
  label: string;
  value: string;
  swatches: readonly string[];
  onChange: (color: string) => void;
}

export function ColorField({ label, value, swatches, onChange }: ColorFieldProps): VNode {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (e: Event): void => {
      if (box.current !== null && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open]);
  return (
    <div
      class="cnx-color-field"
      ref={box}
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <span id={`${uid}-label`} class="cnx-label">
        {label}
      </span>
      <button type="button" class="cnx-color-button" aria-haspopup="dialog" aria-expanded={open} aria-labelledby={`${uid}-label ${uid}-value`} onClick={() => setOpen(!open)}>
        <span class="cnx-color-chip" style={{ background: value }} aria-hidden="true" />
        <span id={`${uid}-value`} class="cnx-color-value">
          {value}
        </span>
      </button>
      {open && (
        <div class="cnx-color-pop" role="dialog" aria-label={`Colour of ${label}`}>
          <ColorPicker label={label} value={value} swatches={swatches} onChange={onChange} />
        </div>
      )}
    </div>
  );
}
