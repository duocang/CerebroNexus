// What the selection comes to on the cells that are shown: the cells that are both selected and shown, how many,
// and the cell types (or the colour column) they fall into.
import type { Dataset } from "@cnx/dataset";
import { selectionLevelCounts } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import { countSelected } from "@cnx/state";
import type { Selection } from "@cnx/state";
import { OTHER_COLOR } from "@cnx/ui";
import { loadGroup } from "../projection/data";
import type { GroupData } from "../projection/data";

export interface CompositionRow {
  label: string;
  color: string;
  count: number;
  percent: number;
}

export interface Summary {
  selected: number;
  composition: CompositionRow[];
  effective: Selection | null;
}

export interface SummaryContext {
  dataset: Dataset;
  manifest: Manifest;
  groupData: Map<string, GroupData>;
  palette: Readonly<Record<string, readonly string[]>>;
  compositionColumn: string | null;
  colorColumn: string | null;
  disposed: () => boolean;
  /** Called when a column that the composition needs has been read. */
  again: () => void;
}

const TOP = 5;

/** The selection cut to the shown cells; `before` is returned itself when nothing changed. */
export function summariseSelection(ctx: SummaryContext, selection: Selection | null, shown: Uint8Array, before: Selection | null): Summary {
  if (selection === null) return { selected: 0, composition: [], effective: null };
  const words = new Uint32Array(selection.words.length);
  for (let i = 0; i < selection.n; i++) {
    if (((selection.words[i >>> 5] as number) >>> (i & 31)) & 1 && shown[i] === 1) words[i >>> 5] = ((words[i >>> 5] as number) | (1 << (i & 31))) >>> 0;
  }
  const same = before !== null && before.n === selection.n && before.words.every((w, i) => w === words[i]);
  const effective: Selection = same ? before : { n: selection.n, words };
  const count = countSelected(effective);
  const name = ctx.compositionColumn ?? ctx.colorColumn;
  const g = name === null ? undefined : ctx.groupData.get(name);
  if (g === undefined) {
    if (name !== null && count > 0) {
      void loadGroup(ctx.dataset, ctx.manifest, name, ctx.palette[name]).then(
        (loaded) => {
          if (ctx.disposed()) return;
          ctx.groupData.set(name, loaded);
          ctx.again();
        },
        () => undefined,
      );
    }
    return { selected: count, composition: [], effective };
  }
  const per = selectionLevelCounts(g.column, effective);
  const rows = Array.from(per, (c, i) => ({ label: g.levels[i] as string, color: g.colors[i] as string, count: c, percent: 0 }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
  const top = rows.slice(0, TOP);
  const rest = rows.slice(TOP).reduce((a, r) => a + r.count, 0);
  if (rest > 0) top.push({ label: "Other", color: OTHER_COLOR, count: rest, percent: 0 });
  return { selected: count, composition: top.map((r) => ({ ...r, percent: count === 0 ? 0 : (r.count / count) * 100 })), effective };
}
