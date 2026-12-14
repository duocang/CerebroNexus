// A titled part of a panel with an "info" button that tells what it is for; the
// text opens in a dialog, as in the old Viewer.
import type { ComponentChildren } from "preact";
import { useId } from "preact/hooks";
import { InfoButton } from "./dialog";

export interface SectionProps {
  title: string;
  /** What the section is for; shown in a dialog when the info button is pressed. */
  info?: string;
  /** The same as a node (HTML of a page, a list); shown instead of `info` when it is given. */
  infoNode?: ComponentChildren;
  /** The title of that dialog; default the title of the section. */
  infoTitle?: string;
  children?: ComponentChildren;
}

export function Section({ title, info, infoNode, infoTitle, children }: SectionProps) {
  const text = infoNode ?? info;
  const uid = useId();
  return (
    <section class="cnx-section" aria-labelledby={`${uid}-title`}>
      <header>
        <h4 id={`${uid}-title`}>{title}</h4>
        {text !== undefined && (
          <InfoButton title={infoTitle ?? title} label={`About ${title}`}>
            {text}
          </InfoButton>
        )}
      </header>
      {children}
    </section>
  );
}
