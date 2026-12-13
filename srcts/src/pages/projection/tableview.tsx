// The table of the selected cells under the picture (PRJ-006, PRJ-007): a
// choice of columns, the two download buttons, and the rows in view.
import type { VNode } from "preact";
import { useEffect } from "preact/hooks";
import type { Bridge } from "@cnx/bridge";
import { MultiSelect, VirtualTable } from "@cnx/ui";
import type { Column } from "@cnx/ui";
import { CELL_COLUMN } from "./table";
import type { ProjectionSession } from "./session";

/** The height of the rows in view, in pixels. */
const BODY_HEIGHT = 240;
const COLUMN_WIDTH = 140;
const CELL_WIDTH = 220;

export function TableView({ session, bridge }: { session: Pick<ProjectionSession, "table" | "effective">; bridge: Bridge | null }): VNode | null {
  const t = session.table;
  // a table that is open and a selection that changes: nothing to read again, the rows come from the selection
  useEffect(() => {
    if (t.open.value) void t.load();
  }, [t.open.value]);
  if (!t.open.value) return null;
  void t.version.value;
  // no selection, no table (PRJ-007)
  const sel = session.effective.value;
  if (sel === null) return null;
  const rows = t.rows().length;
  const names = t.columns.value;
  const columns: Column[] = names.map((n) => ({ key: n, title: n === CELL_COLUMN ? "Barcode" : n, width: n === CELL_COLUMN ? CELL_WIDTH : COLUMN_WIDTH }));
  const busy = t.busy.value;
  return (
    <section class="cnx-table-panel" aria-label="Selected cells">
      <header class="cnx-table-head">
        <strong>{rows.toLocaleString("en-US")} selected cells</strong>
        <button type="button" disabled={rows === 0 || busy !== null} onClick={() => void t.download("csv", bridge)}>
          {busy === "csv" ? "Preparing CSV…" : "Download CSV"}
        </button>
        <button type="button" disabled={rows === 0 || busy !== null} onClick={() => void t.download("xlsx", bridge)}>
          {busy === "xlsx" ? "Preparing Excel…" : "Download Excel"}
        </button>
        <button type="button" onClick={() => t.hide()}>
          Close table
        </button>
      </header>
      <details class="cnx-table-columns">
        <summary>Columns ({names.length})</summary>
        <MultiSelect label="Columns" options={t.choices()} values={names} onChange={(v) => void t.choose(v)} />
      </details>
      {t.error.value !== null && (
        <p class="cnx-error" role="alert">
          {t.error.value}
        </p>
      )}
      {rows === 0 ? <p class="cnx-muted">No selected cell is drawn.</p> : <VirtualTable key={names.join("\u0001")} label="Selected cells" columns={columns} rowCount={rows} height={BODY_HEIGHT} cell={(r, c) => t.cell(r, c)} />}
    </section>
  );
}
