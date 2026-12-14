import type { ComponentChildren, VNode } from "preact";
import { useState } from "preact/hooks";
import { Box as SharedBox } from "@cnx/ui";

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
  return (
    <SharedBox title={title} infoTitle={info.title} info={info.body} bar={bar} class={extra ?? ""}>
      {children}
    </SharedBox>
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
