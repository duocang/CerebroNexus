// The Z and T sliders of a picture that has planes (VIV-201, VIV-15): one row for each, the name, a slider from 1 to the
// number of planes, and what the plane is (`3 / 11`, and for Z how deep). The row only shows what it is given; the
// plane the user picks goes out through `onChange`.
import type { VNode } from "preact";
import { planeFromSlider } from "@cnx/derive";
import type { PlaneSlider } from "@cnx/derive";

export interface PlaneSlidersProps {
  sliders: readonly PlaneSlider[];
  /** The user moved a slider: the axis and the plane, 0-based. */
  onChange: (axis: "z" | "t", at: number) => void;
}

export function PlaneSliders({ sliders, onChange }: PlaneSlidersProps): VNode {
  return (
    <div class="cnx-channel-stack">
      {sliders.map((s) => (
        <label class="cnx-channel-plane" key={s.axis}>
          <span class="cnx-channel-plane-name">{s.name}</span>
          <input type="range" min={1} max={s.size} step={1} value={s.at + 1} aria-label={`${s.name} plane`} onInput={(e) => onChange(s.axis, planeFromSlider(Number((e.currentTarget as HTMLInputElement).value), s.size))} />
          <span class="cnx-channel-plane-at">{s.text}</span>
        </label>
      ))}
    </div>
  );
}
