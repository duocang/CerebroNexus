// "Table of selected cells" (CP-01 to CP-05, CP-11): the old Viewer's box with
// its two switches, the Column visibility and Download menus, and the table with
// sortable headings, a filter row, striped rows, a page length and page buttons.
// Only the rows of the page in view become cells on the page.
import type { VNode } from "preact";
import { useEffect, useMemo, useRef } from "preact/hooks";
import type { Bridge } from "@cnx/bridge";
import { Box, PopMenu, Switch } from "@cnx/ui";
import type { ReadonlySignal } from "@preact/signals";
import type { Selection } from "@cnx/state";
import type { SelectionTable } from "./table";

export interface TableSession {
  readonly table: Pick<SelectionTable, "busy" | "choices" | "choose" | "columns" | "dataColumns" | "download" | "error" | "hide" | "load" | "look" | "open" | "rows" | "show" | "version">;
  readonly effective: ReadonlySignal<Selection | null>;
}
import { cellText, filterLabel, levelStyle, listRows, numberStyle, numericProfile, PAGE_SIZES, pageButtons } from "./tablemodel";
import type { DataColumn, NumberProfile, RowFilter } from "./tablemodel";

const FILTER_DELAY = 250;

export const TABLE_TITLE = "Table of selected cells";
export const TABLE_INFO_TITLE = "Details of selected cells";

/** The text of the info button of the box (the old Viewer's). */
export function TableInfo(): VNode {
  return (
    <>
      <p>
        Table containing meta data (some columns may be hidden, check the 'Column visibility' button) for cells selected in the plot using the box or lasso selection tool. If you want the table to contain all cells in the data set, you must select all cells in the plot. The table can be saved to disk in
        CSV or Excel format for further analysis.
      </p>
      <h4>Options</h4>
      <p>
        <b>Automatically format numbers</b>
        <br />
        When active, columns in the table that contain different types of numeric values will be formatted based on what they <u>seem</u> to be. The algorithm will look for integers (no decimal values), percentages, p-values, log-fold changes and apply different formatting schemes to each of them.
        Importantly, this process does that always work perfectly. If it fails and hinders working with the table, automatic formatting can be deactivated.
        <br />
        <em>This feature does not work on columns that contain 'NA' values.</em>
        <br />
        <b>Highlight values with colours</b>
        <br />
        Similar to the automatic formatting option, when active, CerebroNexus will look for known columns in the table (those that contain grouping variables), try to interpret column content, and use colours and other stylistic elements to facilitate quick interpretation of the values. If you prefer the
        table without colours and/or the identification does not work properly, you can simply deactivate this feature.
        <br />
        <em>This feature does not work on columns that contain 'NA' values.</em>
        <br />
        <br />
        <em>Columns can be re-ordered by dragging their respective header.</em>
      </p>
    </>
  );
}

type View = SelectionTable["look"];

function FilterBox({ column, filter, profile, set }: { column: DataColumn; filter: RowFilter | undefined; profile: NumberProfile | null; set: (f: RowFilter | null) => void }): VNode {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const label = `Filter ${column.name}`;
  if (column.kind === "text") {
    return (
      <input
        type="search"
        class="cnx-seltable-filter"
        placeholder="All"
        aria-label={label}
        defaultValue={filterLabel(column, filter)}
        onInput={(e) => {
          const text = (e.currentTarget as HTMLInputElement).value.toLowerCase();
          if (timer.current !== null) clearTimeout(timer.current);
          timer.current = setTimeout(() => set(text === "" ? null : { kind: "text", text }), FILTER_DELAY);
        }}
      />
    );
  }
  return (
    <PopMenu
      class="cnx-seltable-popfilter"
      menuClass="cnx-seltable-filtermenu"
      trigger={(t) => (
        <input type="search" class="cnx-seltable-filter" readOnly placeholder="All" aria-label={label} aria-haspopup="true" aria-expanded={t.open} aria-controls={t.menu} value={filterLabel(column, filter)} onClick={t.toggle} onKeyDown={(e) => (e.key === "Enter" || e.key === "ArrowDown") && (e.preventDefault(), t.toggle())} />
      )}
    >
      {column.kind === "categorical" ? (
        <div class="cnx-seltable-levels">
          {(column.levels ?? []).map((level, l) => (
            <label key={l} class="cnx-check">
              <input
                type="checkbox"
                checked={filter?.kind === "levels" && filter.levels.has(l)}
                onChange={(e) => {
                  const levels = new Set(filter?.kind === "levels" ? filter.levels : []);
                  if ((e.currentTarget as HTMLInputElement).checked) levels.add(l);
                  else levels.delete(l);
                  set(levels.size === 0 ? null : { kind: "levels", levels });
                }}
              />{" "}
              {level}
            </label>
          ))}
        </div>
      ) : (
        <div class="cnx-seltable-range">
          {(["min", "max"] as const).map((bound, k) => (
            <>
              {k === 1 && <span aria-hidden="true">...</span>}
              <input
                key={bound}
                type="number"
                step="any"
                aria-label={`${column.name}, ${bound}`}
                placeholder={profile !== null && Number.isFinite(profile[bound]) ? String(profile[bound]) : bound}
                value={filter?.kind === "range" ? (filter[bound] ?? "") : ""}
                onChange={(e) => {
                  const text = (e.currentTarget as HTMLInputElement).value;
                  const now = filter?.kind === "range" ? filter : { kind: "range" as const, min: null, max: null };
                  const next = { ...now, [bound]: text === "" ? null : Number(text) };
                  set(next.min === null && next.max === null ? null : next);
                }}
              />
            </>
          ))}
        </div>
      )}
    </PopMenu>
  );
}

function Pages({ page, pages, go }: { page: number; pages: number; go: (p: number) => void }): VNode {
  return (
    <ul class="cnx-seltable-pages">
      <li>
        <button type="button" disabled={page === 0} onClick={() => go(page - 1)}>
          Previous
        </button>
      </li>
      {pageButtons(page, pages).map((p, k) => (
        <li key={`${p}:${k}`}>
          {p < 0 ? (
            <span aria-hidden="true">…</span>
          ) : (
            <button type="button" aria-current={p === page ? "page" : undefined} onClick={() => go(p)}>
              {p + 1}
            </button>
          )}
        </li>
      ))}
      <li>
        <button type="button" disabled={page >= pages - 1} onClick={() => go(page + 1)}>
          Next
        </button>
      </li>
    </ul>
  );
}

function Grid({ session, bridge }: { session: Pick<TableSession, "table">; bridge: Bridge | null }): VNode {
  const t = session.table;
  const look: View = t.look;
  const columns = t.dataColumns();
  const n = t.rows().length;
  const key = columns.map((c) => c.key).join("\u0001");
  const format = look.format.value;
  const highlight = look.highlight.value;
  const filters = look.filters.value;
  const sort = look.sort.value;
  const order = useMemo(() => listRows(columns, n, filters, sort), [t.version.value, key, n, t.rows(), filters, sort]);
  const profiles = useMemo(() => columns.map((c) => (c.kind === "numeric" ? numericProfile(c, n) : null)), [t.version.value, key, n, t.rows()]);
  const size = look.size.value;
  const pages = Math.max(1, Math.ceil(order.length / size));
  const page = Math.min(look.page.value, pages - 1);
  const from = page * size;
  const to = Math.min(order.length, from + size);
  const busy = t.busy.value;
  const setFilter = (column: DataColumn, f: RowFilter | null): void => {
    const next = new Map(filters);
    if (f === null) next.delete(column.key);
    else next.set(column.key, f);
    look.filters.value = next;
    look.page.value = 0;
  };
  const choices = t.choices();
  const sortBy = (column: DataColumn): void => {
    look.sort.value = { key: column.key, descending: sort?.key === column.key && !sort.descending };
    look.page.value = 0;
  };
  return (
    <>
      <div class="cnx-seltable-buttons dt-buttons">
        <PopMenu trigger={(m) => (
          <button type="button" class="dt-button" aria-haspopup="true" aria-expanded={m.open} aria-controls={m.menu} onClick={m.toggle}>
            Column visibility
          </button>
        )}>
          <div class="cnx-seltable-colvis">
            {choices.map((c) => {
              const on = t.columns.value.includes(c.value);
              return (
                <button
                  key={c.value}
                  type="button"
                  class={on ? "dt-button active" : "dt-button"}
                  aria-pressed={on}
                  onClick={() => void t.choose(choices.map((x) => x.value).filter((v) => (v === c.value ? !on : t.columns.value.includes(v))))}
                >
                  {c.label}
                </button>
              );
            })}
          </div>
        </PopMenu>
        <PopMenu trigger={(m) => (
          <button type="button" class="dt-button" aria-haspopup="true" aria-expanded={m.open} aria-controls={m.menu} disabled={n === 0 || busy !== null} onClick={m.toggle}>
            {busy === null ? "Download" : `Preparing ${busy === "csv" ? "CSV" : "Excel"}…`}
          </button>
        )}>
          {(close) => (
            <div class="cnx-seltable-colvis">
              <button type="button" class="dt-button" onClick={() => (close(), void t.download("csv", bridge))}>
                CSV
              </button>
              <button type="button" class="dt-button" onClick={() => (close(), void t.download("xlsx", bridge))}>
                Excel
              </button>
            </div>
          )}
        </PopMenu>
        <button type="button" class="dt-button cnx-seltable-hide" onClick={() => t.hide()}>
          Hide table
        </button>
      </div>
      {t.error.value !== null && (
        <p class="cnx-error" role="alert">
          {t.error.value}
        </p>
      )}
      <div class="cnx-seltable-scroll">
        <table class="cnx-seltable-grid" aria-label="Selected cells">
          <thead>
            <tr>
              {columns.map((c) => (
                <th
                  key={c.key}
                  class={sort?.key === c.key ? (sort.descending ? "sorting_desc" : "sorting_asc") : "sorting"}
                  tabIndex={0}
                  aria-sort={sort?.key === c.key ? (sort.descending ? "descending" : "ascending") : "none"}
                  onClick={() => sortBy(c)}
                  onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), sortBy(c))}
                >
                  {c.name}
                </th>
              ))}
            </tr>
            <tr class="cnx-seltable-filters">
              {columns.map((c, k) => (
                <td key={c.key}>
                  <FilterBox column={c} filter={filters.get(c.key)} profile={profiles[k] ?? null} set={(f) => setFilter(c, f)} />
                </td>
              ))}
            </tr>
          </thead>
          <tbody>
            {to <= from ? (
              <tr>
                <td colSpan={Math.max(1, columns.length)} class="cnx-seltable-empty">
                  No matching records found
                </td>
              </tr>
            ) : (
              Array.from({ length: to - from }, (_, r) => {
                const i = order[from + r] as number;
                return (
                  <tr key={from + r} class={r % 2 === 0 ? "odd" : "even"}>
                    {columns.map((c, k) => {
                      const v = c.value(i);
                      const style = !highlight ? undefined : c.kind === "numeric" ? (profiles[k] === null || typeof v !== "number" ? undefined : numberStyle(v, profiles[k] as NumberProfile)) : c.kind === "categorical" && typeof v === "number" && v >= 0 && c.colors?.[v] !== undefined ? levelStyle(c.colors[v] as string) : undefined;
                      return (
                        <td key={c.key} class={`cnx-seltable-${c.kind}`} style={style}>
                          {cellText(c, i, profiles[k] ?? null, format)}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <label class="cnx-seltable-length">
        Show{" "}
        <select
          value={String(size)}
          onChange={(e) => {
            look.size.value = Number((e.currentTarget as HTMLSelectElement).value) || PAGE_SIZES[0] || 15;
            look.page.value = 0;
          }}
        >
          {PAGE_SIZES.map((s) => (
            <option key={s} value={String(s)}>
              {s}
            </option>
          ))}
        </select>{" "}
        entries
      </label>
      <div class="cnx-seltable-footer">
        <div class="cnx-seltable-info" role="status" aria-live="polite">
          {order.length === 0 ? "Showing 0 to 0 of 0 entries" : `Showing ${(from + 1).toLocaleString("en-US")} to ${to.toLocaleString("en-US")} of ${order.length.toLocaleString("en-US")} entries`}
          {order.length !== n && ` (filtered from ${n.toLocaleString("en-US")} total entries)`}
        </div>
        <Pages page={page} pages={pages} go={(p) => (look.page.value = Math.max(0, Math.min(pages - 1, p)))} />
      </div>
    </>
  );
}

/**
 * The box under the picture. With `always` it is there whenever cells are selected, closed to a line and a "Show table"
 * button until it is opened (the old Viewer builds the table when it is opened, not at every selection); without it
 * the box is there only while the table is open.
 */
export function SelectedCellsTable({ session, bridge, always = true, title = TABLE_TITLE }: { session: TableSession; bridge: Bridge | null; always?: boolean; title?: string }): VNode | null {
  const t = session.table;
  const open = t.open.value;
  // a table that is open and a selection that changes: nothing to read again, the rows come from the selection
  useEffect(() => {
    if (open) void t.load();
  }, [open]);
  void t.version.value;
  const sel = session.effective.value;
  // no selection, no table (PRJ-007)
  if (sel === null || (!open && !always)) return null;
  const n = t.rows().length;
  return (
    <Box title={title} infoTitle={TABLE_INFO_TITLE} info={<TableInfo />}>
      <div class="cnx-seltable" aria-label="Selected cells">
        <div class="cnx-seltable-switches">
          <Switch label="Automatically format numbers:" checked={t.look.format.value} onChange={(v) => (t.look.format.value = v)} />
          <Switch label="Highlight values with colours:" checked={t.look.highlight.value} onChange={(v) => (t.look.highlight.value = v)} />
        </div>
        {open ? (
          <>
            {n === 0 ? (
              <>
                <div class="cnx-seltable-buttons dt-buttons">
                  <button type="button" class="dt-button cnx-seltable-hide" onClick={() => t.hide()}>
                    Hide table
                  </button>
                </div>
                <p class="cnx-muted">No selected cell is drawn.</p>
              </>
            ) : (
              <Grid session={session} bridge={bridge} />
            )}
          </>
        ) : (
          <div class="cnx-seltable-collapsed">
            <span>{n.toLocaleString("en-US")} selected cells</span>
            <button type="button" class="dt-button" onClick={() => void t.show()}>
              Show table
            </button>
          </div>
        )}
      </div>
    </Box>
  );
}
