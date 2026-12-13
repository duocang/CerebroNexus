// A modal dialog (the old Viewer's `modalDialog`) and the small "info" button
// that opens one. It is a native <dialog>: the browser keeps focus inside and
// the page behind inert; Escape and a click on the backdrop close it.
import type { ComponentChildren, VNode } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";

export interface DialogProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children?: ComponentChildren;
}

export function Dialog({ open, title, onClose, children }: DialogProps): VNode | null {
  const box = useRef<HTMLDialogElement>(null);
  const uid = useId();
  useEffect(() => {
    const el = box.current;
    if (!open || el === null || el.open) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
  }, [open]);
  if (!open) return null;
  return (
    <dialog
      ref={box}
      class="cnx-dialog"
      aria-labelledby={`${uid}-title`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => onClose()}
      onKeyDown={(e) => {
        // an Escape or a Tab in the dialog is for the dialog, not for a drawer under it
        e.stopPropagation();
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      }}
      onClick={(e) => {
        if (e.target === box.current) onClose();
      }}
    >
      <header>
        <h2 id={`${uid}-title`}>{title}</h2>
        <button type="button" class="cnx-dialog-close" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div class="cnx-dialog-body">{children}</div>
    </dialog>
  );
}

/** Text of an info dialog: paragraphs are separated by a blank line. */
export function paragraphs(text: string): VNode[] {
  return text.split(/\n\s*\n/).map((p, i) => <p key={i}>{p.trim()}</p>);
}

export interface InfoButtonProps {
  /** The title of the dialog. */
  title: string;
  /** The text of the dialog (paragraphs by blank lines), or anything else to show. */
  children: ComponentChildren;
  /** The label of the button for a screen reader; default `About {title}`. */
  label?: string;
}

/** The small "info" button after the title of a box or a section; it opens its text in a dialog. */
export function InfoButton({ title, children, label }: InfoButtonProps): VNode {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class="cnx-info-button" title="Show additional information for this panel." aria-label={label ?? `About ${title}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        info
      </button>
      <Dialog open={open} title={title} onClose={() => setOpen(false)}>
        {typeof children === "string" ? paragraphs(children) : children}
      </Dialog>
    </>
  );
}
