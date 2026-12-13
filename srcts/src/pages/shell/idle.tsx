// The end of an idle session (F-23): after 10 minutes with no use of the page a
// dialog says that the session is about to end, with the seconds left and a
// button that keeps it; when the time is over the page tells R (`cnx_timeout`),
// which closes the session, and the dialog says so.
import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { Bridge } from "@cnx/bridge";

/** How long before the end the dialog comes, in seconds. */
export const WARN_SECONDS = 60;

export type IdlePhase = "active" | "warning" | "ended";

/** Where a session is after `idle` seconds without use, when it ends at `limit`. */
export function idlePhase(idle: number, limit: number, warn: number = WARN_SECONDS): { phase: IdlePhase; left: number } {
  const left = Math.max(0, Math.ceil(limit - idle));
  if (left <= 0) return { phase: "ended", left: 0 };
  // a short limit (a test's) warns in its last half, not from the start
  return { phase: left <= Math.min(warn, limit / 2) ? "warning" : "active", left };
}

const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart"] as const;

export interface IdleGuardProps {
  /** Seconds of no use after which the session ends. */
  seconds: number;
  bridge: Bridge;
  /** The page whose use is watched. */
  doc: Document;
  /** Seconds left at which the warning comes; 60 by default. */
  warn?: number;
}

export function IdleGuard({ seconds, bridge, doc, warn = WARN_SECONDS }: IdleGuardProps): VNode | null {
  const last = useRef(Date.now());
  const [state, setState] = useState<{ phase: IdlePhase; left: number }>({ phase: "active", left: seconds });
  const box = useRef<HTMLDialogElement>(null);
  const told = useRef(false);
  // use of the page; once the warning is up only the button keeps the session
  useEffect(() => {
    const touch = (): void => {
      if (idlePhase((Date.now() - last.current) / 1000, seconds, warn).phase === "active") last.current = Date.now();
    };
    for (const e of ACTIVITY) doc.addEventListener(e, touch, { capture: true, passive: true });
    const tick = setInterval(() => {
      const now = idlePhase((Date.now() - last.current) / 1000, seconds, warn);
      setState((s) => (s.phase === now.phase && s.left === now.left ? s : now));
      if (now.phase === "ended" && !told.current) {
        told.current = true;
        bridge.endSession(seconds);
      }
    }, 1000);
    return () => {
      for (const e of ACTIVITY) doc.removeEventListener(e, touch, { capture: true });
      clearInterval(tick);
    };
  }, [seconds, warn, bridge, doc]);
  const open = state.phase !== "active";
  useEffect(() => {
    const el = box.current;
    if (!open || el === null || el.open) return;
    if (typeof el.showModal === "function") el.showModal();
    else el.setAttribute("open", "");
  }, [open]);
  if (!open) return null;
  const keep = (): void => {
    last.current = Date.now();
    setState({ phase: "active", left: seconds });
  };
  const ended = state.phase === "ended";
  return (
    <dialog ref={box} id="session-timeout-warning" class="cnx-idle-dialog" aria-labelledby="cnx-idle-title" onCancel={(e) => (e.preventDefault(), ended || keep())}>
      <h2 id="cnx-idle-title">{ended ? "Session ended" : "Session expiring"}</h2>
      <p>{ended ? "Your session has ended because the page was left idle. Reload the page to start again." : `Your session will end in ${state.left} seconds unless you continue.`}</p>
      <div class="cnx-idle-actions">
        {ended ? (
          <button type="button" onClick={() => doc.location.reload()}>
            Reload
          </button>
        ) : (
          <button type="button" class="cnx-idle-continue" onClick={keep}>
            Continue session
          </button>
        )}
      </div>
    </dialog>
  );
}
