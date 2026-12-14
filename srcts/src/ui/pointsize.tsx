// The point size (C-20): the slider with the old Viewer's small "Auto" switch at the right of its label (Spatial and
// Linked). On, each section gets the size that suits how densely its cells sit and how large its panel is, and the
// slider rests; off, the slider sets one size.
import type { VNode } from "preact";
import { useId } from "preact/hooks";
import { Slider } from "./slider";
import type { SliderProps } from "./slider";

/** The old Viewer's words for the switch (`ui_point_size.R`). */
export const AUTO_TITLE = "On: each section gets the size that suits how densely its cells sit and how large its panel is. Off: the slider sets one size.";

export interface PointSizeProps extends Omit<SliderProps, "label" | "aside" | "disabled"> {
  label?: string;
  /** With it the switch shows; without it the control is the plain slider. */
  auto?: { on: boolean; onChange: (on: boolean) => void };
}

export function PointSize({ label = "Point size", auto, ...slider }: PointSizeProps): VNode {
  const uid = useId();
  const aside =
    auto === undefined ? undefined : (
      <span class="cnx-switch cnx-switch-small" title={AUTO_TITLE}>
        <label for={`${uid}-auto`}>Auto</label>
        <input id={`${uid}-auto`} type="checkbox" role="switch" checked={auto.on} onChange={(e) => auto.onChange((e.currentTarget as HTMLInputElement).checked)} />
      </span>
    );
  return <Slider label={label} aside={aside} disabled={auto?.on === true} {...slider} />;
}
