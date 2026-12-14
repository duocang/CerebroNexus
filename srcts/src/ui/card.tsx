import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";
import { InfoButton } from "./dialog";
import { Icon } from "./icon";

export interface CardProps {
  title: string;
  children?: ComponentChildren;
  /** Whether the body can be folded away, and starts folded. */
  collapsible?: boolean;
  collapsed?: boolean;
}

export function Card({ title, children, collapsible = false, collapsed = false }: CardProps) {
  const uid = useId();
  const [folded, setFolded] = useState(collapsible && collapsed);
  return (
    <section class="cnx-card" aria-labelledby={`${uid}-title`}>
      <header>
        <h3 id={`${uid}-title`}>{title}</h3>
        {collapsible && (
          <button type="button" aria-expanded={!folded} aria-controls={`${uid}-body`} onClick={() => setFolded(!folded)}>
            {folded ? "Show" : "Hide"}
          </button>
        )}
      </header>
      <div id={`${uid}-body`} hidden={folded}>
        {children}
      </div>
    </section>
  );
}

export interface BoxProps {
  bar?: ComponentChildren;
  class?: string;
  title: string;
  children?: ComponentChildren;
  /** The text of the "info" button after the title (paragraphs by blank lines); none, no button. */
  info?: ComponentChildren;
  /** The title of the info dialog; default the title of the box. */
  infoTitle?: string;
  /** Starts folded; the button at the right of the title folds and unfolds it. */
  collapsed?: boolean;
  /** Without a fold button (a box that stays open). */
  fixed?: boolean;
}

/** The old Viewer's box: a white card with a title, an "info" button, a fold button and the body. */
export function Box({ title, bar, class: extra, children, info, infoTitle, collapsed = false, fixed = false }: BoxProps) {
  const uid = useId();
  const [folded, setFolded] = useState(collapsed);
  return (
    <section class={`cnx-card cnx-box ${extra ?? ""}`.trim()} aria-labelledby={`${uid}-title`} data-folded={folded ? "true" : undefined}>
      <header>
        <div class="cnx-card-title">
          <h3 id={`${uid}-title`}>{title}</h3>
          {info !== undefined && <InfoButton title={infoTitle ?? title}>{info}</InfoButton>}
          {bar}
        </div>
        {!fixed && (
          <button
            type="button"
            class="cnx-box-tool"
            aria-expanded={!folded}
            aria-controls={`${uid}-body`}
            aria-label={folded ? `Expand ${title}` : `Collapse ${title}`}
            onClick={() => setFolded(!folded)}
          >
            <Icon name={folded ? "plus" : "minus"} />
          </button>
        )}
      </header>
      <div id={`${uid}-body`} hidden={folded}>
        {children}
      </div>
    </section>
  );
}
