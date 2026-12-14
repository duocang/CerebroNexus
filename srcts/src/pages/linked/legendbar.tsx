// The colour bar of the Linked views page, above the canvas as in the old Viewer (C-13, C-14): its two ends and what it is of.
import type { VNode } from "preact";
import { ColourBar } from "@cnx/ui";
import { RAMPS } from "@cnx/render";
import { RAMP } from "../spatial/genes";
import type { LinkedSession } from "./session";



/** An end of the colour bar: one decimal as the old Viewer writes it, and more for a range that is small. */
export function endText(v: number, lo: number, hi: number): string {
  return Math.abs(hi - lo) >= 1 ? v.toFixed(1) : String(Number(v.toPrecision(2)));
}

/** The colour bar of a number or a gene: the ends carry `≤` and `≥` when the range cuts off values (LNK-032); the genes of separate panels share one range, said in words. */
export function LinkedColourBar({ session }: { session: LinkedSession }): VNode | null {
  const bar = session.bar.value;
  if (bar === null) return null;
  return (
    <div class="cnx-lk-cbar">
      <ColourBar label={bar.label} min={bar.min} max={bar.max} ramp={RAMPS[RAMP]} clipped={bar.clipped} shared={session.genePanels.on.value} digits="significant" />
    </div>
  );
}
