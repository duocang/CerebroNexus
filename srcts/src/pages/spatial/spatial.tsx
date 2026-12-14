// The Spatial page (SPT-001 to SPT-008, SPT-012, SPT-019, SPT-021 to SPT-025):
// the cells of one section, or a grid of sections, on their tissue pictures,
// with the selection, filters and table of the Projection page.
import { offerAllPanels } from "../shell/panelpref";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { browserPickWorker, createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { Drawer, Legend, PageHeader, PaneBar, PointSize, readTokens, Section, Select, SelectionStatus, SettingsButton, ShareButton, ShareDialog, Slider, THEME_EVENT } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { CellCardView } from "../projection/cardview";
import { Filters } from "../projection/filters";
import { SelectedCellsPlot } from "../projection/selectedplotview";
import { TableView } from "../projection/tableview";
import type { Tool } from "../projection/session";
import { SpatialSession } from "./session";
import { Alignment, BackgroundChoices } from "./alignment";
import { Overlays } from "./overlaycontrols";
import { GeneOverlay, GenePanel, ModeSelect } from "./genecontrols";
import { GroupLabels, LayoutControls, Marks, PanelBar, PanelTitles, ScopeControls, SectionPreview } from "./spatialcontrols";
import { downloadPanelPng } from "./spatialpng";
import { SectionThumbs } from "./thumbs";
import { PicturePanels } from "./tilepanel";
import type { PictureHost } from "./tilepanel";

const CLICK_SLOP = 3;
const TOOL_LABEL: Record<Tool, string> = { lasso: "Lasso select", box: "Box select", pan: "Pan · or shift-drag", rotate: "Rotate" };
const TOOL_ICON: Record<Tool, string> = { lasso: "draw-polygon", box: "vector-square", pan: "up-down-left-right", rotate: "cube" };
const PAGE_SUBTITLE = "Explore spatial organization, expression, and tissue context.";
/** The text of the Info dialog of the old page (the same as the Projection page's, for the two-dimensional embeddings). */
function SpatialInfo() {
  return (
    <>
      <p>Interactive view of cells at their positions in a tissue section, or of several sections side by side, with the embedding of the cells beside them if you like.</p>
      <ul>
        <li>Cells can be coloured by the sample they came from, the cluster they were assigned, a cell type or any other group, or by the expression of a gene, or of three genes at once.</li>
        <li>A group can be hidden or isolated from the legend; a filter in Settings keeps only some of its levels.</li>
        <li>Point size, point opacity, and the percentage of displayed cells can be changed in Settings.</li>
      </ul>
      <p>The plot is interactive (drag and zoom) but depending on the computer of the user and the number of cells displayed it can become very slow.</p>
    </>
  );
}
const COLUMN_OPTIONS = [{ value: "auto", label: "Auto" }, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: String(n), label: String(n) }))];

interface Drag {
  kind: "lasso" | "box" | "pan";
  /** The panel the press began in, and the origin of that panel on the canvas. */
  id: string;
  ox: number;
  oy: number;
  /** Points of a lasso, in pixels of the panel. */
  points: number[];
  x: number;
  y: number;
}

export function SpatialPage({ shell, dataset, bridge, report }: PageProps): VNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<SpatialSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [settings, setSettings] = useState(false);
  const [sharing, setSharing] = useState(false);
  const drawing = useRef<Renderer | null>(null);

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
    drawing.current = renderer;
    const picker: Picker = createPicker(browserPickWorker() as unknown as Parameters<typeof createPicker>[0]);
    let live = true;
    let made: SpatialSession | null = null;
    const fit = (): void => {
      const r = box.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      renderer.resize(w, h, window.devicePixelRatio || 1);
      made?.resize({ width: w, height: h });
    };
    void dataset.manifest().then(async (m) => {
      if (!live) return;
      made = new SpatialSession(dataset, m, renderer, picker, readTokens(), bridge);
      made.showAll.value = shell.prefs.showAllPanels.value;
      made.usePalette(shell.palette.value);
      fit();
      setSession(made);
      report(made.report());
      await made.open();
    });
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    const retheme = (): void => made?.setTokens(readTokens());
    document.addEventListener(THEME_EVENT, retheme);
    return () => {
      live = false;
      document.removeEventListener(THEME_EVENT, retheme);
      watch.disconnect();
      made?.dispose();
      report(null);
      picker.close();
      drawing.current = null;
      renderer.dispose();
      setSession(null);
    };
  }, [dataset]);

  const thumbs = useMemo(
    () =>
      session === null
        ? null
        : new SectionThumbs(
            (id) => session.baseOf(id),
            () => session.tokens.pointNone,
            () => {
              const by = session.state.peek().panels[0]?.colorBy;
              return by !== undefined && by.kind === "meta" ? session.groupData.get(by.column) : undefined;
            },
          ),
    [session],
  );
  const host = useMemo<PictureHost | null>(
    () =>
      session === null
        ? null
        : {
            state: session.state,
            tiles: session.tiles,
            commit: (next) => {
              session.state.value = next;
              session.push();
            },
            panelIndex: (id) => session.index(id.startsWith("sec:") ? id.slice(4) : id),
            outlines: {
              has: (id) => {
                const sec = session.pointer.dataOf(id.startsWith("sec:") ? id.slice(4) : id);
                return sec !== undefined && session.outlines.has(sec);
              },
              mode: () => session.outlines.mode.value,
              cycle: () => void session.outlines.cycle(),
              notice: () => session.outlines.notice.value,
            },
          },
    [session],
  );
  const savePng = (key: string): void => {
    const el = canvas.current;
    const r = drawing.current;
    if (session === null || el === null || r === null) return;
    // the overviews are left off the canvas while the picture is taken, and come back with the next draw
    void downloadPanelPng(session, key, el, () => void r.flush(), window.devicePixelRatio || 1, () => session.tiles.forExport()).finally(() => {
      session.tiles.afterExport();
      session.push();
    });
  };

  const every = shell.prefs.showAllPanels.value;
  useEffect(() => {
    if (session !== null && session.showAll.value !== every) session.setShowAll(every);
  }, [session, every]);
  const chosen = shell.palette.value;
  useEffect(() => session?.usePalette(chosen), [session, chosen]);

  const state = session?.state.value;
  const status = session?.status.value;
  const selection = state?.selection ?? null;
  const colorBy = state?.panels[0]?.colorBy;
  const split = session?.scope.splitColumn.value;
  const column = split ? session?.scope.group(split) : undefined;
  const groups = column && colorBy?.kind === "meta" && colorBy.column !== split
    ? { title: column.name, items: column.levels.map((label, i) => ({ label, color: column.colors[i]! })) }
    : undefined;
  const colors = colorBy?.kind === "meta" ? session?.group(colorBy.column)?.colors : undefined;
  useEffect(() => {
    if (bridge === null || session === null || state === undefined) return;
    bridge.publishView({
      page: "spatial",
      fingerprint: dataset.fingerprint,
      selection,
      palette: { ...Object.fromEntries(Object.entries(chosen).map(([k, v]) => [k, [...v]])), ...(colorBy?.kind === "meta" && colors !== undefined ? { [colorBy.column]: colors } : {}) },
    });
  }, [bridge, session, selection, colors, chosen]);

  const at = (e: PointerEvent): [number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const down = (e: PointerEvent): void => {
    if (session === null) return;
    const [cx, cy] = at(e);
    const p = session.panelAt(cx, cy);
    if (p === null) return;
    session.focus.value = p.id;
    let kind: Drag["kind"] | null = null;
    if (e.button === 1 || e.shiftKey) kind = "pan";
    else if (e.button === 0) kind = session.tool.value === "rotate" ? "pan" : (session.tool.value as Drag["kind"]);
    if (kind === null) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d: Drag = { kind, id: p.id, ox: cx - p.x, oy: cy - p.y, points: [p.x, p.y], x: p.x, y: p.y };
    dragRef.current = d;
    setDrag(d);
  };
  const move = (e: PointerEvent): void => {
    const d = dragRef.current;
    if (session === null) return;
    const [cx, cy] = at(e);
    if (d === null) {
      void session.hoverAt(cx, cy);
      return;
    }
    const x = cx - d.ox;
    const y = cy - d.oy;
    if (d.kind === "pan") {
      session.panPixels(d.id, x - d.x, y - d.y);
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
    const [cx, cy] = at(e);
    const x = cx - d.ox;
    const y = cy - d.oy;
    const [x0, y0] = d.points as [number, number];
    const still = Math.hypot(x - x0, y - y0) < CLICK_SLOP;
    if (d.kind === "lasso" && d.points.length >= 6) void session.lasso(d.id, Float32Array.from(d.points));
    else if (d.kind === "box" && Math.abs(x - x0) > 1 && Math.abs(y - y0) > 1) void session.box(d.id, { x0: Math.min(x0, x), y0: Math.min(y0, y), x1: Math.max(x0, x), y1: Math.max(y0, y) });
    else if (still) void session.clickAt(cx, cy);
  };
  /** The wheel scrolls a grid that is taller than the canvas. */
  const wheel = (e: WheelEvent): void => {
    if (session === null) return;
    const layout = session.layout();
    const room = layout.contentHeight - (frame.current?.clientHeight ?? 0);
    if (room <= 0) return;
    e.preventDefault();
    session.scroll(Math.min(room, Math.max(0, session.scrollTop + e.deltaY)));
  };
  useEffect(() => {
    const el = canvas.current;
    if (el === null) return;
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const layout = session?.layout();
  const ids = session?.chosen.value ?? [];
  const rubber = drag?.kind === "box" ? { x: drag.ox + Math.min(drag.points[0] as number, drag.x), y: drag.oy + Math.min(drag.points[1] as number, drag.y), w: Math.abs(drag.x - (drag.points[0] as number)), h: Math.abs(drag.y - (drag.points[1] as number)) } : null;
  const lasso = drag?.kind === "lasso" ? drag.points.map((v, i) => v + (i % 2 === 0 ? drag.ox : drag.oy)).join(",") : null;
  const tools: Tool[] = ["lasso", "box", "pan"];
  const paneTools =
    session === null
      ? null
      : [
          ...tools.map((t) => ({ icon: TOOL_ICON[t], label: TOOL_LABEL[t], pressed: session.tool.value === t, onClick: () => (session.tool.value = t) })),
          { icon: "search-plus", label: "Zoom in", onClick: () => session.zoom(session.focusId(), 1.5) },
          { icon: "search-minus", label: "Zoom out", onClick: () => session.zoom(session.focusId(), 1 / 1.5) },
          { icon: "crop-simple", label: "Zoom this panel to the selection", hidden: selection === null, onClick: () => session.focusSelection(session.focusId()) },
          { icon: "rotate-left", label: "Reset view", onClick: () => session.resetView(session.focusId()) },
          { icon: "eraser", label: "Clear selection", hidden: selection === null, onClick: () => session.clearSelection() },
          { icon: "download", label: "Download PNG", onClick: () => savePng(session.focusId()) },
        ];

  return (
    <section class="cnx-projection cnx-spatial" data-status={status ?? "loading"}>
      <PageHeader
        title="Spatial"
        subtitle={PAGE_SUBTITLE}
        info={{ title: "Dimensional reduction", body: <SpatialInfo /> }}
        actions={
          session !== null && (
            <>
              <ShareButton onClick={() => setSharing(true)} />
              <SettingsButton open={settings} onClick={() => setSettings(true)} />
            </>
          )
        }
      />
      <ShareDialog open={sharing} onClose={() => setSharing(false)} onPng={() => savePng(session?.focusId() ?? "")} />
      <div class="cnx-controls">
        {session !== null && state !== undefined && (
          <>
            {session.sections.length > 1 && thumbs !== null && <SectionPreview session={session} thumbs={thumbs} />}
            <ScopeControls session={session} />
            <ModeSelect session={session} />
            {session.genes.mode.value === "groups" && (
              <Select label="Colour by" value={colorBy?.kind === "meta" ? colorBy.column : null} options={session.groups.map((g) => ({ value: g, label: g }))} onChange={(g) => void session.setColumn(g)} />
            )}
            <LayoutControls session={session} />
            {ids.length > 1 && (
              <>
                <Select label="Columns" value={String(session.columns.value)} options={COLUMN_OPTIONS} onChange={(v) => session.setColumns(v === "auto" ? "auto" : Number(v))} />
                <label class="cnx-check" title="Zoom and pan every section together">
                  <input type="checkbox" checked={session.sync.value} onChange={(e) => session.setSync((e.currentTarget as HTMLInputElement).checked)} /> Sync zoom
                </label>
              </>
            )}
            <BackgroundChoices session={session} />
          </>
        )}
      </div>
      {session !== null && state !== undefined && <GenePanel session={session} />}
      {session !== null && state !== undefined && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <Section title="Appearance" info="Point size: Controls how large the observations should be. Point opacity: Controls the transparency of the observations. These are the Spatial page's own settings, and apply across the whole tab.">
            <PointSize
              auto={{
                on: session.decor.autoSize.value,
                onChange: (on) => {
                  session.decor.autoSize.value = on;
                  session.push();
                },
              }}
              min={0.25}
              max={4}
              step={0.25}
              value={state.appearance.pointSize}
              onChange={(v) => session.setAppearance({ pointSize: v })}
            />
            <Slider label="Point opacity" min={0.1} max={1} step={0.05} value={session.looks.shown()} onChange={(v) => session.setAppearance({ opacity: v })} />
          </Section>
          <Section title="Data" info="Show % of cells: Randomly subsamples cells or spots after the active Sample, FOV / section, ROI, and group filters. The same cells are drawn every time, and the counts of the legend follow what is drawn.">
            <Slider label="Show % of cells" min={10} max={100} step={5} value={state.appearance.pct} onChange={(v) => session.setAppearance({ pct: v })} />
            {session.genes.mode.value === "gene" && (
              <label class="cnx-check">
                <input type="checkbox" checked={session.genes.topFirst.value} onChange={(e) => session.genes.setTopFirst(e.currentTarget.checked)} /> Highest expression on top
              </label>
            )}
            {offerAllPanels(shell) && (<label class="cnx-check">
              <input type="checkbox" checked={every} onChange={(e) => (shell.prefs.showAllPanels.value = (e.currentTarget as HTMLInputElement).checked)} /> Show all panels, even without graphics hardware
            </label>)}
          </Section>
          <Marks session={session} />
          <Alignment session={session} />
          <Overlays session={session} />
          <Filters session={session} infoTitle="Group filters for projection" info="Choose the group levels to display. Cells must pass every grouping filter to appear in the projection." />
        </Drawer>
      )}
      {session !== null && state !== undefined && (
        <>
          <SelectionStatus
            count={selection === null ? 0 : session.selected.value}
            total={session.shown.value}
            onFocus={() => session.focusSelection(session.focusId())}
            onClear={() => session.clearSelection()}
          >
            <button type="button" aria-pressed={session.table.open.value} onClick={() => (session.table.open.value ? session.table.hide() : void session.table.show())}>
              Table
            </button>
          </SelectionStatus>
          <p class="cnx-status" role="status">
            {[session.notice.value, session.tiles.notice.value].filter((t) => t !== null).join(" ")}
            {session.tiles.notice.value !== null && session.tiles.stats().errors > 0 && (
              <button type="button" onClick={() => void session.tiles.retry()}>
                Retry
              </button>
            )}
          </p>
        </>
      )}
      {session !== null && session.legend.value.length > 0 && colorBy?.kind === "meta" && (
        <div class="cnx-legend-row">
          <Legend groups={groups} title={colorBy.column} items={session.legend.value} onToggle={(i) => session.toggleLevel(i)} onIsolate={(i) => session.isolateLevel(i)} />
        </div>
      )}
      <div class="cnx-canvas-frame" ref={frame}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => {
            session?.card.leave();
            session?.tiles.pointer(null, 0, 0);
          }} />
        <svg class="cnx-overlay" aria-hidden="true">
          {lasso !== null && <polygon points={lasso} />}
          {rubber !== null && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} />}
        </svg>
        {session !== null && layout !== undefined && <PanelTitles session={session} />}
        {host !== null && <PicturePanels host={host} />}
        {session !== null && layout !== undefined && <GroupLabels session={session} />}
        {paneTools !== null && <PaneBar tools={paneTools} />}
        {session !== null && layout !== undefined && ids.length > 1 && <PanelBar session={session} onPng={savePng} />}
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
        {session !== null && <GeneOverlay session={session} />}
        {session !== null && <CellCardView session={session} frame={frame.current} />}
        {status === "loading" && <p class="cnx-loading">Loading…</p>}
        {(failure ?? session?.error.value) !== null && (failure ?? session?.error.value) !== undefined && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {failure ?? session?.error.value}
          </p>
        )}
      </div>
      {session !== null && <TableView session={session} bridge={bridge} />}
      {session !== null && <SelectedCellsPlot session={session} />}
    </section>
  );
}
