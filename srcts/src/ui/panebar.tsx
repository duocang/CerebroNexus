// The tools of a picture, as icon buttons at its top right corner (the old
// Viewer's `.cv-panebar`). They show while the pointer is over the picture or
// a button has the focus, and each one says what it does in a tooltip.
import type { VNode } from "preact";
import { Icon } from "./icon";

export interface PaneTool {
  /** The glyph (a Font Awesome name of `ICON_PATHS`). */
  icon: string;
  /** What it does: the tooltip and the name for a screen reader. */
  label: string;
  /** A tool that stays chosen (Lasso, Box, Pan) says so. */
  pressed?: boolean;
  disabled?: boolean;
  /** Not shown at all (a button that needs a selection while there is none). */
  hidden?: boolean;
  /** A line over the button's glyph that the tooltip does not carry (the old "Save" of a small screen). */
  caption?: string;
  onClick: () => void;
}

export function PaneBar({ tools, label = "Tools" }: { tools: readonly PaneTool[]; label?: string }): VNode {
  return (
    <div class="cnx-panebar cnx-tools" role="toolbar" aria-label={label}>
      {tools
        .filter((t) => t.hidden !== true)
        .map((t) => (
          <button key={t.label} type="button" title={t.label} aria-label={t.label} aria-pressed={t.pressed} disabled={t.disabled} onClick={t.onClick}>
            <Icon name={t.icon} />
            {t.caption !== undefined && <span class="cnx-panebar-caption">{t.caption}</span>}
          </button>
        ))}
    </div>
  );
}
