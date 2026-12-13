// The head of a page the old Viewer gave a title: the name, one line under it and the amber "Info" button that opens
// the page's explanation in a dialog (VP-05, visual-diff C-01, C-02). The names follow the shared `PageHeader` and
// `Dialog` that the Projection work puts in `@cnx/ui`; once those are merged this file is replaced by them.
import type { ComponentChildren, VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";

export interface PageInfo {
  title: string;
  body: ComponentChildren;
}

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children?: ComponentChildren;
}

/** A modal dialog: Escape and a click on the backdrop close it, and focus goes back to what had it. */
export function Dialog({ open, title, onClose, children }: DialogProps): VNode | null {
  const el = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = el.current;
    if (!open || d === null) return undefined;
    const before = document.activeElement as HTMLElement | null;
    if (typeof d.showModal === "function") {
      if (!d.open) d.showModal();
    } else d.setAttribute("open", "");
    return () => {
      before?.focus();
    };
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={el}
      class="cnx-dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div class="cnx-dialog-body">
        <header>
          <h3>{title}</h3>
          <button type="button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div class="cnx-dialog-content">{children}</div>
      </div>
    </dialog>
  );
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  info?: PageInfo;
  /** What goes after the Info button. */
  actions?: ComponentChildren;
  /** Marks the subtitle for the tests and the probe. */
  subtitleId?: string;
}

/** The title, the subtitle and the Info button (the old `cerebroVizPageHeader`). */
export function PageHeader({ title, subtitle, info, actions, subtitleId }: PageHeaderProps): VNode {
  const [open, setOpen] = useState(false);
  return (
    <div class="cnx-page-heading">
      <h1>{title}</h1>
      {subtitle !== undefined && (
        <span class="cnx-page-meta" data-subtitle={subtitleId}>
          {subtitle}
        </span>
      )}
      {info !== undefined && (
        <>
          <button type="button" class="cnx-page-info-button" aria-haspopup="dialog" onClick={() => setOpen(true)}>
            <span aria-hidden="true">ⓘ</span> Info
          </button>
          <Dialog open={open} title={info.title} onClose={() => setOpen(false)}>
            {info.body}
          </Dialog>
        </>
      )}
      {actions}
    </div>
  );
}

/** The small "info" button of a box title: it opens that box's explanation in a dialog. */
export function InfoButton({ title, children }: { title: string; children: ComponentChildren }): VNode {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class="cnx-box-info" title="Show additional information for this panel." aria-haspopup="dialog" onClick={() => setOpen(true)}>
        info
      </button>
      <Dialog open={open} title={title} onClose={() => setOpen(false)}>
        {children}
      </Dialog>
    </>
  );
}
