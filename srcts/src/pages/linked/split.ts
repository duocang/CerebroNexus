import { signal } from "@preact/signals";
import { FLAG_HIDDEN, FLAG_SELECTED } from "@cnx/render";
import type { GroupData } from "../projection/data";
import { usedLevels } from "../projection/split";
import { gatherFlags } from "../spatial/data";
import { PANEL_LIMIT } from "./genepanels";
import type { LinkedSession } from "./session";
import type { LinkedSpace, PanelRef } from "./space";

export class LinkedSplit {
  readonly group = signal<GroupData | null>(null);
  private levels: number[] = [];
  private live = new Set<string>();
  private ticket = 0;

  async choose(me: LinkedSession, column: string): Promise<void> {
    const ticket = ++this.ticket;
    try {
      const group = column ? await me.reader.group(column) : null;
      if (me.disposed || ticket !== this.ticket) return;
      this.levels = group ? usedLevels(group.column.codes, group.levels.length) : [];
      this.group.value = group;
      me.enlarge(null);
      me.updateNotice();
      me.load();
      me.push();
    } catch (error) {
      if (!me.disposed && ticket === this.ticket) me.fail(error);
    }
  }

  expand(refs: PanelRef[]): PanelRef[] {
    if (!this.group.value) return refs;
    const out: PanelRef[] = [];
    for (const level of this.levels) {
      for (const ref of refs) {
        if (out.length === PANEL_LIMIT) return out;
        out.push({ ...ref, level });
      }
    }
    return out;
  }

  notice(count: number): string | null {
    const total = this.levels.length * count;
    return total > PANEL_LIMIT ? `Split by would make ${total} panels. Showing the first ${PANEL_LIMIT}.` : null;
  }

  legend() {
    const g = this.group.value;
    if (!g) return undefined;
    return { title: g.name, items: this.levels.slice(0, PANEL_LIMIT).map((i) => ({ label: g.levels[i]!, color: g.colors[i]! })) };
  }

  key(sp: LinkedSpace, ref: PanelRef): string {
    return ref.level === undefined ? sp.key : JSON.stringify([sp.key, this.group.value?.name, ref.level]);
  }

  prune(me: LinkedSession, next = new Set<string>()): void {
    for (const key of this.live) if (!next.has(key)) {
      me.renderer.removeSpace(key);
      me.picker?.dropSpace(key);
    }
    this.live = next;
  }

  // Register only visible space/level pairs. All genes of a pair share one picking index.
  apply(me: LinkedSession, present: Uint8Array, mask: Uint8Array, shown: Uint8Array, words: Uint32Array | null): void {
    const g = this.group.value;
    if (!g) return this.prune(me);
    const refs = me.shownPanels();
    const next = new Set<string>();
    for (const b of me.arranged().boxes) {
      const ref = refs[b.index];
      if (!b.visible || ref?.level === undefined) continue;
      const sp = me.spaceOf(ref);
      if (!sp) continue;
      const key = this.key(sp, ref);
      if (next.has(key)) continue;
      next.add(key);
      if (!this.live.has(key)) me.register({ ...sp, key });
      const flags = gatherFlags(mask, words, sp.data.rows, FLAG_HIDDEN, FLAG_SELECTED);
      const skip = new Uint8Array(sp.data.n);
      for (let i = 0; i < sp.data.n; i++) {
        const row = sp.data.rows[i]!;
        if (g.column.codes[row] !== ref.level) flags[i] = FLAG_HIDDEN;
        else present[row] = 1;
        if (flags[i]! & FLAG_HIDDEN || !shown[row]) skip[i] = 1;
      }
      me.renderer.setFlags(key, flags);
      me.renderer.setOrder(key, me.genePanels.on.value ? null : me.genes.order(sp.data));
      me.picker?.setSkip(key, skip);
    }
    this.prune(me, next);
  }
}
