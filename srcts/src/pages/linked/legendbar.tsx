// The legend and the colour bar of the Linked views page, above the canvas as in the old Viewer (C-09 to C-11, C-13, C-14):
// a row of chips headed by the name of the column and a colour bar with its two ends and what it is of.
import { useState } from "preact/hooks";
import type { VNode } from "preact";
import { RAMPS } from "@cnx/render";
import { RAMP } from "../spatial/genes";
import type { LinkedSession } from "./session";

/** A legend with more levels than this folds to a few rows, with a button that opens it (C-11). */
export const LEGEND_LONG = 24;
const gradient = `linear-gradient(to right, ${RAMPS[RAMP].join(", ")})`;

/** An end of the colour bar: one decimal as the old Viewer writes it, and more for a range that is small. */
export function endText(v: number, lo: number, hi: number): string {
  return Math.abs(hi - lo) >= 1 ? v.toFixed(1) : String(Number(v.toPrecision(2)));
}

/** The levels of the column as chips: "name (count)", a click hides one, a double click keeps only it. */
export function LinkedLegend({ session }: { session: LinkedSession }): VNode | null {
  const [open, setOpen] = useState(false);
  const colour = session.state.value.panels[0]?.colorBy;
  const items = session.legend.value;
  if (colour?.kind !== "meta" || items.length === 0) return null;
  const long = items.length > LEGEND_LONG;
  return (
    <div class="cnx-lk-legend" role="group" aria-label={colour.column} data-folded={long && !open ? "true" : undefined}>
      <span class="cnx-lk-legend-title">{colour.column}:</span>
      <ul>
        {items.map((it, i) => (
          <li key={it.label}>
            <button type="button" aria-pressed={!it.hidden} class={it.hidden ? "cnx-hidden" : undefined} onClick={() => session.toggleLevel(i)} onDblClick={() => session.isolateLevel(i)}>
              <span class="cnx-dot" style={{ background: it.color }} aria-hidden="true" />
              <span class="cnx-legend-label">{it.label}</span>
              {items.length > 1 && <span class="cnx-legend-count"> ({it.count.toLocaleString("en-US")})</span>}
            </button>
          </li>
        ))}
      </ul>
      {long && (
        <button type="button" class="cnx-lk-legend-more" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? "Show less" : `Show all ${items.length}`}
        </button>
      )}
    </div>
  );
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
