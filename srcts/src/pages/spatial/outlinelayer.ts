// What the Spatial page gives `CellOutlines` for a panel (VIV-19): the colour of a cell's point, the cells that are selected
// and the cell the card is about, each the same function again while what it is made of is the same, so a redraw that
// moves nothing sends nothing to the GPU. The "Cells" switch of the page is the outlines' own mode; the old switch of the
// boundaries is gone, so a section's file is read once, by one reader.
import type { Coloring, OverlayLayer } from "@cnx/render";
import type { Camera2D, Selection } from "@cnx/state";
import type { CellCard } from "../projection/card";
import type { SectionData } from "./data";
import type { CellOutlines } from "./outlines";
import { pointColor } from "./outlinecolors";
import type { Memo } from "./memo";

export interface OutlineHost {
  readonly outlines: CellOutlines;
  readonly memo: Memo;
  readonly card: CellCard;
  readonly state: { readonly value: { readonly selection: Selection | null } };
}

/** What a colour function is made of: the same values give the same colours. */
function colorKey(c: Coloring): unknown[] {
  switch (c.kind) {
    case "none":
      return [c.kind, c.color];
    case "cat":
      return [c.kind, c.codes, c.colors, c.hidden];
    case "num":
      return [c.kind, c.values, c.min, c.max, c.ramp];
    default:
      return [c.kind, c.values, c.max];
  }
}

/** The cell rows the card is on: hovering, and picked (pinned or in the dialog); -1 for none. */
export function cardRows(card: CellCard): { hover: number; picked: number } {
  const v = card.view.value;
  if (v.stage === "hover") return { hover: v.row, picked: -1 };
  if (v.stage === "pinned" || v.stage === "detail") return { hover: -1, picked: v.row };
  return { hover: -1, picked: -1 };
}

/** The outlines to lay over the panel `space` of a section, or `undefined` while nothing is drawn. */
export function outlineCells(me: OutlineHost, space: string, sec: SectionData, camera: Camera2D, size: { width: number; height: number }, shown: Uint8Array, coloring: Coloring): OverlayLayer["cells"] | undefined {
  if (sec.boundaries === null) return undefined;
  const colorAt = me.memo.get(`outline-color|${space}`, colorKey(coloring), () => pointColor(coloring));
  const words = me.state.value.selection?.words ?? null;
  const focus = me.memo.get(`outline-focus|${space}`, [words], () => (words === null ? null : (row: number) => ((words[row >>> 5] as number) & (1 << (row & 31))) !== 0));
  const { hover, picked } = cardRows(me.card);
  return me.outlines.layer({ sec, view: { camera, bounds: sec.bounds, size, yDown: sec.yDown ?? true }, shown, colorAt, focus, hover, picked });
}
