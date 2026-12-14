// The divider of the split view as it is on screen (VIV-205, VIV-15): a white line over the picture's panel from top to
// bottom, with a round knob on it, and a strip the width of the grip around it that the pointer can take hold of (the
// rest of the panel is not covered, so panning and selecting go on as before). Where the line is comes from `derive`
// (`splitLine`); a drag says where the pointer is in the panel and the page works out the share of the picture's width
// (`splitFromPointer`) and writes it to the view state. Nothing here draws the picture: the renderer cuts the channels
// at the same place.
import type { VNode } from "preact";
import { useRef } from "preact/hooks";
import { SPLIT_GRIP } from "@cnx/derive";
import type { SplitLine } from "@cnx/derive";
import "./splitview.css";

/** The knob's radius in CSS pixels. */
export const KNOB_RADIUS = 9;

export interface SplitHandleProps {
  /** Where the line is in the panel; `null` while there is no divider on screen. */
  line: SplitLine | null;
  locked?: boolean;
  /** The pointer is at `px` CSS pixels from the panel's left edge while the user drags the line. */
  onDrag: (px: number) => void;
}

export function SplitHandle({ line, onDrag, locked = false }: SplitHandleProps): VNode | null {
  const strip = useRef<HTMLDivElement>(null);
  // where in the strip the pointer took hold, so that the line does not jump to the pointer
  const grab = useRef<number | null>(null);
  if (line === null) return null;
  const panelX = (e: PointerEvent): number => e.clientX - (strip.current?.parentElement?.getBoundingClientRect().left ?? 0);
  return (
    <div
      ref={strip}
      class="cnx-split"
      role="separator"
      aria-orientation="vertical"
      aria-label="Split divider"
      aria-disabled={locked}
      title={locked ? "Rotate the view to move the divider." : undefined}
      style={{ left: `${line.x - SPLIT_GRIP}px`, height: `${line.height}px` }}
      onPointerDown={(e) => {
        if (locked || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        strip.current?.setPointerCapture(e.pointerId);
        grab.current = panelX(e) - line.x;
      }}
      onPointerMove={(e) => {
        if (!locked && grab.current !== null) onDrag(panelX(e) - grab.current);
      }}
      onPointerUp={() => void (grab.current = null)}
      onPointerCancel={() => void (grab.current = null)}
    >
      <svg class="cnx-split-svg" width={SPLIT_GRIP * 2} height={line.height} aria-hidden="true">
        <line x1={SPLIT_GRIP} x2={SPLIT_GRIP} y1={0} y2={line.height} />
        {!locked && <circle cx={SPLIT_GRIP} cy={line.y} r={KNOB_RADIUS} />}
      </svg>
    </div>
  );
}
