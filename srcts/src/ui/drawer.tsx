// The Settings panel (the old Viewer's settings drawer). On a wide window it
// does not shut the page: the picture behind stays in use, Escape closes the
// panel, and a handle in the title bar moves it sideways to anywhere on the
// window (also with the arrow keys). On a narrow window (900 px and less) it
// fills the width, covers the page and keeps Tab inside.
import type { ComponentChildren } from "preact";
import { signal } from "@preact/signals";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";

/** Where the drawers that can be moved are, as the share (0 to 1) of the room to the left of the right edge; kept while the page stays open (SHL-503). */
export const drawerOffset = signal(0);

export interface DrawerProps {
  open: boolean;
  title: string;
  onClose: () => void;
  /** Gives the title bar a handle that moves the drawer sideways. */
  movable?: boolean;
  children?: ComponentChildren;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
const NARROW = "(max-width: 900px)";
/** From this width the page makes room for a drawer at the right edge instead of lying under it. */
const WIDE = "(min-width: 1400px)";
/** How far an arrow key moves the drawer, in pixels. */
const STEP = 24;

const matches = (query: string): boolean => typeof matchMedia === "function" && matchMedia(query).matches;

/** Whether the window fits a media query; follows the window. */
function useMedia(query: string): boolean {
  const [yes, setYes] = useState(() => matches(query));
  useEffect(() => {
    if (typeof matchMedia !== "function") return undefined;
    const media = matchMedia(query);
    const change = (): void => setYes(media.matches);
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, [query]);
  return yes;
}

export function Drawer({ open, title, onClose, movable = false, children }: DrawerProps) {
  const panel = useRef<HTMLElement>(null);
  const narrow = useMedia(NARROW);
  const wide = useMedia(WIDE);
  const [right, setRight] = useState(0);
  const dragging = useRef<{ pointer: number; x: number; from: number } | null>(null);
  const [held, setHeld] = useState(false);

  /** The distance the drawer can move to the left. */
  const room = (): number => Math.max(0, document.documentElement.clientWidth - (panel.current?.offsetWidth ?? 0));
  const place = (): void => setRight(narrow || !movable ? 0 : drawerOffset.value * room());
  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, narrow, movable]);
  const moveTo = (px: number): void => {
    const free = room();
    const at = Math.max(0, Math.min(free, px));
    drawerOffset.value = free === 0 ? 0 : at / free;
    setRight(at);
  };

  useEffect(() => {
    if (!open) return undefined;
    const before = document.activeElement as HTMLElement | null;
    panel.current?.focus();
    return () => before?.focus();
  }, [open]);
  // Escape closes the panel wherever the focus is, as it did in the old Viewer
  useEffect(() => {
    if (!open || narrow) return undefined;
    const escape = (e: KeyboardEvent): void => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [open, narrow, onClose]);
  // on a wide window a drawer at the right edge does not lie over the page: the page keeps its place to the left of it
  const docked = open && wide && !narrow && right <= 0.5;
  useEffect(() => {
    if (!docked) return undefined;
    const root = document.documentElement;
    root.classList.add("cnx-drawer-docked");
    return () => root.classList.remove("cnx-drawer-docked");
  }, [docked]);
  if (!open) return null;

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab" && narrow && panel.current !== null) {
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

  const down = (e: PointerEvent): void => {
    if (e.button !== 0 || narrow) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragging.current = { pointer: e.pointerId, x: e.clientX, from: drawerOffset.value * room() };
    setHeld(true);
    e.preventDefault();
  };
  const move = (e: PointerEvent): void => {
    const d = dragging.current;
    if (d !== null && d.pointer === e.pointerId) moveTo(d.from - (e.clientX - d.x));
  };
  const up = (): void => {
    dragging.current = null;
    setHeld(false);
  };
  const handleKey = (e: KeyboardEvent): void => {
    if (narrow || !/^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) return;
    const now = drawerOffset.value * room();
    moveTo(e.key === "Home" ? room() : e.key === "End" ? 0 : now + (e.key === "ArrowLeft" ? STEP : -STEP));
    e.preventDefault();
  };

  const floating = right > 0.5;
  return (
    <>
      {narrow && <div class="cnx-drawer-scrim" aria-hidden="true" onClick={onClose} />}
      <aside
        ref={panel}
        class={`cnx-drawer${floating ? " cnx-floating" : ""}${held ? " cnx-dragging" : ""}`}
        style={{ "--cnx-drawer-right": `${right}px` }}
        role="dialog"
        aria-modal={narrow ? "true" : "false"}
        aria-label={title}
        tabIndex={-1}
        onKeyDown={onKey}
      >
        <header>
          <h3>{title}</h3>
          {movable && !narrow && (
            <button type="button" class="cnx-drawer-handle" aria-label="Move the panel sideways" aria-describedby="cnx-drawer-tip" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up} onKeyDown={handleKey}>
              <span id="cnx-drawer-tip" class="cnx-drawer-tip" role="tooltip">
                Drag to move · or use ← → keys
              </span>
            </button>
          )}
          <button type="button" class="cnx-drawer-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div class="cnx-drawer-body">{children}</div>
      </aside>
    </>
  );
}
