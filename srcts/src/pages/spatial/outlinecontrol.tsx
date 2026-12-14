// The "Cells" button of a panel whose section has outlines (VIV-402, the old `cv-outline-btn`): outlines, filled, off, and
// round again. It sits in the corner of the picture like the channel button and takes the pointer, so a press does not
// pan the panel.
import type { VNode } from "preact";
import { MODE_LABEL, MODE_TITLE } from "./outlines";
import type { OutlineMode } from "./outlines";
import "./outlines.css";

export interface OutlineControlProps {
  mode: OutlineMode;
  onCycle: () => void;
  /** Said under the button: a section over the vertex limit shows none. */
  notice?: string | null;
}

export function OutlineControl({ mode, onCycle, notice = null }: OutlineControlProps): VNode {
  const stop = (e: Event): void => e.stopPropagation();
  return (
    <div class="cnx-outline-ctl" data-outline-mode={mode} onPointerDown={stop} onMouseDown={stop} onClick={stop} onDblClick={stop} onWheel={stop}>
      <button type="button" class="cnx-outline-btn" title={MODE_TITLE} onClick={onCycle}>
        {MODE_LABEL[mode]}
      </button>
      {notice !== null && (
        <p class="cnx-outline-note" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
