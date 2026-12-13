// What the session does for the clone panels and for the genes that have a panel each: laying the clones out again,
// selecting the cells of one clone, reading the clonotypes of a selection, reading the genes of the panels in view.
import { setCamera } from "@cnx/state";
import type { Selection } from "@cnx/state";
import { layoutClones, topClonotypes, wordsOfClone } from "./clone";
import type { CloneLayout } from "./clone";
import type { LinkedSession } from "./session";
import { homeCamera } from "./space";
import type { LinkedSpace } from "./space";

/** The most clonotypes the readout of a selection lists (LNK-052). */
export const READOUT_ROWS = 8;

/** The clone panel whose clones the readout and the clonotype table are about: the first one that is drawn. */
export function cloneSpace(me: LinkedSession): LinkedSpace | undefined {
  return me.shownPanels().map((r) => me.spaceOf(r)).find((sp) => sp?.clone !== undefined);
}

/** Lays the clone panels out again (LNK-051): the same cells, a new arrangement; nothing is read. */
export function relayoutClones(me: LinkedSession, mode: CloneLayout): void {
  for (const [key, sp] of [...me.loaded]) {
    if (sp.clone === undefined) continue;
    const layout = layoutClones(mode, sp.clone.layout.rows, sp.clone.layout.clone, sp.clone.nClones);
    const next: LinkedSpace = { ...sp, key: `${key}:${mode}`, data: { ...sp.data, xy: layout.xy, bounds: layout.bounds, pointSize: layout.pointSize }, axes: layout.axes, clone: { ...sp.clone, layout, mode } };
    me.picker?.dropSpace(sp.key);
    me.renderer.removeSpace(sp.key);
    me.loaded.set(key, next);
    me.register(next);
    const i = me.index(sp.ref);
    if (i >= 0) me.state.value = setCamera(me.state.value, i, homeCamera(next));
  }
  me.marks.clear();
}

/** Selects the cells of one clone, in every panel (LNK-053). */
export function selectClone(me: LinkedSession, clone: number): void {
  const sp = cloneSpace(me);
  if (sp?.clone !== undefined) me.setSelectionFrom({ n: me.n, words: wordsOfClone(sp.clone.layout, clone, me.n) }, "Clonotype table");
}

/** What the readout says of the selection now; made again whenever the selection or the drawn cells change. */
export function readClonotypes(me: LinkedSession, effective: Selection | null): void {
  const sp = cloneSpace(me);
  me.readout.value = sp?.clone === undefined || effective === null ? null : topClonotypes(sp.clone.layout, effective.words, READOUT_ROWS);
}

/** Reads the genes of the panels that have a gene each, for the spaces in view; `fetching` holds those that are on their way. */
export function readPanelGenes(me: LinkedSession, fetching: Set<string>): void {
  if (!me.genePanels.on.value) return;
  for (const sp of me.inView()) {
    for (const gene of me.genePanels.genes.value) {
      const key = `${sp.key}|${gene}`;
      if (me.genes.values(sp.data, gene) !== undefined || fetching.has(key)) continue;
      fetching.add(key);
      me.genes.ensure(sp.data, gene).then(
        () => {
          fetching.delete(key);
          if (!me.disposed && !me.dataset.closed) me.redraw();
        },
        (e: unknown) => {
          fetching.delete(key);
          me.fail(e);
        },
      );
    }
  }
}

/** The genes of "Separate panels", by name as typed; one that is not in the data set is told in `genes.missing` and left out. */
export function readTypedGenes(me: LinkedSession, texts: readonly string[]): void {
  const found: string[] = [];
  for (const t of texts) {
    const g = me.genes.resolve(t);
    if (g !== null && !found.includes(g)) found.push(g);
  }
  me.genePanels.set(found, me.state.value.panels.length);
  me.genes.gene.value = me.genePanels.genes.value[0] ?? null;
}
