// What is said about the selected cells: the selection as far as it is drawn,
// the make-up of it by one grouping column (the composition card), and the
// bar that tells what the selection is mostly made of (LNK-042).
export { compositionOf, effectiveSelection } from "../scatter/summary";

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
