// What is said about the selected cells: the selection as far as it is drawn,
// the make-up of it by one grouping column (the composition card), and the
// bar that tells what the selection is mostly made of (LNK-042).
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
export function compositionOf(g: GroupData, effective: Selection): CompositionRow[] {
  const count = countSelected(effective);
  const per = selectionLevelCounts(g.column, effective);
  const rows = Array.from(per, (c, i) => ({ label: g.levels[i] as string, color: g.colors[i] as string, count: c, percent: 0 }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
  const top = rows.slice(0, 5);
  const rest = rows.slice(5).reduce((a, r) => a + r.count, 0);
  if (rest > 0) top.push({ label: "Other", color: OTHER_COLOR, count: rest, percent: 0 });
  return top.map((r) => ({ ...r, percent: count === 0 ? 0 : (r.count / count) * 100 }));
}

/** The cells selected that a space has a point for: `rows` is the cell of each point, `null` when the space has every cell. */
export function coveredBy(words: Uint32Array | null, rows: Uint32Array | null, drawn: Uint8Array | null): number {
  if (words === null) return 0;
  let k = 0;
  const n = rows === null ? (drawn?.length ?? words.length * 32) : rows.length;
  for (let i = 0; i < n; i++) {
    const r = rows === null ? i : (rows[i] as number);
    if (((words[r >>> 5] as number) >>> (r & 31)) & 1 && (drawn === null || drawn[r] === 1)) k++;
  }
  return k;
}
