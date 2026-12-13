// The box the old Viewer put each part of a page in (`cerebroBox`), as the shared `Box` of `@cnx/ui` but with a place
// after the info button for what the page wants in the title bar (the gear of the Distribution box); and the gear
// itself (visual-diff C-29, TJ-05, TJ-06).
import type { ComponentChildren, VNode } from "preact";
import { useId, useState } from "preact/hooks";
import { Icon, InfoButton } from "@cnx/ui";

export interface BoxProps {
  title: string;
  /** The title and the text of the dialog the info button opens. */
  info: { title: string; body: ComponentChildren };
  /** What sits after the info button in the title bar. */
  bar?: ComponentChildren;
  class?: string;
  children?: ComponentChildren;
}

export function Box({ title, info, bar, class: extra, children }: BoxProps): VNode {
  const uid = useId();
  const [folded, setFolded] = useState(false);
  return (
    <section class={`cnx-card cnx-box ${extra ?? ""}`.trim()} aria-labelledby={`${uid}-title`} data-folded={folded ? "true" : undefined}>
      <header>
        <div class="cnx-card-title">
          <h3 id={`${uid}-title`}>{title}</h3>
          <InfoButton title={info.title}>{info.body}</InfoButton>
          {bar}
        </div>
        <button type="button" class="cnx-box-tool" aria-expanded={!folded} aria-controls={`${uid}-body`} aria-label={folded ? `Expand ${title}` : `Collapse ${title}`} onClick={() => setFolded(!folded)}>
          <Icon name={folded ? "plus" : "minus"} />
        </button>
      </header>
      <div id={`${uid}-body`} hidden={folded}>
        {children}
      </div>
    </section>
  );
}

/** The gear of a box title: a small menu of settings that stays closed until it is pressed. */
export function Gear({ label, children }: { label: string; children: ComponentChildren }): VNode {
  const [open, setOpen] = useState(false);
  return (
    <span class="cnx-gear">
      <button type="button" class="cnx-gear-button" aria-label={label} aria-expanded={open} aria-haspopup="true" onClick={() => setOpen(!open)}>
        ⚙
      </button>
      {open && (
        <div class="cnx-gear-menu" role="group" aria-label={label}>
          {children}
        </div>
      )}
    </span>
  );
}
