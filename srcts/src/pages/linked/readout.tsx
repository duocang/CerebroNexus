// What the page says of the selection (LV-15, LV-17, C-17): the line that tells how to make one, the active cohort, the
// clonotypes it holds most of, and the neighbourhood of a Trekker nucleus.
import type { VNode } from "preact";
import { Icon } from "@cnx/ui";
import type { LinkedSession } from "./session";

const thousands = (n: number): string => n.toLocaleString("en-US");

/** "Linked workspace" before a selection is made, "Active cohort" after (LV-15). */
export function CohortStrip({ session }: { session: LinkedSession }): VNode {
  const selection = session.state.value.selection;
  if (selection === null) {
    return (
      <div class="cnx-lk-strip" data-strip="guide">
        <Icon name="arrow-pointer" />
        <b>Linked workspace</b>
        <span>Drag in any view to create an active cohort. Use Enlarge to make one view bigger while the others stay linked.</span>
        {session.enlarged.value !== null && (
          <button type="button" onClick={() => session.enlarge(null)}>
            Back to overview
          </button>
        )}
      </div>
    );
  }
  const top = session.composition.value[0];
  return (
    <div class="cnx-lk-strip cnx-selection-bar" data-strip="cohort">
      <b>Active cohort</b>
      <span>
        Selected <b>{thousands(session.selected.value)}</b> / {thousands(session.shown.value)} cells
      </span>
      {top !== undefined && (
        <span>
          {top.label} · {Math.round(top.percent)}%
        </span>
      )}
      {session.source.value !== null && <span>From {session.source.value}</span>}
      <button type="button" aria-pressed={session.focused.value} onClick={() => session.focusSelection()}>
        <Icon name="crop-simple" />
        Focus
      </button>
      <button type="button" aria-pressed={session.table.open.value} onClick={() => (session.table.open.value ? session.table.hide() : void session.table.show())}>
        Table
      </button>
      <button type="button" onClick={() => session.clearSelection()}>
        <Icon name="eraser" />
        Clear
      </button>
    </div>
  );
}

/** The top clonotypes of the selection, and the neighbourhood of the nucleus that was clicked. */
export function Readout({ session }: { session: LinkedSession }): VNode | null {
  const clones = session.readout.value;
  const niche = session.trekker.niche.value;
  if (clones === null && niche === null) return null;
  return (
    <section class="cnx-lk-readout" aria-label="Readout">
      {clones !== null && (
        <div data-readout="clonotypes">
          <h3>Top clonotypes in selection</h3>
          <p class="cnx-hint">
            {thousands(clones.withClone)} of {thousands(session.selected.value)} carry a receptor
          </p>
          {clones.rows.length > 0 && (
            <>
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Clonotype</th>
                    <th>in sel.</th>
                    <th>clone size</th>
                    <th>% of sel.</th>
                  </tr>
                </thead>
                <tbody>
                  {clones.rows.map((r) => (
                    <tr key={r.clone} tabIndex={0} onClick={() => session.selectClone(r.clone)} onKeyDown={(e) => e.key === "Enter" && session.selectClone(r.clone)}>
                      <td>{r.rank}</td>
                      <td>{r.label}</td>
                      <td>{thousands(r.selected)}</td>
                      <td>{thousands(r.size)}</td>
                      <td>{r.percent.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p class="cnx-hint">Click a clonotype row to select all its cells across every panel.</p>
            </>
          )}
        </div>
      )}
      {niche !== null && (
        <div data-readout="niche">
          <h3>Neighbourhood</h3>
          <p class="cnx-hint">
            {thousands(niche.neighbours)} {niche.neighbours === 1 ? "nucleus" : "nuclei"} within {niche.radius} µm{niche.column === null ? "" : `, by ${niche.column}`}
          </p>
          <ul>
            {niche.levels.map((l) => (
              <li key={l.label}>
                <span class="cnx-dot" style={{ background: l.color }} aria-hidden="true" />
                <span class="cnx-legend-label">{l.label}</span>
                <span>{thousands(l.count)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
