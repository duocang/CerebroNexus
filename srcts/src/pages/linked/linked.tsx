// The Linked views page (LNK-001 to LNK-006, LNK-011 to LNK-014, LNK-032 to
// LNK-044): panels that are projections or sections on one canvas, one
// colouring, one set of filters and one selection that all of them show.
import { offerAllPanels } from "../shell/panelpref";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { browserPickWorker, createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import type { SpaceRef } from "@cnx/state";
import { Drawer, Legend, readTokens, THEME_EVENT } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { CellCardView } from "../projection/cardview";
import { SelectedCellsPlot } from "../projection/selectedplotview";
import { TableView } from "../projection/tableview";
import "./linked.css";
import { LinkedControls, LinkedGenes } from "./controls";
import { LinkedHeader } from "./header";
import { capNote } from "./names";
import { LinkedColourBar } from "./legendbar";
import "../trekker/trekker.css";
import { Insights } from "../trekker/insightsview";
import { Panes } from "./panes";
import { downloadPng } from "./png";
import { CohortStrip, Readout } from "./readout";
import { LinkedSettings } from "./settings";
import { LinkedSession } from "./session";
import { MODE_LABEL, MODE_TITLE } from "../spatial/outlines";
import { BackgroundChoices } from "../spatial/alignment";
import { PicturePanels } from "../spatial/tilepanel";
import type { PictureHost } from "../spatial/tilepanel";
import type { PanelRef } from "./space";
import { panelKey } from "./space";
import { openLink } from "./link";
import { viewText } from "./view";
import { loadView, viewOf } from "./viewapply";
import { takePalette, useSaveGate, ViewBanner, ViewMenu } from "./viewmenu";
import { GAP, STRIP } from "./arrange";

const CLICK_SLOP = 3;

interface Drag {
  kind: "lasso" | "box" | "pan" | "rotate";
  /** The panel the press began in, and the origin of that panel on the canvas. */
  ref: SpaceRef;
  ox: number;
  oy: number;
  /** Points of a lasso, in pixels of the panel. */
  points: number[];
  x: number;
  y: number;
}

export function LinkedPage({ shell, dataset, bridge, report }: PageProps): VNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<LinkedSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [settings, setSettings] = useState(false);
  const flush = useRef<() => void>(() => undefined);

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
    flush.current = () => void renderer.flush();
    const picker: Picker = createPicker(browserPickWorker() as unknown as Parameters<typeof createPicker>[0]);
    let live = true;
    let made: LinkedSession | null = null;
    const fit = (): void => {
      const r = box.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      renderer.resize(w, h, window.devicePixelRatio || 1);
      made?.resize({ width: w, height: h });
    };
    void dataset.manifest().then(async (m) => {
      if (!live) return;
      made = new LinkedSession(dataset, m, renderer, picker, readTokens(), bridge);
      // A saved layout, when present, restores its own value after open.
      made.showAll.value = shell.prefs.showAllPanels.value;
      made.usePalette(shell.palette.value);
      fit();
      setSession(made);
      report(made.report());
      await made.open();
      // a shared link carries a view: it replaces the one the data set opened on, and the address is clean again
      const link = shell.takeLink();
      const back = shell.keptView(dataset.fingerprint, "linked_views");
      if (!live || (link === null && back === null)) return;
      try {
        if (link !== null) {
          const doc = await openLink(made, link);
          takePalette(shell, doc.state.palette);
          made.viewNote.value = { kind: "info", text: "Opened the shared view." };
        } else if (back !== null) await loadView(made, back);
      } catch (e) {
        made.viewNote.value = { kind: "error", text: e instanceof Error ? e.message : String(e) };
      }
      if (link !== null) window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    });
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    const retheme = (): void => made?.setTokens(readTokens());
    document.addEventListener(THEME_EVENT, retheme);
    return () => {
      live = false;
      document.removeEventListener(THEME_EVENT, retheme);
      watch.disconnect();
      // the view stays with the shell while the reader is on another page (LNK-091)
      if (made !== null && made.status.value === "ready") shell.keepView(dataset.fingerprint, "linked_views", viewText(viewOf(made), false));
      made?.dispose();
      report(null);
      picker.close();
      renderer.dispose();
      setSession(null);
    };
  }, [dataset]);

  // the cards and the order of the points are the reader's preferences, which every page follows
  const every = shell.prefs.showAllPanels.value;
  const previous = useRef(every);
  useEffect(() => {
    // A view loaded from disk has its own setting. Only a new preference overrides it.
    if (previous.current !== every && session !== null && session.showAll.value !== every) session.setShowAll(every);
    previous.current = every;
  }, [session, every]);
  const tooltips = shell.prefs.tooltips.value;
  const onTop = shell.prefs.highestOnTop.value;
  useEffect(() => session?.setTooltips(tooltips), [session, tooltips]);
  useEffect(() => session?.genes.setTopFirst(onTop), [session, onTop]);

  const chosen = shell.palette.value;
  useEffect(() => session?.usePalette(chosen), [session, chosen]);

  const gate = useSaveGate(session);
  const state = session?.state.value;
  const status = session?.status.value;
  const selection = state?.selection ?? null;
  const colorBy = state?.panels[0]?.colorBy;
  const colors = colorBy?.kind === "meta" ? session?.group(colorBy.column)?.colors : undefined;
  useEffect(() => {
    if (bridge === null || session === null || state === undefined) return;
    bridge.publishView({
      page: "linked_views",
      fingerprint: dataset.fingerprint,
      selection,
      palette: { ...Object.fromEntries(Object.entries(chosen).map(([k, v]) => [k, [...v]])), ...(colorBy?.kind === "meta" && colors !== undefined ? { [colorBy.column]: colors } : {}) },
    });
  }, [bridge, session, selection, colors, chosen]);

  const at = (e: PointerEvent | WheelEvent): [number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const down = (e: PointerEvent): void => {
    if (session === null) return;
    const [cx, cy] = at(e);
    const p = session.panelAt(cx, cy);
    if (p === null) return;
    if (p.thumb) {
      session.enlarge(p.ref);
      return;
    }
    if (p.ref.kind === "section") session.focus.value = p.ref.id;
    const cam = session.state.value.panels[session.index(p.ref)]?.camera;
    const flat = cam?.kind === "2d";
    let kind: Drag["kind"] | null = null;
    if (e.button === 1 || e.shiftKey) kind = "pan";
    else if (e.button === 0) kind = !flat ? "rotate" : session.tool.value === "rotate" ? "pan" : (session.tool.value as Drag["kind"]);
    if (kind === null) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d: Drag = { kind, ref: p.ref, ox: cx - p.x, oy: cy - p.y, points: [p.x, p.y], x: p.x, y: p.y };
    dragRef.current = d;
    setDrag(d);
  };
  const move = (e: PointerEvent): void => {
    const d = dragRef.current;
    if (session === null) return;
    const [cx, cy] = at(e);
    if (d === null) {
      const panel = session.panelAt(cx, cy);
      session.hotPanel.value = panel ? panelKey(panel.ref) : null;
      void session.hoverAt(cx, cy);
      return;
    }
    const x = cx - d.ox;
    const y = cy - d.oy;
    if (d.kind === "pan") {
      session.panPixels(d.ref, x - d.x, y - d.y);
      d.x = x;
      d.y = y;
    } else if (d.kind === "rotate") {
      session.rotatePixels(d.ref, x - d.x, y - d.y);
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
    if (d.kind === "lasso" && d.points.length >= 6) void session.lasso(d.ref, Float32Array.from(d.points));
    else if (d.kind === "box" && Math.abs(x - x0) > 1 && Math.abs(y - y0) > 1) void session.box(d.ref, { x0: Math.min(x0, x), y0: Math.min(y0, y), x1: Math.max(x0, x), y1: Math.max(y0, y) });
    else if (still) void session.clickAt(cx, cy);
  };
  /** The wheel zooms the panel under the pointer; over a grid that is taller than the canvas it scrolls, and with Ctrl it zooms. */
  const wheel = (e: WheelEvent): void => {
    if (session === null || e.currentTarget === null) return;
    const [cx, cy] = at(e);
    const layout = session.arranged();
    const room = layout.contentHeight - (frame.current?.clientHeight ?? 0);
    const p = session.panelAt(cx, cy);
    if (p !== null && p.thumb) {
      const side = layout.stripWidth - session.size.width;
      if (side <= 0) return;
      e.preventDefault();
      session.scrollStrip(session.stripLeft.value + e.deltaY + e.deltaX);
      return;
    }
    if (room > 0 && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      session.scroll(Math.min(room, Math.max(0, session.scrollTop + e.deltaY)));
      return;
    }
    if (p === null) return;
    e.preventDefault();
    session.zoom(p.ref, e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y);
  };
  useEffect(() => {
    const el = canvas.current;
    if (el === null) return;
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const layout = session?.arranged();
  const refs = session?.shownPanels() ?? [];
  async function savePng(panel?: PanelRef) {
    const el = canvas.current;
    if (!session || !el) return;
    try {
      const saved = await downloadPng(el, flush.current, window.devicePixelRatio || 1, () => session.tiles.forExport(), panel ? "linked-panel" : "linked-views", session, panel);
      session.viewNote.value = { kind: "info", text: `Saved ${saved.file}.` };
    } catch (error) {
      session.viewNote.value = { kind: "error", text: String(error) };
    } finally {
      session.tiles.afterExport();
      session.push();
    }
  }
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
            panelIndex: (id) => {
              const ref = session.shownPanels().find((r) => panelKey(r) === id);
              return ref === undefined ? -1 : session.index(ref);
            },
          },
    [session],
  );
  const rubber = drag?.kind === "box" ? { x: drag.ox + Math.min(drag.points[0] as number, drag.x), y: drag.oy + Math.min(drag.points[1] as number, drag.y), w: Math.abs(drag.x - (drag.points[0] as number)), h: Math.abs(drag.y - (drag.points[1] as number)) } : null;
  const lasso = drag?.kind === "lasso" ? drag.points.map((v, i) => v + (i % 2 === 0 ? drag.ox : drag.oy)).join(",") : null;
  const cap = session === null ? null : capNote(session);

  return (
    <section class="cnx-projection cnx-spatial cnx-linked" data-status={status ?? "loading"} data-trekker={session?.hasTrekker === true ? "true" : undefined}>
      <LinkedHeader
        session={session}
        settings={settings}
        onSettings={() => setSettings(!settings)}
        share={
          session !== null && state !== undefined ? (
            <ViewMenu
              session={session}
              shell={shell}
              gate={gate}
              onPng={() => savePng()}
            />
          ) : null
        }
      />
      {cap !== null && session !== null && (
        <p class="cnx-lk-cap" role="status">
          {cap}{" "}
          <button type="button" class="cnx-link-button" onClick={() => session.setShowAll(true)}>
            Show all (slow)
          </button>
        </p>
      )}
      <div class="cnx-controls">{session !== null && state !== undefined && <><LinkedControls session={session} /><BackgroundChoices session={session} />
        {session.shownPanels().some((ref) => session.spaceOf(ref)?.data.boundaries) && <>
          <button type="button" title={MODE_TITLE} onClick={() => session.outlines.cycle()}>{MODE_LABEL[session.outlines.mode.value]}</button>
          {session.outlines.notice.value && <span class="cnx-hint">{session.outlines.notice.value}</span>}
        </>}</>}</div>
      {session !== null && state !== undefined && <LinkedGenes session={session} />}
      {session !== null && state !== undefined && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <LinkedSettings session={session} offerAll={offerAllPanels(shell)} onAll={(on) => {
            shell.prefs.showAllPanels.value = on;
            session.setShowAll(on);
          }} />
        </Drawer>
      )}
      {session !== null && state !== undefined && (
        <div class="cnx-bar">
          <p class="cnx-status" role="status">
            {[session.shown.value === session.n ? "" : `showing ${session.shown.value.toLocaleString("en-US")} of ${session.n.toLocaleString("en-US")} cells`, session.notice.value ?? "", session.tiles.notice.value ?? ""].filter((t) => t !== "").join(" · ")}
            {session.tiles.notice.value !== null && session.tiles.stats().errors > 0 && (
              <button type="button" onClick={() => void session.tiles.retry()}>
                Retry
              </button>
            )}
          </p>
          <CohortStrip session={session} />
        </div>
      )}
      {session !== null && colorBy?.kind === "meta" && session.legend.value.length > 0 && (
        <Legend groups={session.split.group.value?.name === colorBy.column ? undefined : session.split.legend()} title={colorBy.column} items={session.legend.value} onToggle={(i) => session.toggleLevel(i)} onIsolate={(i) => session.isolateLevel(i)} />
      )}
      {session !== null && session.hasTrekker && session.trekker.evidence.value && session.trekker.hasEvidence() && session.state.value.panels.some((p) => p.space.kind === "trekker") && (
        <p class="cnx-note cnx-evidence-key" data-note="evidence">
          <span class="cnx-evidence-dot" aria-hidden="true" />
          Positioning evidence
        </p>
      )}
      {session !== null && <LinkedColourBar session={session} />}
      <div class="cnx-canvas-frame" ref={frame}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => { if (session) { session.hotPanel.value = null; session.leave(); } }} />
        <svg class="cnx-overlay" aria-hidden="true">
          {lasso !== null && <polygon points={lasso} />}
          {rubber !== null && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} />}
        </svg>
        {session !== null && layout !== undefined && <Panes onPng={savePng} session={session} layout={layout} refs={refs} />}
        {host !== null && <PicturePanels host={host} />}
        {session !== null && selection !== null && session.composition.value.length > 0 && (
          <div class="cnx-composition" aria-label="Selection composition" style={session.enlarged.value === null ? undefined : { bottom: `${STRIP + GAP + 2 * GAP}px` }}>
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
        {session !== null && <ViewBanner session={session} gate={gate} />}
        {status === "loading" && <p class="cnx-loading">Loading…</p>}
        {(failure ?? session?.error.value) !== null && (failure ?? session?.error.value) !== undefined && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {failure ?? session?.error.value}
          </p>
        )}
      </div>
      {session !== null && <Readout session={session} />}
      {session !== null && session.hasTrekker && <Insights session={session.insights} />}
      {session !== null && <TableView session={session} bridge={bridge} />}
      {session !== null && <SelectedCellsPlot session={{
        manifest: session.manifest, reader: session.reader, effective: session.effective, shown: session.shown,
        drawn: () => session.drawn?.inView ?? null, colorColumn: () => colorBy?.kind === "meta" ? colorBy.column : null,
      }} />}
    </section>
  );
}
