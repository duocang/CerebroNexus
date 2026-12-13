// The Info of the Trekker page (TRK-016): the old Viewer's "Physical space and transcriptome space" dialog, with the
// same drawing of one region lassoed in the tissue and the same nuclei lit up on the UMAP, and the same paragraphs.
import type { VNode } from "preact";
import type { ComponentChildren } from "preact";

export const SUBTITLE = "Compare physical position with transcriptome space for the same nuclei.";
export const INFO_TITLE = "Physical space and transcriptome space";

/** A nucleus of the drawing: where it is and which of the five identities it has; `lit` for the ones inside the lasso. */
interface Dot {
  x: number;
  y: number;
  c: number;
  lit?: boolean;
}

const LEFT: readonly Dot[] = [
  { x: 60, y: 88, c: 0 },
  { x: 86, y: 72, c: 0 },
  { x: 152, y: 86, c: 0 },
  { x: 140, y: 60, c: 0 },
  { x: 122, y: 150, c: 0 },
  { x: 170, y: 120, c: 3 },
  { x: 78, y: 142, c: 2 },
  { x: 56, y: 110, c: 4 },
  { x: 180, y: 152, c: 1 },
  { x: 112, y: 98, c: 1, lit: true },
  { x: 132, y: 116, c: 1, lit: true },
  { x: 106, y: 128, c: 2, lit: true },
];

const RIGHT: readonly Dot[] = [
  { x: 290, y: 78, c: 0 },
  { x: 306, y: 66, c: 0 },
  { x: 282, y: 94, c: 0 },
  { x: 316, y: 88, c: 0 },
  { x: 300, y: 118, c: 0 },
  { x: 360, y: 70, c: 3 },
  { x: 346, y: 126, c: 4 },
  { x: 300, y: 150, c: 0 },
  { x: 405, y: 105, c: 1, lit: true },
  { x: 418, y: 118, c: 1, lit: true },
  { x: 330, y: 165, c: 2, lit: true },
];

/** The drawing: the same nuclei in the tissue and on the UMAP, with a lasso in the tissue and the nuclei it holds lit in both. */
export function TrekkerFigure(): VNode {
  const dot = (d: Dot, i: number) => <circle key={i} class={`cnx-tg-dot cnx-tg-c${d.c}${d.lit === true ? " cnx-tg-lit" : ""}`} cx={d.x} cy={d.y} r={4.2} />;
  return (
    <svg class="cnx-tg-figure" viewBox="0 0 460 210" role="img" aria-label="The same nuclei in the tissue and on the UMAP" data-figure="trekker">
      <defs>
        <marker id="cnx-tg-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
          <path d="M0,0 L6,3 L0,6 Z" class="cnx-tg-head" />
        </marker>
      </defs>
      <rect class="cnx-tg-panel" x="14" y="42" width="196" height="150" rx="8" />
      <rect class="cnx-tg-panel" x="250" y="42" width="196" height="150" rx="8" />
      <text class="cnx-tg-label" x="18" y="36">
        Spatial (µm)
      </text>
      <text class="cnx-tg-label" x="254" y="36">
        UMAP
      </text>
      {LEFT.map(dot)}
      {RIGHT.map(dot)}
      <rect class="cnx-tg-box" x="92" y="84" width="64" height="60" rx="6" />
      <path class="cnx-tg-arrow" d="M160,114 C210,96 214,108 250,108 300,108 372,108 398,110" />
      <text class="cnx-tg-note" x="40" y="184">
        lasso a spatial region
      </text>
      <text class="cnx-tg-note" x="250" y="184">
        → the same nuclei (here, two identities)
      </text>
    </svg>
  );
}

export const TREKKER_INFO: { title: string; body: ComponentChildren } = {
  title: INFO_TITLE,
  body: (
    <>
      <TrekkerFigure />
      <p>
        Every Trekker nucleus has <b>both</b> a physical position (inferred from its bead spatial barcodes) and a transcriptomic position (its UMAP embedding). The two scatter plots show the same nuclei in these two
        coordinate systems, side by side.
      </p>
      <p>
        <b>Linked selection</b> — box- or lasso-drag in either pane and the same nuclei highlight in the other. Select an anatomical region on the left to see which transcriptomic identities live there, or a UMAP cluster on the
        right to see where in the tissue it sits.
      </p>
      <p>
        <b>Transition</b> — the slider animates each nucleus from its UMAP position to its physical position (a visual blend between the two spaces, not a morphology view), so you can watch transcriptomic neighbourhoods resolve
        into (or disperse across) physical space.
      </p>
      <p>
        <b>Colour by</b> — cell type or cluster; any gene of the data set; the per-nucleus positioning confidence; any per-cell value the data set carries (pseudotime, a signature score, ...). One control turns any per-cell value into a
        physical-map colouring.
      </p>
      <p>
        <b>Inspect</b> — click a single nucleus to open the Cell inspector below.
      </p>
      <p class="cnx-hint">
        <b>Why this matters.</b> Linked spatial + UMAP views are the floor, not the ceiling — a general viewer does that. What only Trekker enables is analysis <i>across</i> the two spaces: because the same real single cells carry both
        coordinate systems, you can ask whether a cell's transcriptomic neighbours are its physical neighbours, and project any single-cell result onto the tissue.
      </p>
    </>
  ),
};
