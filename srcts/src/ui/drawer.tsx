// A panel that slides in over the page. Focus goes in when it opens, Tab stays
// inside, Escape closes it, and focus returns to what had it.
import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

export interface DrawerProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children?: ComponentChildren;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Drawer({ open, title, onClose, children }: DrawerProps) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus();
  }, [open]);
  if (!open) return null;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab" && panel.current !== null) {
      const items = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      if (items.length === 0) {
        e.preventDefault();
        return;
      }
      const first = items[0] as HTMLElement;
      const last = items[items.length - 1] as HTMLElement;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === panel.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  return (
    <aside ref={panel} class="cnx-drawer" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKey}>
      <header>
        <h3>{title}</h3>
        <button type="button" aria-label="Close" onClick={onClose}>
          ×
        </button>
      </header>
      <div class="cnx-drawer-body">{children}</div>
    </aside>
  );
}
