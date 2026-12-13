// "Group filters" of the Settings drawer (PJ-09, PJ-10): a chip for each grouping
// variable that says how many of its levels are kept ("cell_type 3/7"), and a menu
// under it with All and None and a colour dot and a box for each level. All the
// levels kept is no filter at all. A filter on a number, which the old Viewer did
// not have, keeps its row below the chips.
import type { VNode } from "preact";
import { levelColors } from "@cnx/derive";
import { NumberRange, PopMenu, Section, Select } from "@cnx/ui";
import type { Manifest } from "@cnx/protocol";
import type { FilterSession } from "./filters";

/** What the chips use of a page's session: the filter calls both the single panel and the split have. */
export type GroupFilterSession = FilterSession & { readonly manifest: Manifest };

export const GROUP_FILTERS_TITLE = "Group filters for projection";
export const GROUP_FILTERS_INFO =
  "The elements in this panel allow you to select which cells should be plotted based on the group(s) they belong to. For each grouping variable, you can activate or deactivate group levels. Only cells that pass all filters (for each grouping variable) are shown in the projection.";

/** Keeps these levels of a column: every level is no filter at all, none is no cell. */
export async function keepLevels(session: FilterSession, column: string, levels: readonly number[]): Promise<void> {
  const info = session.filterable.find((c) => c.name === column);
  if (info === undefined || info.kind !== "categorical") return;
  if (levels.length === info.levels.length) return session.removeFilterOn(column);
  await session.addFilter(column);
  await session.changeFilter({ kind: "categorical", column, levels: [...levels].sort((a, b) => a - b) });
}

/** The chip text: the column and how many of its levels are kept. */
export const chipText = (column: string, kept: number, all: number): string => `${column} ${kept}/${all}`;

function Chip({ session, column, levels }: { session: GroupFilterSession; column: string; levels: string[] }): VNode {
  const filter = session.state.value.filters.find((f) => f.column === column);
  const kept = new Set(filter?.kind === "categorical" ? filter.levels : levels.map((_, i) => i));
  const meta = session.manifest.meta.find((m) => m.name === column);
  const colors = levelColors(levels.length, meta?.kind === "categorical" ? meta.colors : null, session.state.value.palette[column]);
  const set = (next: Iterable<number>): void => void keepLevels(session, column, [...next]);
  return (
    <PopMenu
      class="cnx-chip"
      menuClass="cnx-chip-menu"
      trigger={(t) => (
        <button type="button" class={kept.size === levels.length ? "cnx-chip-button" : "cnx-chip-button cnx-active"} aria-haspopup="true" aria-expanded={t.open} aria-controls={t.menu} data-column={column} onClick={t.toggle}>
          {chipText(column, kept.size, levels.length)}
        </button>
      )}
    >
      <div class="cnx-chip-actions">
        <button type="button" onClick={() => set(levels.map((_, i) => i))}>
          All
        </button>
        <button type="button" onClick={() => set([])}>
          None
        </button>
      </div>
      <div class="cnx-chip-levels">
        {levels.map((level, i) => (
          <label key={i} class="cnx-check">
            <input
              type="checkbox"
              checked={kept.has(i)}
              onChange={(e) => {
                const next = new Set(kept);
                if ((e.currentTarget as HTMLInputElement).checked) next.add(i);
                else next.delete(i);
                set(next);
              }}
            />
            <span class="cnx-dot" style={{ background: colors[i] }} aria-hidden="true" />
            {level}
          </label>
        ))}
      </div>
    </PopMenu>
  );
}

export function GroupFilters({ session }: { session: GroupFilterSession }): VNode | null {
  if (session.filterable.length === 0) return null;
  const active = session.state.value.filters;
  const numbers = session.filterable.filter((c) => c.kind === "numeric");
  const free = numbers.filter((c) => !active.some((f) => f.column === c.name));
  return (
    <Section title="Group filters" infoTitle={GROUP_FILTERS_TITLE} info={GROUP_FILTERS_INFO}>
      <div class="cnx-filters">
        <div class="cnx-chips">
          {session.filterable.map((c) => (c.kind === "categorical" ? <Chip key={c.name} session={session} column={c.name} levels={c.levels} /> : null))}
        </div>
        {active
          .filter((f) => f.kind === "numeric")
          .map((f) => {
            const info = numbers.find((c) => c.name === f.column);
            return (
              <div key={f.column} class="cnx-filter" data-column={f.column}>
                <NumberRange label={f.column} low={info?.kind === "numeric" ? info.min : null} high={info?.kind === "numeric" ? info.max : null} min={f.min} max={f.max} onChange={(r) => void session.changeFilter({ kind: "numeric", column: f.column, ...r })} />
                <button type="button" aria-label={`Remove the filter on ${f.column}`} onClick={() => session.removeFilterOn(f.column)}>
                  Remove
                </button>
              </div>
            );
          })}
        {free.length > 0 && <Select label="Add a filter on a number" value={null} placeholder="Choose a column…" options={free.map((c) => ({ value: c.name, label: c.name, hint: "number" }))} onChange={(c) => void session.addFilter(c)} />}
      </div>
    </Section>
  );
}
