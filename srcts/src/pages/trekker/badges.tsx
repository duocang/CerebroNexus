// What the old page puts on the head and the corner of the physical panel (TK-09): the information button that opens
// the QC of the data set, and the badge with the Moran's I of the colouring, which opens "Spatial pattern".
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import { Dialog, Icon } from "@cnx/ui";
import { moranWords } from "./moran";
import type { TrekkerSession } from "./session";

export const INFO_TITLE = "Trekker coordinate source, QC & Moran's I";

export function PanelBadges({ session }: { session: TrekkerSession }): VNode | null {
  const panels = session.panels.value;
  const layout = session.layout();
  const at = panels.findIndex((p) => p.id !== "umap");
  const box = layout.boxes.find((b) => b.index === at && b.visible);
  if (at < 0 || box === undefined) return null;
  const moran = session.moran.value;
  const where = panels[at]?.label ?? (panels[at]?.id === "morph" ? "UMAP → Spatial" : "Spatial");
  const top = box.rect.y - session.scrollTop;
  const alone = panels.length === 1 ? layout.boxes.find((b) => b.index === 0) : undefined;
  return (
    <>
      {alone !== undefined && (
        <div class="cnx-panel-label" style={{ left: `${alone.rect.x}px`, top: `${alone.rect.y - session.scrollTop}px` }}>
          {panels[0]?.id === "umap" ? "UMAP" : where}
        </div>
      )}
      <button
        type="button"
        class="cnx-panel-info"
        title={INFO_TITLE}
        aria-label="Trekker coordinate source, QC and Moran's I"
        style={{ left: `${box.rect.x + box.rect.width - 4}px`, top: `${top + 4}px` }}
        onClick={() => {
          session.inspector.openTab("qc");
          document.querySelector(".cnx-insights")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }}
      >
        <Icon name="circle-info" />
      </button>
      {moran !== null && <MoranBadge moran={moran} where={where} left={box.rect.x + 8} top={top + box.rect.height - 8} />}
    </>
  );
}

/** The badge in the corner of a panel with the Moran's I of the colouring, and the dialog it opens (TK-09); the Linked views page has it too. */
export function MoranBadge({ moran, where, left, top }: { moran: { label: string; value: number }; where: string; left: number; top: number }): VNode {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        class="cnx-moran-badge"
        data-value={moran.value.toFixed(6)}
        data-field={moran.label}
        title={`${moran.label} · each cell's six nearest spatial neighbours · click for details`}
        aria-haspopup="dialog"
        style={{ left: `${left}px`, top: `${top}px` }}
        onClick={() => setOpen(true)}
      >
        {moranWords(moran.value)}
      </button>
      <Dialog open={open} title="Spatial pattern" onClose={() => setOpen(false)}>
        <h4>
          {moran.label} in {where}
        </h4>
        <p class="cnx-moran-value">{moranWords(moran.value)}</p>
        <p>
          Moran's I measures whether nearby cells carry similar values. Positive values indicate spatial clustering, values near zero indicate little spatial structure, and negative values indicate neighbouring cells tend to differ. The estimate uses each cell's six nearest spatial neighbours and a stable sample of at most 1,000 positioned cells.
        </p>
      </Dialog>
    </>
  );
}
