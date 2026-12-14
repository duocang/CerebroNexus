// The filters of the Linked views page (LNK-020 and its kin): a filter is put in force only once the values it tests are here.
import type { Column, Columns } from "@cnx/derive";
import type { Filter } from "@cnx/state";
import { removeFilter, setFilter, setHidden, toggleHidden } from "@cnx/state";
import { loadGroup, loadNumeric } from "../projection/data";
import type { LinkedSession } from "./session";

/** Starts a filter on a column that keeps everything. */
export async function addFilter(me: LinkedSession, column: string): Promise<void> {
  const info = me.filterable.find((c) => c.name === column);
  if (info === undefined || me.state.value.filters.some((f) => f.column === column)) return;
  const filter: Filter = info.kind === "categorical" ? { kind: "categorical", column, levels: info.levels.map((_, i) => i) } : { kind: "numeric", column, min: null, max: null };
  await keep(me, filter);
}

/** Replaces the filter on a column that has one. */
export async function changeFilter(me: LinkedSession, filter: Filter): Promise<void> {
  if (me.state.value.filters.some((f) => f.column === filter.column)) await keep(me, filter);
}

export function dropFilter(me: LinkedSession, column: string): void {
  me.state.value = removeFilter(me.state.value, column);
  me.push();
}

/** Reads the column a filter is on, and then puts the filter in force, so that it is never in force before its values are here. */
export async function keep(me: LinkedSession, filter: Filter): Promise<void> {
  const column = filter.column;
  if (filter.kind === "categorical" && !me.groupData.has(column)) {
    const loaded = await loadGroup(me.dataset, me.manifest, column, me.state.value.palette[column]);
    if (me.disposed || me.dataset.closed) return;
    me.groupData.set(column, loaded);
  } else if (filter.kind === "numeric" && !me.numbers.has(column)) {
    const loaded = await loadNumeric(me.dataset, me.manifest, column);
    if (me.disposed || me.dataset.closed) return;
    me.numbers.set(column, loaded);
  }
  me.state.value = setFilter(me.state.value, filter);
  me.push();
}

/** Hides a level of the category the panels are coloured by, or brings it back (CT-12). */
export function toggleLevel(me: LinkedSession, index: number): void {
  const column = me.categoryColumn();
  if (column === null) return;
  me.state.value = toggleHidden(me.state.value, column, index);
  me.push();
}

/** Shows only one level of the category the panels are coloured by; again, all of them. */
export function isolateLevel(me: LinkedSession, index: number): void {
  const column = me.categoryColumn();
  const g = column === null ? undefined : me.groupData.get(column);
  if (column === null || g === undefined) return;
  const others = g.levels.map((_, i) => i).filter((i) => i !== index);
  const hidden = me.state.value.hidden[column] ?? [];
  const alone = others.every((i) => hidden.includes(i)) && !hidden.includes(index);
  me.state.value = setHidden(me.state.value, column, alone ? [] : others);
  me.push();
}

/** The columns the masks are made of: the numbers a filter reads and the categories read so far. */
export function columnsMap(me: LinkedSession): Columns {
  const all = new Map<string, Column>(me.numbers);
  for (const [k, g] of me.groupData) all.set(k, g.column);
  return all;
}
