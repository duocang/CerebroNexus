// What the page says of the selection (LV-15, LV-17, C-17): the line that tells how to make one, the active cohort, the
// clonotypes it holds most of, and the neighbourhood of a Trekker nucleus.
import type { VNode } from "preact";
import { Icon, SelectionStatus } from "@cnx/ui";
import type { LinkedSession } from "./session";

const thousands = (n: number): string => n.toLocaleString("en-US");

/** A picked Trekker nucleus is the single-cell counterpart of an active cohort: who it is, and how many nuclei lie around it (the old page's status). */
function PickStatus({ session }: { session: LinkedSession }): VNode | null {
  const t = session.trekker;
  const pick = t.pick.value;
  const niche = t.niche.value;
  if (pick === null || niche === null) return null;
  const name = session.compositionColumn ?? session.categoryColumn();
  const g = name === null ? undefined : session.groupData.get(name);
  const level =
    g === undefined ? undefined : g.levels[g.column.codes[pick] as number];
  const record = session.insights.inspector.record.value;
  const label =
    record !== null && record.row === pick
      ? record.barcode
      : `Cell #${thousands(pick + 1)}`;
  return (
    <div
      class="cnx-selection-status cnx-selection-bar"
      data-state="active"
      data-pick="true"
      role="status"
    >
      <Icon name="crop-simple" class="cnx-selection-icon" />
      <span class="cnx-selection-text">
        <span class="cnx-kicker">Active cell</span>
        <span class="cnx-selection-count">
          Picked nucleus <b>{label}</b>
        </span>
      </span>
      <span class="cnx-lk-top">{level ?? "Single nucleus"}</span>
      <span class="cnx-hint">Single-cell neighbourhood</span>
      <span class="cnx-hint">
        {thousands(niche.neighbours)} neighbours within {niche.radius} µm
      </span>
      <button
        type="button"
        class="cnx-selection-focus"
        title="Zoom the panels to the picked nucleus"
        onClick={() => session.focusSelection()}
      >
        <Icon name="crop-simple" />
        Focus
      </button>
      <button
        type="button"
        class="cnx-selection-clear"
        title="Clear the picked nucleus"
        onClick={() => {
          t.pick.value = null;
          session.push();
          void session.insights.show(null);
          session.card.close();
        }}
      >
        <Icon name="eraser" />
        Clear
      </button>
    </div>
  );
}

/** The guide of the workspace, and the line of the active cohort (LV-15, C-17). */
export function CohortStrip({ session }: { session: LinkedSession }): VNode {
  const selection = session.state.value.selection;
  const top = session.composition.value[0];
  return (
    <>
      <div class="cnx-lk-strip" data-strip="guide">
        <Icon name="share-alt" />
        <b>Linked workspace</b>
        <span>
          Drag in any view to create an active cohort. Use Enlarge to make one
          view bigger while the others stay linked.
        </span>
        {session.enlarged.value !== null && (
          <button
            type="button"
            data-action="overview"
            onClick={() => session.enlarge(null)}
          >
            Back to overview
          </button>
        )}
      </div>
      {selection === null && <PickStatus session={session} />}
      {!(
        selection === null &&
        session.trekker.pick.value !== null &&
        session.trekker.niche.value !== null
      ) && (
        <SelectionStatus
          count={selection === null ? 0 : session.selected.value}
          total={session.shown.value}
          {...(session.source.value === null
            ? {}
            : { where: session.source.value })}
          onFocus={() => session.focusSelection()}
          onClear={() => session.clearSelection()}
        >
          {top !== undefined && (
            <span class="cnx-lk-top">
              {top.label} · {Math.round(top.percent)}%
            </span>
          )}
          <button
            type="button"
            aria-pressed={session.table.open.value}
            onClick={() =>
              session.table.open.value
                ? session.table.hide()
                : void session.table.show()
            }
          >
            Table
          </button>
        </SelectionStatus>
      )}
    </>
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
            {thousands(clones.withClone)} of {thousands(session.selected.value)}{" "}
            carry a receptor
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
                    <tr
                      key={r.clone}
                      tabIndex={0}
                      onClick={() => session.selectClone(r.clone)}
                      onKeyDown={(e) =>
                        e.key === "Enter" && session.selectClone(r.clone)
                      }
                    >
                      <td>{r.rank}</td>
                      <td>{r.label}</td>
                      <td>{thousands(r.selected)}</td>
                      <td>{thousands(r.size)}</td>
                      <td>{r.percent.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p class="cnx-hint">
                Click a clonotype row to select all its cells across every
                panel.
              </p>
            </>
          )}
        </div>
      )}
      {niche !== null && (
        <div data-readout="niche">
          <h3>
            Niche of picked nucleus{" "}
            <span class="cnx-lk-sub">
              {thousands(niche.neighbours)} neighbours within {niche.radius} µm
              {niche.column === null ? "" : ` · by ${niche.column}`}
            </span>
          </h3>
          {niche.neighbours === 0 ? (
            <p class="cnx-hint">
              No other nuclei within this radius — increase the niche radius.
            </p>
          ) : (
            <ul>
              {niche.levels.map((l) => (
                <li key={l.label}>
                  <span
                    class="cnx-dot"
                    style={{ background: l.color }}
                    aria-hidden="true"
                  />
                  <span class="cnx-legend-label">{l.label}</span>
                  <span>{thousands(l.count)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
