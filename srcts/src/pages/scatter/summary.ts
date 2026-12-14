// Shared by Linked views and the scatter panels.
import { countSelected } from "@cnx/state";
import type { Selection } from "@cnx/state";
import { selectionLevelCounts } from "@cnx/derive";
import { OTHER_COLOR } from "@cnx/ui";
import type { CompositionRow } from "../projection/session";
import type { GroupData } from "../projection/data";

/**
 * The cells of the selection that are drawn (`drawn[i]` is 1). Returns `before`
 * itself when nothing differs, so what depends on it does not run again.
 */
export function effectiveSelection(selection: Selection | null, drawn: Uint8Array, before: Selection | null): Selection | null {
  if (selection === null) return null;
  const words = new Uint32Array(selection.words.length);
  for (let i = 0; i < selection.n; i++) {
    if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1 && drawn[i] === 1) words[i >>> 5] = ((words[i >>> 5] as number) | (1 << (i & 31))) >>> 0;
  }
  const same = before !== null && before.n === selection.n && before.words.every((w, i) => w === words[i]);
  return same ? before : { n: selection.n, words };
}

/** The biggest five levels of the selection and the rest as "Other" (PRJ-124). */
export function compositionOf(g: GroupData, effective: Selection, count = countSelected(effective)): CompositionRow[] {
  const per = selectionLevelCounts(g.column, effective);
  const rows = Array.from(per, (c, i) => ({ label: g.levels[i] as string, color: g.colors[i] as string, count: c, percent: 0 }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
  const top = rows.slice(0, 5);
  const rest = rows.slice(5).reduce((a, r) => a + r.count, 0);
  if (rest > 0) top.push({ label: "Other", color: OTHER_COLOR, count: rest, percent: 0 });
  return top.map((r) => ({ ...r, percent: count === 0 ? 0 : (r.count / count) * 100 }));
}
