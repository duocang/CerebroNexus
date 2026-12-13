// The top of the Linked views page as the old Viewer has it (LV-01, LV-02, C-01, C-05): the title, the line that says what is
// linked, the Info button with its six paragraphs, and the Share and Settings buttons.
import type { ComponentChildren, VNode } from "preact";
import { PageHeader, SettingsButton } from "@cnx/ui";
import type { LinkedSession } from "./session";

/** What there is to say before a data set is here. */
export const WAITING_LINE = "Load a single-cell data set to explore its modalities together.";

/** "N cells · K linked spaces (a · b)": what the page links now. */
export function subtitleOf(session: LinkedSession | null): string {
  if (session === null || (session.status.value === "loading" && session.state.value.panels.length === 0)) return WAITING_LINE;
  const refs = session.state.value.panels.map((p) => p.space);
  const n = session.n.toLocaleString("en-US");
  if (refs.length === 0) return `${n} cells · no views chosen: pick a projection or a section above`;
  return `${n} cells · ${refs.length} linked ${refs.length === 1 ? "space" : "spaces"} (${refs.map((r) => session.nameOf(r)).join(" · ")})`;
}

const INFO: ComponentChildren = (
  <>
    <p>
      Every modality is a layout of the <b>same cells</b>: the <b>selected projections</b> (UMAP, t-SNE, PCA or any other embedding), the <b>Spatial</b> map (physical positions, when the data set carries them), <b>Trekker</b> nuclei and{" "}
      <b>Clonal expansion</b> (each receptor-bearing cell placed by its clone&apos;s rank and size).
    </p>
    <p>
      <b>Coordinated selection</b> — lasso-drag in any <i>2-D</i> panel and the same cells highlight in <i>every</i> panel, because the selection is keyed on the cell, not on a panel&apos;s coordinates. Select a cluster in any projection to see where those cells sit
      in tissue and which clonotypes they carry; select an expanded clone to see where its cells fall across every selected embedding. A 3-D panel is for navigating: with depth on screen, what a lasso encloses depends on the viewing angle, so those panels display a
      selection rather than make one.
    </p>
    <p>
      <b>Readout</b> — the selection&apos;s cell-type composition and its top clonotypes (clone size, share of the selection) update live. Click a clonotype row to select all of its cells across every panel.
    </p>
    <p>
      <b>Colouring</b> — every meta data column is available, exactly as on the Projection tab: the grouping variables, any other categorical column, and every numeric one (number of transcripts, percent mitochondrial, scores) on a continuous scale. Single genes,
      a panel for each gene and three-gene co-expression are there too.
    </p>
    <p>
      <b>Navigating</b> — zoom with each panel&apos;s toolbar buttons, and drag with the hand tool (or shift-drag / middle-drag from any tool) to pan. The toolbar also has reset, and the whole canvas can be saved as an image from Share. A 3-D embedding is marked as such in the picker and gains a rotate
      tool: drag to turn it, and nearer cells are drawn larger so the depth reads.
    </p>
    <p class="cnx-info-note">
      <b>Why this is different. </b>General coordinated viewers link expression and space, but have no concept of a clonotype, so the immune repertoire can never enter their linked loop. Here it is a first-class space, and the composition and clonotype readouts
      are computed, not just recoloured.
    </p>
  </>
);

export interface LinkedHeaderProps {
  session: LinkedSession | null;
  settings: boolean;
  onSettings: () => void;
  /** The Share button and its dialog. */
  share: ComponentChildren;
}

export function LinkedHeader({ session, settings, onSettings, share }: LinkedHeaderProps): VNode {
  return (
    <PageHeader
      title="Linked views"
      subtitle={subtitleOf(session)}
      info={{ title: "Linked views", body: INFO }}
      actions={
        <>
          {share}
          <SettingsButton open={settings} onClick={onSettings} controls="cnx-linked-settings" />
        </>
      }
    />
  );
}
