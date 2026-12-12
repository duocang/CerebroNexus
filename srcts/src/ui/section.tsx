// A titled part of a panel with a button that tells what it is for.
import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";

export interface SectionProps {
  title: string;
  /** What the section is for; shown when the info button is pressed. */
  info: string;
  children?: ComponentChildren;
}

export function Section({ title, info, children }: SectionProps) {
  const uid = useId();
  const [shown, setShown] = useState(false);
  return (
    <section class="cnx-section" aria-labelledby={`${uid}-title`}>
      <header>
        <h4 id={`${uid}-title`}>{title}</h4>
        <button type="button" class="cnx-info-button" aria-label={`About ${title}`} aria-expanded={shown} aria-controls={`${uid}-info`} onClick={() => setShown(!shown)}>
          i
        </button>
      </header>
      <p id={`${uid}-info`} class="cnx-info" hidden={!shown}>
        {info}
      </p>
      {children}
    </section>
  );
}
