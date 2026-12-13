// The card a page shows while it prepares its data (the old Viewer's
// `.cerebro-page-loader`). It appears only after a short wait, by a CSS delay,
// so a page that is ready at once never flashes it.
import type { VNode } from "preact";

export function LoadingCard({ text = "Preparing data and visualisation…" }: { text?: string }): VNode {
  return (
    <div class="cnx-loading cnx-page-loader" role="status">
      <span class="cnx-spinner" aria-hidden="true" />
      <span>{text}</span>
    </div>
  );
}
