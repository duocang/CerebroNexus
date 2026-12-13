// The card of a cell on the canvas, and the dialog with the whole record (PRJ-111 to PRJ-113, CP-12 to CP-14).
import type { VNode } from "preact";
import { useEffect } from "preact/hooks";
import { Icon } from "@cnx/ui";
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
  const detail = v.stage === "detail" && v.sections !== null;
  // Escape closes the record, and nothing else
  useEffect(() => {
    if (!detail) return undefined;
    const key = (e: KeyboardEvent): void => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      session.card.closeDetails();
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [detail]);
  if (v.stage === "none") return null;
  if (v.stage === "detail" && v.sections !== null) {
    return (
      <div class="cnx-details-dialog" role="dialog" aria-label="Cell details">
        <header>
          <div>
            <h3>{v.heading}</h3>
            <code class="cnx-details-barcode">{v.title}</code>
          </div>
          <button type="button" class="cnx-details-close" aria-label="Close" onClick={() => session.card.closeDetails()}>
            <Icon name="xmark" />
          </button>
        </header>
        <div class="cnx-details-body">
          {v.sections.map((s) => (
            <section key={s.title}>
              <h4>{s.title}</h4>
              <dl class="cnx-details">
                {s.rows.map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </div>
    );
  }
  const width = frame?.clientWidth ?? 0;
  const height = frame?.clientHeight ?? 0;
  const left = width > 0 ? Math.max(EDGE, Math.min(v.x + OFFSET, width - CARD_WIDTH - EDGE)) : v.x + OFFSET;
  const top = height > 0 ? Math.max(EDGE, Math.min(v.y + OFFSET, height - CARD_HEIGHT - EDGE)) : v.y + OFFSET;
  const pinned = v.stage !== "hover";
  return (
    <div class={pinned ? "cnx-cellcard cnx-pinned" : "cnx-cellcard"} style={{ left: `${left}px`, top: `${top}px` }} role={pinned ? "dialog" : "status"} aria-label="Cell">
      <strong class="cnx-cellcard-title">
        {v.lead}
        {v.title ?? "…"}
      </strong>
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
  );
}
