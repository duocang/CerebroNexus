// What the panels are called, and whether the data set has the space a panel is of.
import type { SpaceRef } from "@cnx/state";
import type { LinkedSession } from "./session";
import { TREKKER_SPACE } from "./space";
import type { PanelRef } from "./space";

/** The name of a space as the panel is titled. */
export function nameOf(me: LinkedSession, ref: SpaceRef): string {
  if (ref.kind === "clonal") return me.receptors.find((r) => r.id === ref.id)?.name ?? ref.id;
  if (ref.kind === "trekker") return "Physical (Trekker)";
  return ref.kind === "projection" ? (me.projections.find((p) => p.id === ref.id)?.name ?? ref.id) : (me.sections.find((s) => s.id === ref.id)?.name ?? ref.id);
}

/** What a panel is titled: the gene first, when each gene has a panel. */
export function titleOf(me: LinkedSession, ref: PanelRef): string {
  const level = ref.level === undefined ? undefined : me.split.group.value?.levels[ref.level];
  return [level, ref.gene, nameOf(me, ref)].filter(Boolean).join(" · ");
}

/** What a browser without graphics hardware is told: only some of the panels are drawn, and "Show all" draws the rest. */
export function capNote(me: LinkedSession): string | null {
  const shown = me.shownPanels().length;
  return !me.hasGpu() && !me.showAll.value && me.allPanels().length > shown ? `No GPU in this browser: showing ${shown} ${shown === 1 ? "panel" : "panels"} at a time.` : null;
}

/** Whether the data set has a space of this kind and id. */
export function knows(me: LinkedSession, r: SpaceRef): boolean {
  if (r.kind === "projection") return me.projections.some((p) => p.id === r.id);
  if (r.kind === "section") return me.sections.some((s) => s.id === r.id);
  if (r.kind === "clonal") return me.receptors.some((x) => x.id === r.id);
  return r.kind === "trekker" && r.id === TREKKER_SPACE && me.hasTrekker;
}
