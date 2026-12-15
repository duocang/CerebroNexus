// The canvas of a specialist scatter page and what sits on it: the tools, the pointer, the legend, the
// composition of the selection and the cell card. A page puts its own controls above and its own boxes
// below.
import "./scatter.css";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ComponentChildren, VNode } from "preact";
import type { Manifest } from "@cnx/protocol";
import { browserPickWorker, createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { downloadPng } from "../linked/png";
import { SettingsButton, ShareButton, ShareDialog } from "@cnx/ui";
import { dataToPanel } from "@cnx/state";
import { groupAnchors } from "../projection/labels";
import { CompositionCard, PaneHead, PaneBar, SelectionStatus, Switch, Legend, readTokens, Section, Slider, THEME_EVENT } from "@cnx/ui";
import type { LegendGroups, Tokens } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { CellCardView } from "../projection/cardview";
import { Filters } from "../projection/filters";
import type { Tool } from "../projection/session";
import { TableView } from "../projection/tableview";
import type { ScatterSession } from "./session";

const CLICK_SLOP = 3;
const TOOL_ICON: Record<Tool, string> = { lasso: "draw-polygon", box: "vector-square", pan: "up-down-left-right", rotate: "cube" };
/** What a screen reader and the tests call the tools (as the Projection page's pane bar does). */
const TOOL_NAME: Record<Tool, string> = { lasso: "Lasso select", box: "Box select", pan: "Pan · or shift-drag", rotate: "Rotate · 3-D embedding" };

interface Drag {
  kind: "lasso" | "box" | "pan";
  id: string;
  ox: number;
  oy: number;
  points: number[];
  x: number;
  y: number;
}

export interface Made<S> {
  canvas: { current: HTMLCanvasElement | null };
  frame: { current: HTMLDivElement | null };
  session: S | null;
  failure: string | null;
  /** Draws what is waiting, so that the canvas holds the picture (before it is saved as a file). */
  flush: () => void;
}

/**
 * The renderer, the picker and the session of a page, made when the data set is there and taken away with it.
 * `make` builds the session; `start` opens it (reads what the first picture needs).
 */
export function useScatter<S extends ScatterSession>(
  { shell, dataset, report }: Pick<PageProps, "shell" | "dataset" | "report">,
  make: (manifest: Manifest, renderer: Renderer, picker: Picker, tokens: Tokens) => S,
  start: (session: S) => Promise<void>,
): Made<S> {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<S | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const drawn = useRef<Renderer | null>(null);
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
    drawn.current = renderer;
    const picker: Picker = createPicker(browserPickWorker() as unknown as Parameters<typeof createPicker>[0]);
    let live = true;
    let made: S | null = null;
    const fit = (): void => {
      const r = box.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      renderer.resize(w, h, window.devicePixelRatio || 1);
      made?.resize({ width: w, height: h });
    };
    void dataset.manifest().then(async (m) => {
      if (!live) return;
      made = make(m, renderer, picker, readTokens());
      made.usePalette(shell.palette.value);
      fit();
      setSession(made);
      report(made.report());
      await start(made).catch((e: unknown) => {
        if (live && made !== null) {
          made.status.value = "error";
          made.error.value = e instanceof Error ? e.message : String(e);
        }
      });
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
      drawn.current = null;
      setSession(null);
    };
  }, [dataset]);
  const chosen = shell.palette.value;
  useEffect(() => session?.usePalette(chosen), [session, chosen]);
  return { canvas, frame, session, failure, flush: () => void drawn.current?.flush() };
}

/** The drawing size, the point size and the share of cells shown. */
export function ScatterActions({
  settings,
  open,
  canvas,
  flush,
  name,
}: Pick<Made<ScatterSession>, "canvas" | "flush"> & { settings: boolean; open: () => void; name: string }): VNode {
  const [sharing, setSharing] = useState(false);
  return (
    <span class="cnx-toolbar-actions">
      <SettingsButton open={settings} onClick={open} />
      <ShareButton onClick={() => setSharing(true)} />
      <ShareDialog
        open={sharing}
        onClose={() => setSharing(false)}
        onPng={() => {
          if (canvas.current) void downloadPng(canvas.current, flush, window.devicePixelRatio || 1, undefined, name);
        }}
      />
    </span>
  );
}

export function AppearanceSection({ session, name }: { session: ScatterSession; name: string }): VNode {
  const a = session.state.value.appearance;
  return (
    <>
      <Section
        title="Appearance"
        info={`The elements in this panel allow you to control what and how results are displayed across the whole tab (${name}). Point size: Controls how large the cells should be. Point opacity: Controls the transparency of the cells. Show % of cells: Using the slider, you can randomly remove a fraction of cells from the plot. This can be useful for large data sets and/or computers with limited resources.`}
      >
        <Switch
          label="Auto"
          checked={session.automaticSize.value}
          onChange={(v) => {
            session.automaticSize.value = v;
            session.push();
          }}
        />
        {!session.automaticSize.value && (
          <Slider
            label="Point size"
            min={1}
            max={20}
            step={0.5}
            value={session.pointSize.value}
            onChange={(v) => session.setAppearance({ pointSize: v / session.base.pointSize })}
          />
        )}
        <Slider label="Point opacity" min={0.1} max={1} step={0.05} value={a.opacity} onChange={(v) => session.setAppearance({ opacity: v })} />
        <Switch
          label="Group labels"
          checked={session.groupLabels.value}
          onChange={(v) => {
            session.groupLabels.value = v;
          }}
        />
        <Switch
          label="Draw border around cells"
          checked={session.border.value}
          onChange={(v) => {
            session.border.value = v;
            session.push();
          }}
        />
        <Switch label="Keep plots square" checked={session.squarePanels.value} onChange={(v) => session.setSquarePanels(v)} />
      </Section>
      <Section title="Data" info="How many of the cells are drawn. The same cells are drawn every time, and the counts of the legend follow what is drawn.">
        <Slider label="Show % of cells" min={10} max={100} step={10} value={a.pct} onChange={(v) => session.setAppearance({ pct: v })} />
      </Section>
    </>
  );
}

/** The filters of the grouping columns (every filter keeps what passes all of them). */
export function FilterSection({ session }: { session: ScatterSession }): VNode {
  return <Filters session={session} />;
}

export interface StageProps {
  session: ScatterSession | null;
  canvas: { current: HTMLCanvasElement | null };
  frame: { current: HTMLDivElement | null };
  failure: string | null;
  bridge: PageProps["bridge"];
  /** What goes on the toolbar after the tools. */
  tools?: ComponentChildren;
  /** What goes on the canvas besides the legend and the composition. */
  overlay?: ComponentChildren;
  /** The tools offered; default lasso, box and pan. */
  toolNames?: readonly Tool[];
  /** Show the table of the selected cells under the canvas. */
  table?: boolean;
  selectionFocused?: boolean | undefined;
  /** The row of the column a split page splits by, written after the legend (Projection's Split by). */
  legendGroups?: LegendGroups | undefined;
}

/** The toolbar, the canvas with its pointer, and the cards on it. */
export function ScatterStage({
  session,
  canvas,
  frame,
  failure,
  bridge,
  tools,
  overlay,
  toolNames = ["lasso", "box", "pan"],
  table = true,
  selectionFocused,
  legendGroups,
}: StageProps): VNode {
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const at = (e: PointerEvent): [number, number] => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const down = (e: PointerEvent): void => {
    if (session === null) return;
    const [cx, cy] = at(e);
    const p = session.panelAt(cx, cy);
    if (p === null) return;
    session.focus.value = p.panel.id;
    let kind: Drag["kind"] | null = null;
    if (e.button === 1 || e.shiftKey) kind = "pan";
    else if (e.button === 0) kind = session.tool.value === "rotate" ? "pan" : (session.tool.value as Drag["kind"]);
    if (kind === null) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const d: Drag = { kind, id: p.panel.id, ox: cx - p.x, oy: cy - p.y, points: [p.x, p.y], x: p.x, y: p.y };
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
    else if (d.kind === "box" && Math.abs(x - x0) > 1 && Math.abs(y - y0) > 1)
      void session.box(d.id, { x0: Math.min(x0, x), y0: Math.min(y0, y), x1: Math.max(x0, x), y1: Math.max(y0, y) });
    else if (still) void session.clickAt(cx, cy);
  };
  useEffect(() => {
    const el = canvas.current;
    if (el === null) return;
    // the wheel scrolls a grid that is taller than the canvas
    const wheel = (e: WheelEvent): void => {
      if (session === null) return;
      const room = session.layout().contentHeight - (frame.current?.clientHeight ?? 0);
      if (room <= 0) return;
      e.preventDefault();
      session.scroll(Math.min(room, Math.max(0, session.scrollTop + e.deltaY)));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const state = session?.state.value;
  const status = session?.status.value;
  const selection = state?.selection ?? null;
  const panels = session?.panels.value ?? [];
  void session?.layoutVersion.value;
  const layout = session?.layout();
  const rubber =
    drag?.kind === "box"
      ? {
          x: drag.ox + Math.min(drag.points[0] as number, drag.x),
          y: drag.oy + Math.min(drag.points[1] as number, drag.y),
          w: Math.abs(drag.x - (drag.points[0] as number)),
          h: Math.abs(drag.y - (drag.points[1] as number)),
        }
      : null;
  const lasso = drag?.kind === "lasso" ? drag.points.map((v, i) => v + (i % 2 === 0 ? drag.ox : drag.oy)).join(",") : null;
  const error = failure ?? session?.error.value ?? null;
  return (
    <>
      {session !== null && state !== undefined && (
        <>
          <div class="cnx-bar">
            <SelectionStatus
              count={selection === null ? 0 : session.selected.value}
              noun={session.selectionNoun()}
              focused={selectionFocused}
              onFocus={() => session.focusSelection()}
              onClear={() => session.clearSelection()}
            >
              {table && (
                <button
                  type="button"
                  aria-pressed={session.table.open.value}
                  onClick={() => (session.table.open.value ? session.table.hide() : void session.table.show())}
                >
                  Table
                </button>
              )}
            </SelectionStatus>
            {tools}
            {session.notice.value && (
              <p class="cnx-status" role="status">
                {session.notice.value}
              </p>
            )}
          </div>
          {session.legend.value.length > 0 && (
            <div class="cnx-legend-row">
              <Legend
                title={session.legendTitle.value ?? ""}
                groups={legendGroups}
                items={session.legend.value}
                onToggle={(i) => session.toggleLevel(i)}
                onIsolate={(i) => session.isolateLevel(i)}
              />
            </div>
          )}
        </>
      )}
      <div class="cnx-canvas-frame" data-square={session?.squarePanels.value && panels.length === 1 ? "" : undefined} ref={frame}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => session?.card.leave()} />
        <svg class="cnx-overlay" aria-hidden="true">
          {lasso !== null && <polygon points={lasso} />}
          {rubber !== null && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} />}
        </svg>
        {session &&
          layout?.boxes.map((b) => {
            const p = panels[b.index];
            if (!p || !b.visible) return null;
            const camera = state?.panels[b.index]?.camera;
            const cat = session.groupLabels.value ? session.paintOf(p).cat : null;
            const labels =
              cat && camera?.kind === "2d"
                ? groupAnchors(p.set.xy, cat.codes, cat.levels.length, session.lastDrawn.get(p.id) ?? null, p.set.bounds).map((anchor) => {
                    const [x, y] = dataToPanel(camera, p.set.bounds, b.rect, p.set.yDown, anchor.x, anchor.y);
                    return (
                      <span class="cnx-group-label" key={anchor.level} style={{ left: x, top: y }}>
                        {cat.levels[anchor.level]}
                      </span>
                    );
                  })
                : null;
            return (
              <div
                key={p.id}
                class="cnx-scatter-pane"
                style={{ left: b.rect.x, top: b.rect.y - session.scrollTop, width: b.rect.width, height: b.rect.height }}
              >
                {panels.length > 1 && p.label && <PaneHead class="cnx-panel-label" title={p.label} />}
                {labels}
                <PaneBar
                  label={p.label ? "Tools for " + p.label : "Tools"}
                  tools={[
                    ...toolNames.map((t) => ({
                      icon: TOOL_ICON[t],
                      label: TOOL_NAME[t],
                      pressed: session.tool.value === t,
                      onClick: () => {
                        session.focus.value = p.id;
                        session.tool.value = t;
                      },
                    })),
                    { icon: "search-plus", label: "Zoom in", onClick: () => session.zoom(p.id, 1.5) },
                    { icon: "search-minus", label: "Zoom out", onClick: () => session.zoom(p.id, 1 / 1.5) },
                    { icon: "rotate-left", label: "Reset view", onClick: () => session.resetView(p.id) },
                  ]}
                />
              </div>
            );
          })}
        {session !== null && selection !== null && session.composition.value.length > 0 && (
          <CompositionCard
            rows={session.composition.value}
            selected={session.selected.value}
            total={session.shown.value}
            column={session.compositionColumn ?? session.legendTitle.value}
          />
        )}
        {overlay}
        {session !== null && <CellCardView session={session} frame={frame.current} />}
        {status === "loading" && <p class="cnx-loading">Loading…</p>}
        {error !== null && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {error}
          </p>
        )}
      </div>
      {session !== null && table && <TableView session={session} bridge={bridge} />}
    </>
  );
}
