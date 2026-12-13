// The card of a cell on the canvas, and the drawer with the whole record (PRJ-111 to PRJ-113).
import type { VNode } from "preact";
import { Drawer } from "@cnx/ui";
import type { ProjectionSession } from "./session";

/** Room kept between the card and the edge of the panel, in pixels. */
const EDGE = 8;
/** The card sits this far from the pointer. */
const OFFSET = 14;
/** The width and the least height of the card, as `--cnx-cellcard-width` and its content make them. */
const CARD_WIDTH = 240;
const CARD_HEIGHT = 120;

export function CellCardView({ session, frame }: { session: Pick<ProjectionSession, "card">; frame: HTMLElement | null }): VNode | null {
  const v = session.card.view.value;
  if (v.stage === "none") return null;
  const width = frame?.clientWidth ?? 0;
  const height = frame?.clientHeight ?? 0;
  const left = width > 0 ? Math.max(EDGE, Math.min(v.x + OFFSET, width - CARD_WIDTH - EDGE)) : v.x + OFFSET;
  const top = height > 0 ? Math.max(EDGE, Math.min(v.y + OFFSET, height - CARD_HEIGHT - EDGE)) : v.y + OFFSET;
  const pinned = v.stage !== "hover";
  return (
    <>
      <div class={pinned ? "cnx-cellcard cnx-pinned" : "cnx-cellcard"} style={{ left: `${left}px`, top: `${top}px` }} role={pinned ? "dialog" : "status"} aria-label="Cell">
        <strong class="cnx-cellcard-title">{v.title ?? "…"}</strong>
        {v.summary.map(([name, value]) => (
          <div key={name} class="cnx-cellcard-row">
            <span class="cnx-label">{name}</span> {value}
          </div>
        ))}
        {pinned && (
          <div class="cnx-cellcard-actions">
            {session.card.hasRecord && (
              <button type="button" onClick={() => void session.card.openDetails()}>
                Details
              </button>
            )}
            <button type="button" onClick={() => session.card.close()}>
              Close
            </button>
          </div>
        )}
      </div>
      {v.stage === "detail" && v.details !== null && (
        <Drawer open title={v.title ?? "Cell"} onClose={() => session.card.closeDetails()}>
          <dl class="cnx-details">
            {v.details.map(([name, value]) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </Drawer>
      )}
    </>
  );
}
