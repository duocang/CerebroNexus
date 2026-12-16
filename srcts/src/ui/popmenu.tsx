// A menu that opens under a button (the old Viewer's DataTables button
// collections, its group-filter chips and the filter menus of a table's
// columns). It sits at the place of the button on the window, so a parent that
// scrolls or clips does not cut it; it closes on a press outside, on Escape
// (which then goes no further, so a drawer under it stays open), and when the
// window or a parent scrolls.
import type { ComponentChildren, VNode } from "preact";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "preact/hooks";

export interface PopTrigger {
  open: boolean;
  toggle: () => void;
  /** The id of the menu, for `aria-controls`. */
  menu: string;
}

export interface PopMenuProps {
  /** The element that opens the menu. */
  trigger: (t: PopTrigger) => VNode;
  /** The content, or a function of what closes the menu. */
  children: ComponentChildren | ((close: () => void) => ComponentChildren);
  class?: string;
  menuClass?: string;
  /** Called when the menu opens or closes. */
  onToggle?: (open: boolean) => void;
}

export function PopMenu({ trigger, children, class: className, menuClass, onToggle }: PopMenuProps): VNode {
  const uid = useId();
  const list = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<{ left: number; top: number; min: number }>({ left: 0, top: 0, min: 0 });
  const close = (): void => {
    setOpen(false);
    onToggle?.(false);
  };
  const toggle = (): void => {
    if (open) return close();
    const r = root.current?.getBoundingClientRect();
    if (r !== undefined) setAt({ left: r.left, top: r.bottom, min: r.width });
    setOpen(true);
    onToggle?.(true);
  };
  useLayoutEffect(() => {
    const menu = list.current;
    const triggerBox = root.current?.getBoundingClientRect();
    if (!open || !menu || !triggerBox) return;
    const gap = 4;
    const below = window.innerHeight - triggerBox.bottom - gap;
    const above = triggerBox.top - gap;
    const box = menu.getBoundingClientRect();
    const up = box.height > below && above > below;
    const height = Math.min(box.height, Math.max(0, up ? above : below));
    menu.style.maxHeight = height + "px";
    menu.style.maxWidth = Math.max(0, window.innerWidth - 2 * gap) + "px";
    menu.style.top = (up ? triggerBox.top - height : triggerBox.bottom) + "px";
    menu.style.left = Math.max(gap, Math.min(triggerBox.left, window.innerWidth - box.width - gap)) + "px";
  }, [open, at]);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e: PointerEvent): void => {
      if (root.current !== null && !root.current.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      close();
      root.current?.querySelector<HTMLElement>("[aria-haspopup]")?.focus();
    };
    const moved = (e: Event): void => {
      // a scroll inside the menu itself does not close it
      if (root.current !== null && e.target instanceof Node && root.current.contains(e.target)) return;
      close();
    };
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", moved, true);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", moved, true);
    };
  }, [open]);
  return (
    <div class={`cnx-popmenu${className === undefined ? "" : ` ${className}`}`} ref={root}>
      {trigger({ open, toggle, menu: `${uid}-menu` })}
      {open && (
        <div ref={list} id={`${uid}-menu`} class={`cnx-popmenu-list${menuClass === undefined ? "" : ` ${menuClass}`}`} style={{ left: `${at.left}px`, top: `${at.top}px`, minWidth: `${at.min}px` }}>
          {typeof children === "function" ? (children as (close: () => void) => ComponentChildren)(close) : children}
        </div>
      )}
    </div>
  );
}
