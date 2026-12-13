// The filters of the Projection page (PRJ-126, PRJ-127): a list of the columns
// the cells are filtered by, each with what it keeps, and the menu that adds one.
import type { VNode } from "preact";
import { MultiSelect, NumberRange, Section, Select } from "@cnx/ui";
import type { Filter } from "@cnx/state";
import type { ProjectionSession } from "./session";

/** What the filter rows use of a page's session; the Spatial page has the same. */
export type FilterSession = Pick<ProjectionSession, "filterable" | "levelsOf" | "changeFilter" | "removeFilterOn" | "addFilter" | "state">;

function Row({ session, filter }: { session: FilterSession; filter: Filter }): VNode {
  const info = session.filterable.find((c) => c.name === filter.column);
  return (
    <div class="cnx-filter" data-column={filter.column}>
      {filter.kind === "categorical" && (
        <MultiSelect
          label={`${filter.column} (${filter.levels.length} of ${session.levelsOf(filter.column).length})`}
          options={session.levelsOf(filter.column).map((l) => ({ value: l, label: l }))}
          values={filter.levels.map((i) => session.levelsOf(filter.column)[i] as string)}
          onChange={(names) => {
            const all = session.levelsOf(filter.column);
            void session.changeFilter({ kind: "categorical", column: filter.column, levels: names.map((n) => all.indexOf(n)).filter((i) => i >= 0).sort((a, b) => a - b) });
          }}
        />
      )}
      {filter.kind === "numeric" && (
        <NumberRange
          label={filter.column}
          low={info?.kind === "numeric" ? info.min : null}
          high={info?.kind === "numeric" ? info.max : null}
          min={filter.min}
          max={filter.max}
          onChange={(r) => void session.changeFilter({ kind: "numeric", column: filter.column, ...r })}
        />
      )}
      <button type="button" aria-label={`Remove the filter on ${filter.column}`} onClick={() => session.removeFilterOn(filter.column)}>
        Remove
      </button>
    </div>
  );
}

/** The words of the section can be the page's own (Gene expression has its own title and Info text). */
export interface FiltersProps {
  session: FilterSession;
  title?: string;
  info?: string;
  infoTitle?: string;
}

export function Filters({ session, title = "Filters", info, infoTitle }: FiltersProps): VNode | null {
  if (session.filterable.length === 0) return null;
  const active = session.state.value.filters;
  const free = session.filterable.filter((c) => !active.some((f) => f.column === c.name));
  return (
    <Section
      title={title}
      {...(infoTitle === undefined ? {} : { infoTitle })}
      info={info ?? "Keep only the cells that pass every filter. A filter on a category keeps the levels you tick; a filter on a number keeps the cells between the two bounds. The picture, the legend counts and the selection follow."}
    >
      <div class="cnx-filters">
        {active.length === 0 && <p class="cnx-hint">Every cell is shown. Add a filter to keep some of them.</p>}
        {active.map((f) => (
          <Row key={f.column} session={session} filter={f} />
        ))}
        {free.length > 0 && <Select label="Add a filter" value={null} placeholder="Choose a column…" options={free.map((c) => ({ value: c.name, label: c.name, hint: c.kind === "numeric" ? "number" : `${c.levels.length} levels` }))} onChange={(c) => void session.addFilter(c)} />}
      </div>
    </Section>
  );
}
