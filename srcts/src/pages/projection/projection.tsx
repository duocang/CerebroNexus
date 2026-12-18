// The Projection page (PRJ-001 to PRJ-003, PRJ-103 to PRJ-105, PRJ-121 to
// PRJ-124, PRJ-131, PRJ-132): a projection coloured by a grouping column, with
// its controls from the manifest, a tool bar, and a selection that other pages
// and R can read.
import { PointOverview } from "./pointoverview";
import { offerAllPanels } from "../shell/panelpref";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { createPicker } from "@cnx/interact";
import { browserPickWorker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { initialChoice, warmProjection } from "./data";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { CellCardView } from "./cardview";
import { downloadPng } from "./exportpng";
import { GroupFilters } from "./groupfilters";
import { GroupLabels } from "./grouplabels";
import { SelectedCellsTable } from "./selectedcells";
import { SelectedCellsPlot } from "./selectedplotview";
import { ProjectionSplitView } from "./splitview";
import type { Handoff, ProjectionSplit } from "./split";
import { CompositionCard, Drawer, Legend, PageHeader, PaneBar, PaneHead, readTokens, Section, Select, SelectionStatus, SettingsButton, ShareButton, ShareDialog, Slider, Switch, THEME_EVENT } from "@cnx/ui";
import type { PaneTool } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { LockedField, PanelShape } from "./panelshape";
import "./projection.css";
import { ProjectionSession } from "./session";
import { spaceOptions } from "./trajectoryspace";
import type { Tool } from "./session";
import { COLUMN_CHOICES } from "./split";

const APPEARANCE_TITLE = "Additional parameters for projection";
const APPEARANCE_INFO = [
  "The elements in this panel allow you to control what and how results are displayed across the whole tab.",
  "Point size: Controls how large the cells should be.",
  "Point opacity: Controls the transparency of the cells.",
  "Show % of cells: Using the slider, you can randomly remove a fraction of cells from the plot. This can be useful for large data sets and/or computers with limited resources.",
].join("\n\n");

/** The choice of Split by that leaves the split. */
const NO_SPLIT = "none";

/** A press that moved less than this many pixels is a click. */
const CLICK_SLOP = 3;

interface Drag {
  kind: "lasso" | "box" | "pan" | "rotate";
  points: number[];
  x: number;
  y: number;
}

const TOOL_LABEL: Record<Tool, string> = { lasso: "Lasso select", box: "Box select", pan: "Pan · or shift-drag", rotate: "Rotate · 3-D embedding" };
const TOOL_ICON: Record<Tool, string> = { lasso: "draw-polygon", box: "vector-square", pan: "up-down-left-right", rotate: "cube" };

const PAGE_SUBTITLE = "Explore cells in dimensional-reduction space and colour them by registered groups.";
const INFO_TITLE = "Dimensional reduction";
function ProjectionInfo() {
  return (
    <>
      <p>Each point represents a cell. Choose a projection to see how cells are arranged in two or three dimensions. Different projections, such as UMAP and t-SNE, can place the same cells in different neighbourhoods.</p>
      <ul>
        <li>Use Colour by to choose a group available in this data set, such as sample or cluster. For a continuous colour scale, open Linked views and choose a numeric column if available.</li>
        <li>Click a group in the legend to hide it. Click it again to bring it back. Use Split by to compare groups in separate panels.</li>
        <li>In Settings, adjust point size and opacity. If dragging or zooming feels slow, lower Show % of cells. The legend counts reflect the points shown. Set it back to 100 to see all cells that pass your filters.</li>
      </ul>
    </>
  );
}

export function ProjectionPage({ shell, dataset, bridge, report, afterFirstFrame }: PageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const [settings, setSettings] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [width, setWidth] = useState(0);
  // Split by: the column the panels are made from, the split session while it is on, and what it opened from
  const [by, setBy] = useState<string | null>(null);
  const [split, setSplit] = useState<ProjectionSplit | null>(null);
  const handoff = useRef<Handoff | null>(null);

  // Begin canvas setup as soon as the ref is attached. During a switch
  // the default data reads are already in flight.
  useLayoutEffect(() => {
    const el = canvas.current;
    const box = frame.current;
    if (el === null || box === null) return;
    // Queue the normal reads before building the per-cell rank. Reads already
    // started by a dataset switch are coalesced by the store.
    void warmProjection(dataset).catch(() => undefined);
    let renderer: Renderer;
    try {
      let firstFrame = afterFirstFrame;
      renderer = createRenderer(el, firstFrame === undefined ? undefined : {
        raf: (draw) => requestAnimationFrame(() => {
          draw();
          if (firstFrame !== undefined && renderer.stats.panelDraws > 0) {
            requestAnimationFrame(firstFrame);
            firstFrame = undefined;
          }
        }),
      });
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
      return;
    }
    rendererRef.current = renderer;
    const picker: Picker = createPicker(browserPickWorker() as unknown as Parameters<typeof createPicker>[0]);
    let live = true;
    let made: ProjectionSession | null = null;
    const fit = (): void => {
      const r = box.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      renderer.resize(w, h, window.devicePixelRatio || 1);
      made?.resize({ width: w, height: h });
      setWidth(w);
    };
    void dataset.manifest().then(async (m) => {
      if (!live) return;
      if (m.projections.length !== 0 && renderer.preparePoints !== undefined) {
        const { projection, group } = initialChoice(m);
        const first = m.projections.find((p) => p.id === projection);
        if (first !== undefined) renderer.preparePoints(group === null ? "none" : "cat", first.dims === 3);
      }
      made = new ProjectionSession(dataset, m, renderer, picker, readTokens());
      made.usePalette(shell.palette.value);
      fit();
      setSession(made);
      report(made.report());
      await made.open();
    });
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    // a change of theme changes the variables the canvas reads
    const retheme = (): void => made?.setTokens(readTokens());
    document.addEventListener(THEME_EVENT, retheme);
    return () => {
      live = false;
      document.removeEventListener(THEME_EVENT, retheme);
      watch.disconnect();
      made?.dispose();
      report(null);
      picker.close();
      renderer.dispose();
      setSession(null);
    };
  }, [dataset]);

  // a colour changed on the Colour management page
  const chosen = shell.palette.value;
  useEffect(() => session?.usePalette(chosen), [session, chosen]);

  const state = session?.state.value;
  const status = session?.status.value;
  const panel = state?.panels[0];
  const threeD = panel?.camera.kind === "3d";
  // the name the panel and the selection line give the picture: the projection's own, as the drop-down lists it
  const projectionName = session === null || panel === undefined ? undefined : (spaceOptions(session.choices, false).find((o) => o.value === panel.space.id)?.label ?? panel.space.id);
  // what most of the selected cells are, for the line of the selection
  const topLevel = session?.composition.value.find((r) => r.label !== "Other");

  // the page that is on: the split panels while Split by is on, the single picture otherwise
  const act = split ?? session;
  const selection = state?.selection ?? null;
  const colour = split !== null ? split.column.value : panel?.colorBy.kind === "meta" ? panel.colorBy.column : null;
  const colors = colour === null ? undefined : act?.group(colour)?.colors;
  const viewSelection = act?.state.value.selection ?? null;

  // tell the statistics pages what is selected (spec 9.1); the bridge waits and sends the newest
  useEffect(() => {
    if (bridge === null || act === null || act === undefined) return;
    bridge.publishView({
      page: "projection",
      fingerprint: dataset.fingerprint,
      selection: viewSelection,
      palette: { ...Object.fromEntries(Object.entries(chosen).map(([k, v]) => [k, [...v]])), ...(colour !== null && colors !== undefined ? { [colour]: colors } : {}) },
    });
  }, [bridge, act, viewSelection, colors, chosen]);
  // the single picture tells the probe about itself again when the split is gone
  useEffect(() => {
    if (by === null && session !== null) report(session.report());
  }, [by, session]);

  // "Show all panels" is the Preferences' switch: the split follows it, and a split that opens starts from it
  const showAll = shell.prefs.showAllPanels.value;
  useEffect(() => {
    if (split !== null) void split.setEveryPanel(showAll);
  }, [split, showAll]);
  const flat = split !== null && offerAllPanels(shell);
  const square = split !== null ? split.square.value : (session?.look.square.value ?? false);
  const setSquare = (on: boolean): void => (split !== null ? split.setSquare(on) : session?.setLook({ square: on }));

  const chooseSplit = async (value: string): Promise<void> => {
    if (session === null) return;
    if (value === NO_SPLIT) {
      if (split !== null) {
        const back = split.handback();
        session.setLook({ border: split.border.value, square: split.square.value });
        await session.adopt(back);
      }
      setBy(null);
    } else if (by === null) {
      const p = session.state.value.panels[0];
      handoff.current = { projection: p?.space.id ?? "", column: p?.colorBy.kind === "meta" ? p.colorBy.column : null, by: value, state: session.state.value, everyPanel: shell.prefs.showAllPanels.value };
      setBy(value);
    } else {
      setBy(value);
      void split?.setBy(value);
    }
  };
  // the look the single picture had goes on to the panels
  const opened = (s: ProjectionSplit): void => {
    s.setBorder(session?.look.border.value ?? false);
    s.setSquare(session?.look.square.value ?? false);
  };

  const at = (e: PointerEvent): [number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const toolFor = (e: PointerEvent): Drag["kind"] | null => {
    if (session === null) return null;
    // the middle button and Shift always move the picture
    if (e.button === 1 || e.shiftKey) return "pan";
    if (e.button !== 0) return null;
    const t = session.tool.value;
    return threeD ? (t === "pan" ? "pan" : "rotate") : t === "rotate" ? "pan" : t;
  };
  const down = (e: PointerEvent): void => {
    const kind = toolFor(e);
    if (kind === null) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const [x, y] = at(e);
    const d: Drag = { kind, points: [x, y], x, y };
    dragRef.current = d;
    setDrag(d);
  };
  const move = (e: PointerEvent): void => {
    const d = dragRef.current;
    if (session === null) return;
    const [x, y] = at(e);
    if (d === null) {
      if (shell.prefs.tooltips.value) void session.hoverAt(x, y);
      return;
    }
    if (d.kind === "pan") {
      session.panPixels(x - d.x, y - d.y);
      d.x = x;
      d.y = y;
    } else if (d.kind === "rotate") {
      session.rotatePixels(x - d.x, y - d.y);
      d.x = x;
      d.y = y;
    } else if (d.kind === "lasso") {
      const px = d.points[d.points.length - 2] as number;
      const py = d.points[d.points.length - 1] as number;
      if (Math.hypot(x - px, y - py) >= 2) {
        d.points.push(x, y);
        setDrag({ ...d, points: [...d.points] });
      }
    } else {
      d.x = x;
      d.y = y;
      setDrag({ ...d });
    }
  };
  const up = (e: PointerEvent): void => {
    const d = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (d === null || session === null) return;
    const [x, y] = at(e);
    const [x0, y0] = d.points as [number, number];
    // a press that did not move is a click on a point (PRJ-112)
    const still = Math.hypot(x - x0, y - y0) < CLICK_SLOP;
    if (d.kind === "lasso" && d.points.length >= 6) void session.lasso(Float32Array.from(d.points));
    else if (d.kind === "box" && Math.abs(x - x0) > 1 && Math.abs(y - y0) > 1) void session.box({ x0: Math.min(x0, x), y0: Math.min(y0, y), x1: Math.max(x0, x), y1: Math.max(y0, y) });
    else if (still && d.kind !== "rotate") void session.clickAt(x, y);
  };

  const tools: Tool[] = threeD ? ["rotate", "pan"] : ["lasso", "box", "pan"];
  const png = (): void => {
    const el = canvas.current;
    const r = rendererRef.current;
    if (session !== null && el !== null && r !== null) void downloadPng(session, el, () => void r.flush(), window.devicePixelRatio || 1);
  };
  const paneTools: PaneTool[] | null =
    session === null
      ? null
      : [
          ...tools.map((t) => ({ icon: TOOL_ICON[t], label: TOOL_LABEL[t], pressed: session.tool.value === t || (threeD && t === "rotate" && session.tool.value !== "pan"), onClick: () => (session.tool.value = t) })),
          { icon: "search-plus", label: "Zoom in", onClick: () => session.zoom(1.5) },
          { icon: "search-minus", label: "Zoom out", onClick: () => session.zoom(1 / 1.5) },
          { icon: "crop-simple", label: "Zoom this panel to the selection", hidden: selection === null || threeD, onClick: () => session.focusSelection() },
          { icon: "rotate-left", label: "Reset view", onClick: () => session.resetView() },
          { icon: "eraser", label: "Clear selection", hidden: selection === null, onClick: () => session.clearSelection() },
          { icon: "download", label: "Download PNG", onClick: png },
        ];
  const rubber = drag?.kind === "box" ? { x: Math.min(drag.points[0] as number, drag.x), y: Math.min(drag.points[1] as number, drag.y), w: Math.abs(drag.x - (drag.points[0] as number)), h: Math.abs(drag.y - (drag.points[1] as number)) } : null;
  return (
    <section class="cnx-projection" data-status={status ?? "loading"}>
      <PageHeader
        title="Projection"
        subtitle={PAGE_SUBTITLE}
        info={{ title: INFO_TITLE, body: <ProjectionInfo /> }}
        actions={session !== null && <PanelShape square={square} onChange={setSquare} />}
      />
      <ShareDialog open={sharing} onClose={() => setSharing(false)} onPng={png} />
      <div class="cnx-controls cnx-toolbar">
        <div class="cnx-controls-primary">
          {session !== null &&
            state !== undefined &&
            panel !== undefined &&
            (() => {
              const projections = split !== null ? split.projections.map((p) => ({ value: p.id, label: p.name })) : spaceOptions(session.choices, false);
              const columns = session.groups.map((g) => ({ value: g, label: g }));
              const projection = split !== null ? split.projection.value : panel.space.id;
              return (
                <>
                  {projections.length === 1 ? <LockedField label="Projection" value={projections[0]?.label ?? ""} /> : <Select label="Projection" value={projection} options={projections} onChange={(id) => void (split ?? session).setProjection(id)} />}
                  {columns.length === 1 ? <LockedField label="Colour by" value={columns[0]?.label ?? ""} /> : <Select label="Colour by" value={colour} options={columns} onChange={(g) => void (split ?? session).setColumn(g)} />}
                  {(!threeD || by !== null) && columns.length > 0 && <Select label="Split by" value={by ?? NO_SPLIT} options={[{ value: NO_SPLIT, label: "None" }, ...columns]} onChange={(v) => void chooseSplit(v)} />}
                  {split !== null && (
                    <>
                      <Select label="Columns" value={String(split.columns.value)} options={COLUMN_CHOICES.map((c) => ({ value: String(c), label: c === "auto" ? "Auto" : String(c) }))} onChange={(v) => split.setColumns(v === "auto" ? "auto" : Number(v))} />
                      <Switch label="Sync zoom" checked={split.sync.value} onChange={(on) => split.setSync(on)} help="Zoom and pan every split panel together" />
                      {flat && (
                        <Switch
                          label="Show all panels"
                          checked={showAll}
                          onChange={(on) => (shell.prefs.showAllPanels.value = on)}
                          help="Without a GPU the split shows 2 panels at a time. On shows every one; it can be slow. The same switch is in Preferences."
                        />
                      )}
                    </>
                  )}
                </>
              );
            })()}
        </div>
        {session !== null && (
          <div class="cnx-toolbar-actions">
            <ShareButton onClick={() => setSharing(true)} />
            <SettingsButton open={settings} onClick={() => setSettings(true)} />
          </div>
        )}
        {session !== null && by === null && (
          <SelectionStatus
            count={selection === null ? 0 : session.selected.value}
            total={session.shown.value}
            {...(projectionName === undefined ? {} : { where: projectionName })}
            onFocus={() => session.focusSelection()}
            focusDisabled={threeD}
            onClear={() => session.clearSelection()}
          >
            {topLevel !== undefined && <span class="cnx-selection-profile">{`${topLevel.label} · ${Math.round(topLevel.percent)}%`}</span>}
          </SelectionStatus>
        )}
      </div>
      {session !== null && state !== undefined && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <Section title="Appearance" infoTitle={APPEARANCE_TITLE} info={APPEARANCE_INFO}>
            <Slider label="Point size" min={1} max={20} step={0.5} value={(split ?? session).pointSize.value} onChange={(v) => (split ?? session).setAppearance({ pointSize: v / (split ?? session).base.pointSize })} />
            <Slider label="Point opacity" min={0.1} max={1} step={0.05} value={(split ?? session).state.value.appearance.opacity} onChange={(v) => (split ?? session).setAppearance({ opacity: v })} />
            {split === null && <Switch label="Group labels" checked={session.look.labels.value} onChange={(on) => session.setLook({ labels: on })} />}
            <Switch label="Draw border around cells" checked={split !== null ? split.border.value : session.look.border.value} onChange={(on) => (split !== null ? split.setBorder(on) : session.setLook({ border: on }))} />
          </Section>
          <Section title="Data" info="How many of the cells are drawn. A smaller share draws faster; the same cells are drawn every time, and the counts of the legend follow what is drawn.">
            <Slider label="Show % of cells" min={10} max={100} step={10} value={(split ?? session).state.value.appearance.pct} onChange={(v) => (split ?? session).setAppearance({ pct: v })} />
          </Section>
          <GroupFilters session={split ?? session} />
        </Drawer>
      )}
      <div class={by === null ? "cnx-contents" : "cnx-stage-off"} data-stage="single">
        {session !== null && state !== undefined && (
          <p class="cnx-status" role="status">
            {session.shown.value === session.n ? "" : `showing ${session.shown.value.toLocaleString("en-US")} of ${session.n.toLocaleString("en-US")} cells`}
          </p>
        )}
        {session !== null && session.legend.value.length > 0 && panel?.colorBy.kind === "meta" && (
          <div class="cnx-legend-row">
            <Legend title={panel.colorBy.column} items={session.legend.value} onToggle={(i) => session.toggleLevel(i)} onIsolate={(i) => session.isolateLevel(i)} />
          </div>
        )}
        <div class="cnx-pane" data-square={square ? "" : undefined}>
          {projectionName !== undefined && <PaneHead title={projectionName} />}
          <div class="cnx-canvas-frame" ref={frame} data-square={square ? "" : undefined}>
            <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => session?.card.leave()} />
            <svg class="cnx-overlay" aria-hidden="true">
              {drag?.kind === "lasso" && <polygon points={drag.points.join(",")} />}
              {rubber !== null && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} />}
            </svg>
            {session !== null && <GroupLabels session={session} width={width} />}
            {paneTools !== null && <PaneBar tools={paneTools} />}
            {session !== null && selection !== null && session.composition.value.length > 0 && (
              <CompositionCard rows={session.composition.value} selected={session.selected.value} total={session.shown.value} column={session.compositionColumn ?? session.colorColumn()} />
            )}
            {session !== null && status === "ready" && panel?.camera.kind === "2d" && (
              <PointOverview space={session.spaceOf(panel.space.id)} camera={panel.camera} rect={session.viewport.value} drawn={session.drawn()} onMove={(camera) => session.recenter(camera)} />
            )}
            {session !== null && <CellCardView session={session} frame={frame.current} />}
            {status === "loading" && <p class="cnx-loading">Loading…</p>}
            {(failure ?? session?.error.value) !== null && (failure ?? session?.error.value) !== undefined && (
              <p class="cnx-error" role="alert">
                Unable to update this view: {failure ?? session?.error.value}
              </p>
            )}
          </div>
        </div>
        {session !== null && <SelectedCellsPlot session={session} />}
        {session !== null && <SelectedCellsTable session={session} bridge={bridge} />}
      </div>
      {by !== null && handoff.current !== null && <ProjectionSplitView page={{ shell, dataset, bridge, report }} handoff={handoff.current} onSession={setSplit} onOpen={opened} />}
    </section>
  );
}
