import type { LinkedSession } from "./session";
import type { PanelRef } from "./space";

// Both rendering and hit testing must exclude the cells of other split levels.
export function outlineRows(me: LinkedSession, ref: PanelRef): Uint8Array | undefined {
  const shown = me.drawn?.shown;
  const codes = me.split.group.value?.column.codes;
  const level = ref.level;
  if (!shown || !codes || level === undefined) return shown;
  return me.memo.get(`linked-rows|${level}`, [shown, codes], () => {
    const rows = new Uint8Array(shown.length);
    for (let i = 0; i < rows.length; i++) if (codes[i] === level) rows[i] = shown[i]!;
    return rows;
  });
}
