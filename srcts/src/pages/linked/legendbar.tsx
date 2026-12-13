// The colour bar of the Linked views page, above the canvas as in the old Viewer (C-13, C-14): its two ends and what it is of.
import type { VNode } from "preact";
import { RAMPS } from "@cnx/render";
import { RAMP } from "../spatial/genes";
import type { LinkedSession } from "./session";

const gradient = `linear-gradient(to right, ${RAMPS[RAMP].join(", ")})`;

/** An end of the colour bar: one decimal as the old Viewer writes it, and more for a range that is small. */
export function endText(v: number, lo: number, hi: number): string {
  return Math.abs(hi - lo) >= 1 ? v.toFixed(1) : String(Number(v.toPrecision(2)));
}

/** The colour bar of a number or a gene: the ends carry `≤` and `≥` when the range cuts off values (LNK-032); the genes of separate panels share one range, said in words. */
export function LinkedColourBar({ session }: { session: LinkedSession }): VNode | null {
  const bar = session.bar.value;
  if (bar === null) return null;
  const lo = endText(bar.min, bar.min, bar.max);
  const hi = endText(bar.max, bar.min, bar.max);
  if (session.genePanels.on.value) {
    return (
      <div class="cnx-lk-cbar" data-shared>
        <span>
          {bar.label}: {lo}–{hi}
        </span>
      </div>
    );
  }
  const left = `${bar.clipped ? "≤" : ""}${lo}`;
  const right = `${bar.clipped ? "≥" : ""}${hi}`;
  return (
    <div class="cnx-lk-cbar">
      <span class="cnx-colorbar" aria-label={`${bar.label}: colour scale ${left} to ${right}`}>
        <span>{left}</span>
        <span class="cnx-ramp" style={{ background: gradient }} />
        <span>{right}</span>
        <span class="cnx-lk-cbar-note">{bar.label}</span>
      </span>
    </div>
  );
}
