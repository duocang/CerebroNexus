// The head of a panel of a picture (the old Viewer's `.cv-pane-head`): its name, the number of its cells in a lighter and
// smaller type, a coloured dot for a colour channel, a small gradient for a panel with a colour of its own, a slot for a
// role badge, anything else the page puts there (an info button), and the Enlarge / Restore button. The page puts it
// where the panel is; the part is only the head.
import type { ComponentChildren, VNode } from "preact";
import { Icon } from "./icon";
import { MiniRamp } from "./colourbar";

export interface PaneHeadProps {
  title: string;
  /** The cells in the panel, written " · N cells" after the name. */
  count?: number;
  /** The colour of the channel the panel shows (Red, Green, Blue of a co-expression), a dot before the name. */
  dot?: string;
  /** The colours of the panel's own gradient (Distinct genes). */
  ramp?: readonly string[];
  /** A role badge (the old one is hidden until a page names a role). */
  badge?: ComponentChildren;
  /** Anything after the name that is not the Enlarge button (Trekker's information button). */
  extra?: ComponentChildren;
  /** Present when the panel can be enlarged; `enlarged` says which of the two the button is. */
  enlarge?: { enlarged: boolean; onToggle: () => void };
  /** Class of the page's own placement. */
  class?: string;
}

export function PaneHead({ title, count, dot, ramp, badge, extra, enlarge, class: className }: PaneHeadProps): VNode {
  return (
    <div class={className === undefined ? "cnx-pane-head" : `cnx-pane-head ${className}`}>
      {dot !== undefined && <span class="cnx-dot" style={{ background: dot }} aria-hidden="true" />}
      <span class="cnx-pane-title">{title}</span>
      {count !== undefined && <span class="cnx-pane-count"> · {count.toLocaleString("en-US")} cells</span>}
      {ramp !== undefined && <MiniRamp ramp={ramp} />}
      {badge !== undefined && <span class="cnx-pane-badge">{badge}</span>}
      {extra}
      {enlarge !== undefined && (
        <button type="button" class="cnx-pane-enlarge" aria-pressed={enlarge.enlarged} title={enlarge.enlarged ? "Restore the overview" : "Enlarge this view"} onClick={enlarge.onToggle}>
          <Icon name={enlarge.enlarged ? "compress" : "expand"} />
          {enlarge.enlarged ? "Restore" : "Enlarge"}
        </button>
      )}
    </div>
  );
}
