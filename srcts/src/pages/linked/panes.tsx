// The head and the tools of each panel of the Linked views page, drawn over the one canvas (C-15, C-16, LV-12, LV-20): the
// title with the cells it has, the Enlarge / Restore button, the bar of tools that comes up when the pointer is on the panel,
// and the names of the axes of a clone panel.
import type { VNode } from "preact";
import { Icon, PaneBar } from "@cnx/ui";
import type { PaneTool } from "@cnx/ui";
import { dataToPanel } from "@cnx/state";
import { INFO_TITLE, MoranBadge } from "../trekker/badges";
import type { Arranged } from "./arrange";
import { DISTINCT_RAMPS } from "./genepanels";
import type { LinkedSession } from "./session";
import { samePanel } from "./space";
import type { PanelRef } from "./space";

/** The labels of the axes of a clone panel: the two titles, and where each band of the expansion layout lies on the panel now. */
function CloneAxes({ session, pref, width, height }: { session: LinkedSession; pref: PanelRef; width: number; height: number }): VNode | null {
  const sp = session.spaceOf(pref);
  const cam = session.cameraOf(pref);
  if (sp === undefined || sp.axes === undefined || cam === undefined || cam.kind !== "2d") return null;
  const axes = sp.axes;
  return (
    <>
      <span class="cnx-lk-axis cnx-lk-axis-x">{axes.xlab}</span>
      <span class="cnx-lk-axis cnx-lk-axis-y">{axes.ylab}</span>
      {axes.bands.map((b) => {
        const [, py] = dataToPanel(cam, sp.data.bounds, { width, height }, sp.yDown, 0, b.y);
        return py < 0 || py > height ? null : (
          <span key={b.label} class="cnx-lk-band" style={{ top: `${py}px` }}>
            {b.label}
          </span>
        );
      })}
    </>
  );
}

/** The tools of one panel, in the order of the old Viewer: select, pan, rotate; zoom; the selection; reset. */
function Tools({ session, pref }: { session: LinkedSession; pref: PanelRef }): VNode {
  const flat = session.cameraOf(pref)?.kind === "2d";
  const tool = session.tool.value;
  const selected = session.state.value.selection !== null;
  const tools: PaneTool[] = [
    { icon: "vector-square", label: "Box select", pressed: tool === "box", hidden: !flat, onClick: () => (session.tool.value = "box") },
    { icon: "draw-polygon", label: "Lasso select", pressed: tool === "lasso", hidden: !flat, onClick: () => (session.tool.value = "lasso") },
    { icon: "up-down-left-right", label: "Pan · or shift-drag", pressed: flat ? tool === "pan" : false, onClick: () => (session.tool.value = "pan") },
    { icon: "cube", label: "Rotate · 3-D embedding", pressed: true, hidden: flat, onClick: () => (session.tool.value = "rotate") },
    { icon: "search-plus", label: "Zoom in", onClick: () => session.zoom(pref, 1.5) },
    { icon: "search-minus", label: "Zoom out", onClick: () => session.zoom(pref, 1 / 1.5) },
    { icon: "crop-simple", label: "Zoom this panel to the selection", hidden: !selected, onClick: () => session.focusSelection() },
    { icon: "home", label: "Reset view", onClick: () => session.resetView(pref) },
    { icon: "eraser", label: "Clear selection", hidden: !selected, onClick: () => session.clearSelection() },
  ];
  return <PaneBar tools={tools} label={`${session.titleOf(pref)} tools`} />;
}

/** The heads and the tools of the panels that are in view. */
export function Panes({ session, layout, refs }: { session: LinkedSession; layout: Arranged; refs: readonly PanelRef[] }): VNode {
  const enlarged = session.enlarged.value;
  const colours = session.genePanels;
  return (
    <>
      {layout.boxes.map((b) => {
        const pref = refs[b.index];
        if (pref === undefined || !b.visible) return null;
        const sp = session.spaceOf(pref);
        const big = enlarged !== null && samePanel(enlarged, pref);
        const ramp = pref.gene !== undefined && colours.scale.value === "distinct" ? DISTINCT_RAMPS[Math.max(0, colours.genes.value.indexOf(pref.gene)) % DISTINCT_RAMPS.length] : undefined;
        const { x, y, width, height } = b.rect;
        return (
          <div key={`${pref.kind}:${pref.id}:${pref.gene ?? ""}`} class="cnx-lk-pane" data-thumb={b.thumb ? "true" : "false"} style={{ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` }}>
            <div class="cnx-lk-pane-head">
              <span class="cnx-lk-pane-title">{session.titleOf(pref)}</span>
              {sp !== undefined && <span class="cnx-lk-pane-count"> · {sp.data.n.toLocaleString("en-US")} cells</span>}
              {ramp !== undefined && <span class="cnx-lk-pane-scale" style={{ background: `linear-gradient(to right, ${ramp.join(", ")})` }} aria-hidden="true" />}
              {!b.thumb && pref.kind === "trekker" && (
                <button
                  type="button"
                  class="cnx-lk-pane-enlarge cnx-panel-info-inline"
                  title={INFO_TITLE}
                  aria-label="Trekker coordinate source, QC and Moran's I"
                  onClick={() => {
                    session.insights.inspector.openTab("qc");
                    document.querySelector(".cnx-insights")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
                  }}
                >
                  <Icon name="circle-info" />
                </button>
              )}
              {!b.thumb && refs.length > 1 && (
                <button type="button" class="cnx-lk-pane-enlarge" aria-pressed={big} title={big ? "Restore" : "Enlarge"} onClick={() => session.enlarge(big ? null : pref)}>
                  <Icon name={big ? "rotate-left" : "expand"} />
                  {big ? "Restore" : "Enlarge"}
                </button>
              )}
            </div>
            {!b.thumb && pref.kind === "trekker" && session.trekker.moran.value !== null && <MoranBadge moran={session.trekker.moran.value} where="Trekker" left={8} top={height - 8} />}
            {!b.thumb && <Tools session={session} pref={pref} />}
            {!b.thumb && <CloneAxes session={session} pref={pref} width={width} height={height} />}
          </div>
        );
      })}
    </>
  );
}
