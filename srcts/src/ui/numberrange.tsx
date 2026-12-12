// Two number boxes for a range with open ends: a box left empty is no bound.
import { useId } from "preact/hooks";

export interface NumberRangeProps {
  label: string;
  /** The values the column takes; shown in an empty box as what it is open to. */
  low: number | null;
  high: number | null;
  min: number | null;
  max: number | null;
  onChange: (range: { min: number | null; max: number | null }) => void;
}

const parse = (text: string): number | null | undefined => {
  if (text.trim() === "") return null;
  const v = Number(text);
  return Number.isFinite(v) ? v : undefined;
};

export function NumberRange({ label, low, high, min, max, onChange }: NumberRangeProps) {
  const uid = useId();
  const show = (v: number | null) => (v === null ? "" : String(v));
  const edit = (side: "min" | "max") => (e: Event) => {
    const v = parse((e.currentTarget as HTMLInputElement).value);
    if (v === undefined) return;
    onChange(side === "min" ? { min: v, max } : { min, max: v });
  };
  return (
    <div class="cnx-range" role="group" aria-labelledby={`${uid}-label`}>
      <span id={`${uid}-label`} class="cnx-label">
        {label}
      </span>
      <input type="number" step="any" aria-label={`${label} from`} placeholder={low === null ? "min" : String(low)} value={show(min)} onChange={edit("min")} />
      <span aria-hidden="true">to</span>
      <input type="number" step="any" aria-label={`${label} to`} placeholder={high === null ? "max" : String(high)} value={show(max)} onChange={edit("max")} />
    </div>
  );
}
