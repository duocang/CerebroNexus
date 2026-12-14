// The colour bar of a number or a gene, one row above the picture as in the old Viewer (`#cv-cbar`): the low end, the
// gradient, the high end, and what it is of. The ends carry "≤" and "≥" (no space) when the range cuts values off; several
// genes in separate panels share one range, said in words; a panel that has a colour of its own (Distinct) carries a small
// gradient after its title. Pages write their own bars today (Linked views, Gene expression, Spatial, Trekker); this is the
// one they are to take.
import type { VNode } from "preact";

export interface ColourBarProps {
  /** The colours of the gradient, low to high. */
  ramp: readonly string[];
  min: number;
  max: number;
  /** What it is of, written after the bar ("GENE (log-normalised)"); default "expression". */
  label?: string;
  /** The range cuts values off: "≤" before the low end and "≥" before the high one. */
  clipped?: boolean;
  /** Write only the range in words and leave the gradient out ("Shared expression range: 0.0–5.2"). */
  shared?: boolean;
  /** How the ends are written: `fixed` is the old Viewer's one decimal; `significant` writes a range under 1 with two significant digits (Linked views). */
  digits?: "fixed" | "significant";
}

/** The CSS gradient of a ramp, from left to right. */
export const gradientOf = (ramp: readonly string[]): string => `linear-gradient(to right, ${ramp.join(", ")})`;

/** One end of the bar. */
export function colourBarText(v: number, lo: number, hi: number, digits: "fixed" | "significant" = "fixed"): string {
  return digits === "significant" && Math.abs(hi - lo) < 1 ? String(Number(v.toPrecision(2))) : v.toFixed(1);
}

export function ColourBar({ ramp, min, max, label = "expression", clipped = false, shared = false, digits = "fixed" }: ColourBarProps): VNode {
  const lo = colourBarText(min, min, max, digits);
  const hi = colourBarText(max, min, max, digits);
  if (shared) {
    return (
      <div class="cnx-cbar" data-shared>
        <span>
          {label}: {lo}–{hi}
        </span>
      </div>
    );
  }
  const left = `${clipped ? "≤" : ""}${lo}`;
  const right = `${clipped ? "≥" : ""}${hi}`;
  return (
    <div class="cnx-cbar">
      <span class="cnx-colorbar" aria-label={`${label}: colour scale ${left} to ${right}`}>
        <span>{left}</span>
        <span class="cnx-ramp" style={{ background: gradientOf(ramp) }} />
        <span>{right}</span>
        <span class="cnx-cbar-note">{label}</span>
      </span>
    </div>
  );
}

/** The small gradient after the title of a panel that has a colour of its own. */
export function MiniRamp({ ramp }: { ramp: readonly string[] }): VNode {
  return <span class="cnx-mini-ramp" style={{ background: gradientOf(ramp) }} aria-hidden="true" />;
}
