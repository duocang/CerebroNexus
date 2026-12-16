// The head and the tools of each panel of the Linked views page, drawn over the one canvas (C-15, C-16, LV-12, LV-20): the
// title with the cells it has, the Enlarge / Restore button, the bar of tools that comes up when the pointer is on the panel,
// and the names of the axes of a clone panel.
import type { VNode } from "preact";
import { Icon, PaneBar, PaneHead } from "@cnx/ui";
import type { PaneTool } from "@cnx/ui";
import { useMemo } from "preact/hooks";
import { levelMiddles } from "../spatial/hulls";
import { dataToPanel } from "@cnx/state";
import { INFO_TITLE, MoranBadge } from "../trekker/badges";
import { badgeAnchor } from "./arrange";
import type { Arranged } from "./arrange";
import { DISTINCT_RAMPS } from "./genepanels";
import type { LinkedSession } from "./session";
import { samePanel, panelKey } from "./space";
import type { PanelRef } from "./space";

/** The labels of the axes of a clone panel: the two titles, and where each band of the expansion layout lies on the panel now. */
function GroupNames({ session, pref, width, height }: { session: LinkedSession; pref: PanelRef; width: number; height: number }): VNode | null {
  const sp = session.spaceOf(pref);
  const cam = session.cameraOf(pref);
  const column = session.categoryColumn();
  const group = column === null ? undefined : session.group(column);
  const split = session.split.group.value;
  const shown = session.drawn?.shown;
  const centres = useMemo(() => {
    if (!sp || !group || !shown || cam?.kind !== "2d") return [];
    const { rows, xy, bounds } = sp.data;
    const points = new Float32Array(rows.length * 2);
    const codes = new Uint32Array(rows.length);
    let n = 0;
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]!;
      if (!shown[row] || (pref.level !== undefined && split?.column.codes[row] !== pref.level)) continue;
      const code = group.column.codes[row]!;
      if (code >= group.levels.length) continue;
      points[n * 2] = xy[i * 2]!;
      points[n * 2 + 1] = xy[i * 2 + 1]!;
      codes[n++] = code;
    }
    return levelMiddles(points.subarray(0, n * 2), codes, group.levels.length, bounds);
  }, [sp, group, shown, split, pref.level, cam?.kind]);
  if (!sp || !group || cam?.kind !== "2d") return null;
  return <>{centres.map((m) => {
    const [x, y] = dataToPanel(cam, sp.data.bounds, { width, height }, sp.yDown, m.x, m.y);
    return <span key={m.level} class="cnx-group-label" style={{ left: x, top: y }}>{group.levels[m.level]}</span>;
  })}</>;
}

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
export function Panes({ session, layout, refs, onPng }: { onPng?: (ref: PanelRef) => void; session: LinkedSession; layout: Arranged; refs: readonly PanelRef[] }): VNode {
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
        const anchor = pref.kind === "trekker" && !b.thumb ? badgeAnchor(b.rect, session.size.height) : null;
        return (
          <div key={panelKey(pref)} class="cnx-lk-pane" data-hot={session.hotPanel.value === panelKey(pref)} data-thumb={b.thumb ? "true" : "false"} style={{ left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` }}>
            <div class="cnx-lk-pane-head">
              <PaneHead class="cnx-lk-pane-title" title={session.titleOf(pref)}
                {...(sp && pref.level === undefined ? { count: sp.data.n } : {})}
                {...(ramp ? { ramp } : {})}
                badge={b.thumb ? null : ({ projection: "Projection", section: "Spatial", clonal: "Clonal", trekker: "Trekker", network: "Network", trajectory: "Trajectory" })[pref.kind]}
              />
              {!b.thumb && onPng && <button type="button" class="cnx-lk-save" title="Save this panel as a PNG file" onClick={() => onPng(pref)}>PNG</button>}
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
            {anchor !== null && session.trekker.moran.value !== null && <MoranBadge moran={session.trekker.moran.value} where="Trekker" left={8} top={anchor} />}
            {!b.thumb && session.labels.value && <GroupNames session={session} pref={pref} width={width} height={height} />}
            {!b.thumb && <Tools session={session} pref={pref} />}
            {!b.thumb && <CloneAxes session={session} pref={pref} width={width} height={height} />}
          </div>
        );
      })}
    </>
  );
}
