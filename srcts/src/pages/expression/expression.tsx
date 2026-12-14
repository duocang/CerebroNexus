// The Gene expression page (EXP-001 to EXP-025): a projection coloured by genes,
// with the cells filtered, selected and listed as on the Projection page, and the
// charts of what the genes do over the cells under the picture.
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { browserPickWorker, createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createRenderer, RAMPS } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { ColourBar, PaneHead, Switch, PageHeader, PaneBar, readTokens, SelectionStatus, SettingsButton, ShareButton, ShareDialog, THEME_EVENT } from "@cnx/ui";
import type { PaneTool } from "@cnx/ui";
import { CellCardView } from "../projection/cardview";
import type { Tool } from "../projection/session";
import { SelectedCellsTable } from "../projection/selectedcells";
import { offerAllPanels } from "../shell/panelpref";
import type { PageProps } from "../shell/shell";
import { ExpressionToolbar } from "./controls";
import { downloadExpressionPng } from "./exportpng";
import { DETAILS_TITLE, PAGE_SUBTITLE, PAGE_TITLE, PageInfo } from "./info";
import { ExpressionSettings } from "./settings";
import { ExpressionSession, RAMP } from "./session";
import { SummaryView } from "./summaryview";

/** A press that moved less than this many pixels is a click. */
const CLICK_SLOP = 3;

interface Drag {
  kind: "lasso" | "box" | "pan" | "rotate";
  points: number[];
  x: number;
  y: number;
}

const TOOL_LABEL: Record<Tool, string> = { lasso: "Lasso select", box: "Box select", pan: "Pan · or shift-drag", rotate: "Rotate · 3-D embedding" };


export function ExpressionPage({ shell, dataset, bridge, report }: PageProps): VNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<ExpressionSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [settings, setSettings] = useState(false);
  const [sharing, setSharing] = useState(false);
  const rendererRef = useRef<Renderer | null>(null);
  const dragRef = useRef<Drag | null>(null);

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
    let made: ExpressionSession | null = null;
    const fit = (): void => {
      const r = box.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      renderer.resize(w, h, window.devicePixelRatio || 1);
      made?.resize({ width: w, height: h });
    };
    void dataset.manifest().then(async (m) => {
      if (!live) return;
      made = new ExpressionSession(dataset, m, renderer, readTokens(), bridge, picker);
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
      renderer.dispose();
      setSession(null);
    };
  }, [dataset]);

  // a colour changed on the Colour management page
  const chosen = shell.palette.value;
  useEffect(() => session?.usePalette(chosen), [session, chosen]);

  // the Preferences switch "Highest expression on top" sets the page's own switch while the page is open
  const every = shell.prefs.showAllPanels.value;
  const software = offerAllPanels(shell);
  useEffect(() => {
    if (!session || (session.every === every && session.software === software)) return;
    session.every = every;
    session.software = software;
    if (session.splitBy.value) void session.render();
  }, [session, every, software]);
  const topPref = shell.prefs.highestOnTop.value;
  useEffect(() => {
    if (session !== null && session.topFirst.value !== topPref) void session.setTopFirst(topPref);
  }, [session, topPref]);

  const s = session;
  const names = s?.names.value ?? null;
  const threeD = s?.threeD ?? false;
  const drawn = s?.drawn.value ?? [];
  const multiple = s?.displayMode.value === "separate" && drawn.length > 1 && drawn[0]?.genes.length === 1;
  const distinct = multiple && s?.scale.value === "own";

  const selection = s?.state.value.selection ?? null;
  // tell the statistics pages what is selected (spec 9.1); the bridge waits and sends the newest
  useEffect(() => {
    if (bridge === null || s === null) return;
    bridge.publishView({ page: "gene_expression", fingerprint: dataset.fingerprint, selection, palette: Object.fromEntries(Object.entries(chosen).map(([k, v]) => [k, [...v]])) });
  }, [bridge, s, selection, chosen]);

  const at = (e: PointerEvent): [number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const toolFor = (e: PointerEvent): Drag["kind"] | null => {
    if (s === null) return null;
    // the middle button and Shift always move the picture
    if (e.button === 1 || e.shiftKey) return "pan";
    if (e.button !== 0) return null;
    const t = s.tools.tool.value;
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
    if (s === null) return;
    const [x, y] = at(e);
    if (d === null) {
      void s.tools.hoverAt(x, y);
      return;
    }
    if (d.kind === "pan") {
      s.panPixels(x - d.x, y - d.y);
      d.x = x;
      d.y = y;
    } else if (d.kind === "rotate") {
      s.rotatePixels(x - d.x, y - d.y);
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
    if (d === null || s === null) return;
    const [x, y] = at(e);
    const [x0, y0] = d.points as [number, number];
    // a press that did not move is a click on a point (PRJ-112)
    const still = Math.hypot(x - x0, y - y0) < CLICK_SLOP;
    if (d.kind === "lasso" && d.points.length >= 6) void s.tools.lasso(Float32Array.from(d.points));
    else if (d.kind === "box" && Math.abs(x - x0) > 1 && Math.abs(y - y0) > 1) void s.tools.box({ x0: Math.min(x0, x), y0: Math.min(y0, y), x1: Math.max(x0, x), y1: Math.max(y0, y) });
    else if (still && d.kind !== "rotate") void s.tools.clickAt(x, y);
  };

  const tools: Tool[] = threeD ? ["rotate", "pan"] : ["lasso", "box", "pan"];
  const rubber = drag?.kind === "box" ? { x: Math.min(drag.points[0] as number, drag.x), y: Math.min(drag.points[1] as number, drag.y), w: Math.abs(drag.x - (drag.points[0] as number)), h: Math.abs(drag.y - (drag.points[1] as number)) } : null;

  const png = (): void => {
    const el = canvas.current;
    const r = rendererRef.current;
    if (s !== null && el !== null && r !== null) void downloadExpressionPng(s, el, () => void r.flush(), window.devicePixelRatio || 1);
  };

  const paneTools: PaneTool[] = [
    ...(threeD
      ? [{ icon: "cube", label: TOOL_LABEL.rotate, pressed: s?.tools.tool.value !== "pan", onClick: () => void (s !== null && (s.tools.tool.value = "rotate")) }]
      : tools.filter((t) => t !== "pan").map((t) => ({ icon: t === "lasso" ? "draw-polygon" : "vector-square", label: TOOL_LABEL[t], pressed: s?.tools.tool.value === t, onClick: () => void (s !== null && (s.tools.tool.value = t)) }))),
    { icon: "up-down-left-right", label: TOOL_LABEL.pan, pressed: s?.tools.tool.value === "pan", onClick: () => void (s !== null && (s.tools.tool.value = "pan")) },
    { icon: "search-plus", label: "Zoom in", onClick: () => s?.zoom(1.5) },
    { icon: "search-minus", label: "Zoom out", onClick: () => s?.zoom(1 / 1.5) },
    { icon: "rotate-left", label: "Reset view", onClick: () => s?.resetView() },
  ];

  return (
    <section class="cnx-expression" data-status={s?.status.value ?? "loading"}>
      <PageHeader title={PAGE_TITLE} subtitle={PAGE_SUBTITLE} info={{ title: "Dimensional reduction", body: <PageInfo /> }} actions={
          <>
            {s !== null && <ShareButton onClick={() => setSharing(true)} />}
            <SettingsButton open={settings} onClick={() => setSettings(true)} />
          </>
        }
      />
      <ShareDialog open={sharing} onClose={() => setSharing(false)} onPng={png} />
      {s !== null && names !== null && (
        <>
          <ExpressionSettings session={s} open={settings} onClose={() => setSettings(false)} />
          <ExpressionToolbar session={s} />
          <div class="cnx-bar">
            <SelectionStatus count={s.tools.selected.value} total={s.tools.shown.value} onFocus={() => s.focusSelection()} focusDisabled={threeD} onClear={() => s.tools.clearSelection()}>
              <button type="button" aria-pressed={s.table.open.value} onClick={() => (s.table.open.value ? s.table.hide() : void s.table.show())}>
                Table
              </button>
            </SelectionStatus>
            <p class="cnx-status" role="status">
              {s.tools.shown.value === s.n ? "" : `Showing ${s.tools.shown.value.toLocaleString("en-US")} of ${s.n.toLocaleString("en-US")} cells`}
            </p>
          </div>
        </>
      )}
      {software && s?.splitBy.value && <Switch label="Show all panels" checked={every} onChange={(on) => (shell.prefs.showAllPanels.value = on)} />}
      {s && !s.rgbOn.value && !distinct && drawn[0] && drawn[0].genes.length > 0 && <ColourBar shared={multiple} label={multiple ? "Shared expression range" : (drawn[0].genes.length === 1 ? drawn[0].genes[0] : drawn[0].label) + " (log-normalised)"} min={0} max={drawn[0].range[1]} ramp={RAMPS[RAMP]} digits="significant" />}
      {s?.rgbOn.value && <div class="cnx-cbar">Each channel is scaled independently to its gene’s expression range.</div>}
      {s && s.legendGroups.value.length > 0 && (
        <div class="cnx-legend-groups" aria-label={s.splitBy.value + " groups"}>
          <h4>{s.splitBy.value}:</h4>
          {s.legendGroups.value.map(({ label, color }) => <span key={label} class="cnx-legend-group"><span class="cnx-dot" style={{ background: color }} aria-hidden="true" />{label}</span>)}
        </div>
      )}
      <div class="cnx-canvas-frame" ref={frame}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => s?.card.leave()} />
        <svg class="cnx-overlay" aria-hidden="true">
          {drag?.kind === "lasso" && <polygon points={drag.points.join(",")} />}
          {rubber !== null && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} />}
        </svg>
        {drawn.map((p) => (
          <div key={p.label + p.rect.x + p.rect.y} class="cnx-panel-label" style={{ left: `${p.rect.x}px`, top: `${p.rect.y}px` }}>
            <PaneHead title={p.label || "No gene chosen"} {...(distinct ? { ramp: RAMPS[RAMP], extra: <span>0–{Number(p.range[1].toPrecision(4))}</span> } : {})} />
          </div>
        ))}
        {s !== null && <PaneBar tools={paneTools} />}
        {s !== null && <CellCardView session={s} frame={frame.current} />}
        {s?.status.value === "loading" && <p class="cnx-loading">Loading…</p>}
        {(failure ?? s?.error.value) != null && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {failure ?? s?.error.value}
          </p>
        )}
      </div>
      {s !== null && s.table.open.value && selection !== null && (
        <SelectedCellsTable title={DETAILS_TITLE} session={s} bridge={bridge} />
      )}
      {s !== null && <SummaryView summary={s.summary} />}
    </section>
  );
}
