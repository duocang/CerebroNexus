import { capPanels } from "@cnx/layout";
import { FLAG_HIDDEN } from "@cnx/render";
import type { GroupData, SpaceData } from "../projection/data";
import type { PickerPort } from "../projection/session";
import { usedLevels } from "../projection/split";
import type { Drawn } from "./drawn";
import type { RendererPort } from "./session";

interface Facet {
  key: string;
  visible: number;
  codes: ArrayLike<number>;
  level: number;
}

// A group shares its coordinates and picking index across all gene panels.
export class GroupPanels {
  private flags: Uint8Array | null = null;
  private active = new Map<string, Facet>();

  legend(group: GroupData) {
    return Array.from(this.active.values(), ({ level }) => ({ label: group.levels[level]!, color: group.colors[level]! }));
  }

  clear(renderer: RendererPort, picker: PickerPort | null): void {
    for (const key of this.active.keys()) {
      renderer.removeSpace(key);
      picker?.dropSpace(key);
    }
    this.active.clear();
  }

  apply(flags: Uint8Array, renderer: RendererPort, picker: PickerPort | null): void {
    this.flags = flags;
    for (const facet of this.active.values()) {
      const mask = flags.slice();
      const skip = new Uint8Array(flags.length);
      facet.visible = 0;
      for (let i = 0; i < flags.length; i++) {
        if (facet.codes[i] !== facet.level || (flags[i]! & FLAG_HIDDEN)) {
          mask[i] = FLAG_HIDDEN;
          skip[i] = 1;
        } else facet.visible++;
      }
      renderer.setFlags(facet.key, mask);
      picker?.setSkip(facet.key, skip);
    }
  }

  make(source: Drawn[], group: GroupData | null, space: SpaceData, base: string, rank: Uint32Array, renderer: RendererPort, picker: PickerPort | null, software: boolean, every: boolean, keep: number[] | null) {
    if (!group) {
      this.clear(renderer, picker);
      return { rows: source, notice: null };
    }
    const codes = group.column.codes;
    const present = usedLevels(codes, group.levels.length);
    const levels = keep?.length ? present.filter((level) => keep.includes(level)) : present;
    if (levels.length === 0) {
      this.clear(renderer, picker);
      return { rows: source, notice: "No groups to show." };
    }
    const cap = capPanels(source.length * levels.length, !software, every);
    const rows: Drawn[] = [];
    const next = new Map<string, Facet>();
    for (const level of levels) {
      if (rows.length >= cap.shown) break;
      const key = JSON.stringify([base, group.name, level]);
      const facet = this.active.get(key) ?? { key, level, codes, visible: 0 };
      if (!this.active.has(key)) {
        const { xy, z, bounds } = space;
        renderer.addSpace(key, { xy, rank, bounds, yDown: false, ...(z === null ? {} : { z }) });
        picker?.setSpace({ id: key, xy, z, rows: null, total: rank.length, bounds, yDown: false });
      }
      next.set(key, facet);
      renderer.setOrder(key, source[0]?.order ?? null);
      for (const row of source) {
        if (rows.length >= cap.shown) break;
        rows.push({ ...row, facet, id: row.id + "-" + level, label: [group.levels[level], row.label].filter(Boolean).join(" · ") });
      }
    }
    for (const key of next.keys()) this.active.delete(key);
    this.clear(renderer, picker);
    this.active = next;
    this.apply(this.flags ?? new Uint8Array(rank.length), renderer, picker);
    return { rows, notice: cap.notice };
  }
}
