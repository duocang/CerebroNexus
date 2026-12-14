// The top of a page of the old Viewer: the title, a line under it, and on the
// right the buttons of the page (Share, Settings) and the amber "Info" button
// that opens the text of the page in a dialog.
import type { ComponentChildren, VNode } from "preact";
import { useState } from "preact/hooks";
import { Dialog, paragraphs } from "./dialog";
import { Icon } from "./icon";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** The "Info" button of the page and the dialog it opens. */
  info?: { title: string; body: ComponentChildren; closeAfterBody?: boolean };
  /** Buttons on the right, before "Info". */
  actions?: ComponentChildren;
}

export function PageHeader({ title, subtitle, info, actions }: PageHeaderProps): VNode {
  const [open, setOpen] = useState(false);
  return (
    <div class="cnx-page-heading">
      <h1>{title}</h1>
      {subtitle !== undefined && <p class="cnx-page-meta">{subtitle}</p>}
      {actions}
      {info !== undefined && (
        <>
          <button type="button" class="cnx-page-info" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <Icon name="circle-info" />
            Info
          </button>
          <Dialog open={open} title={info.title} onClose={() => setOpen(false)}>
            {typeof info.body === "string" ? paragraphs(info.body) : info.body}
            {info.closeAfterBody && <button type="button" class="cnx-guide-close" onClick={() => setOpen(false)}>Close</button>}
          </Dialog>
        </>
      )}
    </div>
  );
}

export interface SettingsButtonProps {
  open: boolean;
  onClick: () => void;
  /** The id of the drawer it opens. */
  controls?: string;
}

/** The amber "Settings" button: a sliders glyph, the word and a caret that turns when the drawer is open. */
export function SettingsButton({ open, onClick, controls }: SettingsButtonProps): VNode {
  return (
    <button type="button" class="cnx-settings-button" aria-expanded={open} aria-controls={controls} aria-haspopup="dialog" onClick={onClick}>
      <Icon name="sliders" />
      Settings
      <Icon name="caret-right" class="cnx-caret" />
    </button>
  );
}
