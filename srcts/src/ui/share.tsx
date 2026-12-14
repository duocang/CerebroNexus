// The "Share" button of a picture page and the dialog it opens (the old
// Viewer's `cv-config-dialog`): the picture as an image, and the state of the
// view as a JSON file that another session can open. A page gives only what
// it can do; the part it has no handler for is not written.
import type { ComponentChildren, VNode } from "preact";
import { Dialog } from "./dialog";
import { Icon } from "./icon";

export function ShareButton({ onClick, disabled = false }: { onClick: () => void; disabled?: boolean }): VNode {
  return (
    <button type="button" class="cnx-share-button" aria-haspopup="dialog" disabled={disabled} onClick={onClick}>
      <Icon name="share-alt" />
      Share
    </button>
  );
}

export interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  onPng?: () => void;
  onDownloadJson?: () => void;
  onOpenJson?: () => void;
  /** What became of the last action (an error of an opened file, say). */
  status?: string;
  /** Anything else the page shares, written after the two sections (Linked views' link to copy, say). */
  children?: ComponentChildren;
}

export function ShareDialog({ open, onClose, onPng, onDownloadJson, onOpenJson, status, children }: ShareDialogProps): VNode | null {
  return (
    <Dialog open={open} title="Share view" onClose={onClose}>
      {onDownloadJson !== undefined && (
        <>
          <p class="cnx-kicker">View configuration</p>
          <p>Download this display state and its selected cell barcodes as JSON, then open it in another compatible CerebroNexus session. Source data stays on this device.</p>
        </>
      )}
      {onPng !== undefined && (
        <section class="cnx-share-section" aria-label="Image">
          <h3>Image</h3>
          <p>Download the current view as an image.</p>
          <button type="button" onClick={onPng}>
            Download PNG
          </button>
        </section>
      )}
      {(onDownloadJson !== undefined || onOpenJson !== undefined) && (
        <section class="cnx-share-section" aria-label="View JSON">
          <h3>View JSON</h3>
          <p>Download or open a validated view configuration.</p>
          <div class="cnx-share-actions">
            {onDownloadJson !== undefined && (
              <button type="button" onClick={onDownloadJson}>
                Download JSON
              </button>
            )}
            {onOpenJson !== undefined && (
              <button type="button" onClick={onOpenJson}>
                Open JSON
              </button>
            )}
          </div>
        </section>
      )}
      {children}
      {status !== undefined && status !== "" && (
        <p class="cnx-hint" role="status">
          {status}
        </p>
      )}
    </Dialog>
  );
}
