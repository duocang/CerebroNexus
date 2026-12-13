// The Gene expression page (EXP-001 to EXP-025): a projection coloured by genes,
// with the cells filtered, selected and listed as on the Projection page, and the
// charts of what the genes do over the cells under the picture.
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { browserPickWorker, createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createRenderer, RAMPS } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { Drawer, readTokens, Select, THEME_EVENT } from "@cnx/ui";
import { CellCardView } from "../projection/cardview";
import { Filters } from "../projection/filters";
import type { Tool } from "../projection/session";
import { TableView } from "../projection/tableview";
import type { PageProps } from "../shell/shell";
import { GeneSelector } from "./geneselector";
import { ExpressionSession, MOST_FACETS, RAMP } from "./session";
import { PreviewCard, SummaryView } from "./summaryview";

/** A press that moved less than this many pixels is a click. */
const CLICK_SLOP = 3;

interface Drag {
  kind: "lasso" | "box" | "pan" | "rotate";
  points: number[];
  x: number;
  y: number;
}

const TOOL_LABEL: Record<Tool, string> = { lasso: "Lasso", box: "Box", pan: "Pan", rotate: "Rotate" };

const gradient = `linear-gradient(to right, ${RAMPS[RAMP].join(", ")})`;
const shown = (v: number): string => String(Number(v.toPrecision(4)));

export function ExpressionPage({ shell, dataset, bridge, report }: PageProps): VNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<ExpressionSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [settings, setSettings] = useState(false);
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

  const s = session;
  const names = s?.names.value ?? null;
  const genes = s?.genes.value ?? [];
  const threeD = s?.threeD ?? false;
  const drawn = s?.drawn.value ?? [];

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

  return (
    <section class="cnx-expression" data-status={s?.status.value ?? "loading"}>
      {s !== null && names !== null && (
        <>
          <div class="cnx-controls">
            <Select label="Projection" value={s.projection.value} options={s.projections.map((p) => ({ value: p.id, label: `${p.name} (${p.dims}D)` }))} onChange={(id) => void s.setProjection(id)} />
            <label class="cnx-check">
              <input type="checkbox" checked={s.topFirst.value} onChange={(e) => void s.setTopFirst((e.currentTarget as HTMLInputElement).checked)} /> Highest expression on top
            </label>
            <button type="button" class="cnx-settings-button" aria-haspopup="dialog" onClick={() => setSettings(true)}>
              Settings
            </button>
          </div>
          <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
            <Filters session={s} />
          </Drawer>
          <div class="cnx-gene-box">
            <GeneSelector names={names} chosen={genes} missing={s.missing.value} onText={(t) => void s.addText(t)} onToggle={(g) => void (genes.includes(g) ? s.removeGene(g) : s.setGenes([...genes, g]))} onClear={() => void s.setGenes([])} onHover={(g) => s.hoverGene(g)} />
            {s.preview.value !== null && <PreviewCard preview={s.preview.value} />}
          </div>
          <div class="cnx-modes">
            <label class="cnx-check">
              <input type="checkbox" checked={s.rgbOn.value} onChange={(e) => void s.setRgb((e.currentTarget as HTMLInputElement).checked)} /> RGB co-expression
            </label>
            {!s.rgbOn.value && (
              <>
                <label class="cnx-check">
                  <input type="checkbox" checked={s.facets.value} disabled={genes.length < 2} onChange={(e) => void s.setFacets((e.currentTarget as HTMLInputElement).checked)} /> A panel for each gene
                </label>
                {s.facets.value && (
                  <Select
                    label="Panel colours"
                    value={s.scale.value}
                    options={[
                      { value: "shared", label: "Shared scale" },
                      { value: "own", label: "Each its own" },
                    ]}
                    onChange={(v) => void s.setScale(v === "own" ? "own" : "shared")}
                  />
                )}
              </>
            )}
            {s.rgbOn.value && (
              <div class="cnx-rgb">
                {(["Red", "Green", "Blue"] as const).map((name, i) => (
                  <label key={name} class="cnx-channel">
                    {name}
                    <input type="text" aria-label={`${name} channel gene`} value={s.channels.value[i] ?? ""} spellcheck={false} onChange={(e) => void s.setChannel(i as 0 | 1 | 2, (e.currentTarget as HTMLInputElement).value)} />
                  </label>
                ))}
                <Select
                  label="Layout"
                  value={s.layout.value}
                  options={[
                    { value: "merged", label: "Merged" },
                    { value: "split", label: "Separate channels" },
                  ]}
                  onChange={(v) => void s.setLayout(v === "split" ? "split" : "merged")}
                />
                <p class="cnx-hint">R + G is yellow, R + B magenta, G + B cyan. Each channel is scaled on its own, so brightness cannot be compared between genes.</p>
              </div>
            )}
          </div>
          {s.notice.value !== null && (
            <p class="cnx-hint" role="status">
              {s.notice.value} (at most {MOST_FACETS} genes).
            </p>
          )}
          <div class="cnx-bar">
            <div class="cnx-tools" role="toolbar" aria-label="Tools">
              {tools.map((t) => (
                <button type="button" key={t} aria-pressed={s.tools.tool.value === t || (threeD && t === "rotate" && s.tools.tool.value !== "pan")} onClick={() => (s.tools.tool.value = t)}>
                  {TOOL_LABEL[t]}
                </button>
              ))}
              <button type="button" onClick={() => s.zoom(1.5)}>
                Zoom in
              </button>
              <button type="button" onClick={() => s.zoom(1 / 1.5)}>
                Zoom out
              </button>
              <button type="button" onClick={() => s.resetView()}>
                Reset view
              </button>
            </div>
            <p class="cnx-status" role="status">
              {s.tools.shown.value === s.n ? "" : `Showing ${s.tools.shown.value.toLocaleString("en-US")} of ${s.n.toLocaleString("en-US")} cells`}
            </p>
            {selection !== null && (
              <div class="cnx-selection-bar">
                <span>{s.tools.selected.value.toLocaleString("en-US")} cells selected</span>
                <button type="button" aria-pressed={s.table.open.value} onClick={() => (s.table.open.value ? s.table.hide() : void s.table.show())}>
                  Table
                </button>
                <button type="button" onClick={() => s.tools.clearSelection()}>
                  Clear
                </button>
              </div>
            )}
          </div>
        </>
      )}
      <div class="cnx-canvas-frame" ref={frame}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onPointerLeave={() => s?.card.leave()} />
        <svg class="cnx-overlay" aria-hidden="true">
          {drag?.kind === "lasso" && <polygon points={drag.points.join(",")} />}
          {rubber !== null && <rect x={rubber.x} y={rubber.y} width={rubber.w} height={rubber.h} />}
        </svg>
        {drawn.map((p) => (
          <div key={p.label + p.rect.x + p.rect.y} class="cnx-panel-label" style={{ left: `${p.rect.x}px`, top: `${p.rect.y}px` }}>
            {p.label === "" ? "No gene chosen" : p.label}
            {p.genes.length > 0 && p.range[1] > 0 && (
              <span class="cnx-colorbar" aria-label={`Colour scale ${shown(p.range[0])} to ${shown(p.range[1])}`}>
                <span>{shown(p.range[0])}</span>
                <span class="cnx-ramp" style={{ background: s?.rgbOn.value ? "none" : gradient }} />
                <span>{shown(p.range[1])}</span>
              </span>
            )}
          </div>
        ))}
        {s !== null && <CellCardView session={s} frame={frame.current} />}
        {s?.status.value === "loading" && <p class="cnx-loading">Loading…</p>}
        {(failure ?? s?.error.value) != null && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {failure ?? s?.error.value}
          </p>
        )}
      </div>
      {s !== null && <TableView session={s} bridge={bridge} />}
      {s !== null && <SummaryView summary={s.summary} />}
    </section>
  );
}
