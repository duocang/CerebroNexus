// A number between two ends, by a range input (arrows, Home, End, Page keys
// come with it) and the number itself shown.
import { useId } from "preact/hooks";

export interface SliderProps {
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  /** How the number is written; default is the number. */
  format?: (value: number) => string;
}

export function Slider({ label, min, max, step = 1, value, onChange, format = String }: SliderProps) {
  const uid = useId();
  return (
    <div class="cnx-slider">
      <label for={uid} class="cnx-label">
        {label}
      </label>
      <input
        id={uid}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={format(value)}
        onInput={(e) => {
          const v = Number((e.currentTarget as HTMLInputElement).value);
          if (Number.isFinite(v)) onChange(Math.min(max, Math.max(min, v)));
        }}
      />
      <output for={uid}>{format(value)}</output>
    </div>
  );
}
