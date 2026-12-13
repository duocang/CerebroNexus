// The Projection page (PRJ-001 to PRJ-003, PRJ-103 to PRJ-105, PRJ-121 to
// PRJ-124, PRJ-131, PRJ-132): a projection coloured by a grouping column, with
// its controls from the manifest, a tool bar, and a selection that other pages
// and R can read.
import { useEffect, useRef, useState } from "preact/hooks";
import { createPicker } from "@cnx/interact";
import { browserPickWorker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { CellCardView } from "./cardview";
import { downloadPng } from "./exportpng";
import { Filters } from "./filters";
import { TableView } from "./tableview";
import { Drawer, Legend, PageHeader, PaneBar, readTokens, Section, Select, SelectionStatus, SettingsButton, ShareButton, ShareDialog, Slider, THEME_EVENT } from "@cnx/ui";
import type { PaneTool } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { ProjectionSession } from "./session";
import { spaceOptions } from "./trajectoryspace";
import type { Tool } from "./session";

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
/** The text of the old page's Info dialog, without the line about confidence ellipses (this page does not draw them). */
function ProjectionInfo() {
  return (
    <>
      <p>Interactive projection of cells into 2-dimensional space based on their expression profile.</p>
      <ul>
        <li>Both tSNE and UMAP are frequently used algorithms for dimensional reduction in single cell transcriptomics. While they generally allow to make similar conclusions, some differences exist between the two (please refer to Google and/or literature, such as Becht E. et al., Dimensionality reduction for visualizing single-cell data using UMAP. Nature Biotechnology, 2018, 37, 38-44).</li>
        <li>Cells can be coloured by the sample they came from, the cluster they were assigned, the number of transcripts or expressed genes, percentage of mitochondrial and ribosomal gene expression, an apoptotic score (calculated based on the expression of few marker genes; more info in the 'Sample info' tab on the left), or cell cycle status (determined using the Seurat and Cyclone method).</li>
        <li>Samples and clusters can be removed from the plot individually to highlight a contrast of interest.</li>
        <li>Point size, point opacity, and the percentage of displayed cells can be changed in Settings.</li>
      </ul>
      <p>The plot is interactive (drag and zoom) but depending on the computer of the user and the number of cells displayed it can become very slow.</p>
    </>
  );
}

export function ProjectionPage({ shell, dataset, bridge, report }: PageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const [settings, setSettings] = useState(false);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    const box = frame.current;
    if (el === null || box === null) return;
    let renderer: Renderer;
    try {
      renderer = createRenderer(el);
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
    };
    void dataset.manifest().then(async (m) => {
      if (!live) return;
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

  // tell the statistics pages what is selected (spec 9.1); the bridge waits and sends the newest
  const selection = state?.selection ?? null;
  const colors = panel?.colorBy.kind === "meta" ? session?.group(panel.colorBy.column)?.colors : undefined;
  useEffect(() => {
    if (bridge === null || session === null || state === undefined) return;
    bridge.publishView({
      page: "projection",
      fingerprint: dataset.fingerprint,
      selection,
      palette: { ...Object.fromEntries(Object.entries(chosen).map(([k, v]) => [k, [...v]])), ...(panel?.colorBy.kind === "meta" && colors !== undefined ? { [panel.colorBy.column]: colors } : {}) },
    });
  }, [bridge, session, selection, colors, chosen]);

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
        actions={
          session !== null && (
            <>
              <ShareButton onClick={() => setSharing(true)} />
              <SettingsButton open={settings} onClick={() => setSettings(true)} />
            </>
          )
        }
      />
      <ShareDialog open={sharing} onClose={() => setSharing(false)} onPng={png} />
      <div class="cnx-controls">
        {session !== null && state !== undefined && panel !== undefined && (
          <>
            <Select
              label="Projection"
              value={panel.space.id}
              options={spaceOptions(session.choices, false)}
              onChange={(id) => void session.setProjection(id)}
            />
            <Select
              label="Colour by"
              value={panel.colorBy.kind === "meta" ? panel.colorBy.column : null}
              options={session.groups.map((g) => ({ value: g, label: g }))}
              onChange={(g) => void session.setColumn(g)}
            />
          </>
        )}
      </div>
      {session !== null && state !== undefined && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <Section title="Appearance" info="How the cells are drawn: the size of a point and how see-through it is. Both are part of the view, so a saved or shared view keeps them.">
            <Slider
              label="Point size"
              min={1}
              max={20}
              step={0.5}
              value={session.pointSize.value}
              onChange={(v) => session.setAppearance({ pointSize: v / session.base.pointSize })}
            />
            <Slider label="Point opacity" min={0.1} max={1} step={0.05} value={state.appearance.opacity} onChange={(v) => session.setAppearance({ opacity: v })} />
          </Section>
          <Section title="Data" info="How many of the cells are drawn. A smaller share draws faster; the same cells are drawn every time, and the counts of the legend follow what is drawn.">
            <Slider label="Show % of cells" min={10} max={100} step={10} value={state.appearance.pct} onChange={(v) => session.setAppearance({ pct: v })} />
          </Section>
          <Filters session={session} />
        </Drawer>
      )}
      {session !== null && state !== undefined && (
        <>
          <SelectionStatus
            count={selection === null ? 0 : session.selected.value}
            total={session.shown.value}
            onFocus={() => session.focusSelection()}
            focusDisabled={threeD}
            onClear={() => session.clearSelection()}
          >
            <button type="button" aria-pressed={session.table.open.value} onClick={() => (session.table.open.value ? session.table.hide() : void session.table.show())}>
              Table
            </button>
          </SelectionStatus>
          <p class="cnx-status" role="status">
            {session.shown.value === session.n ? "" : `showing ${session.shown.value.toLocaleString("en-US")} of ${session.n.toLocaleString("en-US")} cells`}
          </p>
        </>
      )}
      {session !== null && session.legend.value.length > 0 && panel?.colorBy.kind === "meta" && (
        <div class="cnx-legend-row">
          <Legend title={panel.colorBy.column} items={session.legend.value} onToggle={(i) => session.toggleLevel(i)} onIsolate={(i) => session.isolateLevel(i)} />
        </div>
      )}
      <div class="cnx-canvas-frame" ref={frame}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => session?.card.leave()} />
        <svg class="cnx-overlay" aria-hidden="true">
          {drag?.kind === "lasso" && <polygon points={drag.points.join(",")} />}
          {rubber !== null && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} />}
        </svg>
        {paneTools !== null && <PaneBar tools={paneTools} />}
        {session !== null && selection !== null && session.composition.value.length > 0 && (
          <div class="cnx-composition" aria-label="Selection composition">
            <h4>
              {session.selected.value.toLocaleString("en-US")} / {session.shown.value.toLocaleString("en-US")}
            </h4>
            <ul>
              {session.composition.value.map((r) => (
                <li key={r.label}>
                  <span class="cnx-dot" style={{ background: r.color }} aria-hidden="true" />
                  <span class="cnx-legend-label">{r.label}</span>
                  <span>{r.count.toLocaleString("en-US")}</span>
                  <span class="cnx-percent">{r.percent.toFixed(1)}%</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {session !== null && <CellCardView session={session} frame={frame.current} />}
        {status === "loading" && <p class="cnx-loading">Loading…</p>}
        {(failure ?? session?.error.value) !== null && (failure ?? session?.error.value) !== undefined && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {failure ?? session?.error.value}
          </p>
        )}
      </div>
      {session !== null && <TableView session={session} bridge={bridge} />}
    </section>
  );
}
