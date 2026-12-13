// The box the old Viewer put each part of a page in (`cerebroBox`): a title bar with the title, an "info" button that
// opens the explanation in a dialog, what the page wants beside them (the gear of the Distribution box), and a button
// that folds the box (visual-diff C-29, TJ-05).
import type { ComponentChildren, VNode } from "preact";
import { useState } from "preact/hooks";
import { InfoButton } from "./pageheader";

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
  const [folded, setFolded] = useState(false);
  return (
    <section class={`cnx-box ${extra ?? ""}`.trim()} data-folded={folded ? "true" : undefined} aria-label={title}>
      <header>
        <h3>{title}</h3>
        <InfoButton title={info.title}>{info.body}</InfoButton>
        {bar}
        <button type="button" class="cnx-box-fold" aria-expanded={!folded} aria-label={folded ? `Expand ${title}` : `Collapse ${title}`} onClick={() => setFolded(!folded)}>
          {folded ? "+" : "−"}
        </button>
      </header>
      <div class="cnx-box-body" hidden={folded}>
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

/** A switch the way the old Viewer drew one (`materialSwitch`): the label to its right. */
export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }): VNode {
  return (
    <label class="cnx-switch">
      <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange((e.currentTarget as HTMLInputElement).checked)} />
      <span class="cnx-switch-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}
