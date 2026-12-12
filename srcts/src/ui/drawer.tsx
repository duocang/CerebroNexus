// A panel that slides in over the page. Focus goes in when it opens, Tab stays
// inside, Escape closes it, and focus returns to what had it.
import type { ComponentChildren } from "preact";
import { signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";

export type DrawerSide = "left" | "right";

/** Which side the drawers that can be moved sit on; kept while the page stays open (SHL-503). */
export const drawerSide = signal<DrawerSide>("right");

export interface DrawerProps {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Gives the drawer a handle to move it to the other side: the header can be dragged, and a button does the same. */
  movable?: boolean;
  children?: ComponentChildren;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Drawer({ open, title, onClose, movable = false, children }: DrawerProps) {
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

  const side = movable ? drawerSide.value : "right";
  // dropping the header on a half of the window puts the drawer on that side
  const drop = (e: PointerEvent) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest("button") !== null) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const up = (u: PointerEvent) => {
      (e.currentTarget as HTMLElement | null)?.removeEventListener("pointerup", up);
      drawerSide.value = u.clientX < window.innerWidth / 2 ? "left" : "right";
    };
    (e.currentTarget as HTMLElement).addEventListener("pointerup", up);
  };

  // the page behind cannot be used while the drawer is open; a click on it closes the drawer
  return (
    <>
      <div class="cnx-drawer-scrim" aria-hidden="true" onClick={onClose} />
      <aside ref={panel} class="cnx-drawer" data-side={side} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={onKey}>
        <header onPointerDown={movable ? drop : undefined} data-movable={movable ? "true" : undefined}>
          <h3>{title}</h3>
          {movable && (
            <button type="button" aria-label={side === "right" ? "Move to the left" : "Move to the right"} onClick={() => (drawerSide.value = side === "right" ? "left" : "right")}>
              ⇄
            </button>
          )}
          <button type="button" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div class="cnx-drawer-body">{children}</div>
      </aside>
    </>
  );
}
