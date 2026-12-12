import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";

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
