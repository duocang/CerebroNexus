// The Gene expression page (EXP-001 to EXP-018): a projection coloured by genes.
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { createRenderer, RAMPS } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { readTokens, Select, THEME_EVENT } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { GeneSelector } from "./geneselector";
import { ExpressionSession, MOST_FACETS, RAMP } from "./session";

interface Drag {
  kind: "pan" | "rotate";
  x: number;
  y: number;
}

const gradient = `linear-gradient(to right, ${RAMPS[RAMP].join(", ")})`;
const shown = (v: number): string => String(Number(v.toPrecision(4)));

export function ExpressionPage({ dataset, bridge, report }: PageProps): VNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<ExpressionSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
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
      made = new ExpressionSession(dataset, m, renderer, readTokens(), bridge);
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
      renderer.dispose();
      setSession(null);
    };
  }, [dataset]);

  const s = session;
  const names = s?.names.value ?? null;
  const genes = s?.genes.value ?? [];
  const threeD = s?.threeD ?? false;
  const drawn = s?.drawn.value ?? [];

  const down = (e: PointerEvent): void => {
    if (s === null || e.button > 1) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { kind: threeD && e.button === 0 && !e.shiftKey ? "rotate" : "pan", x: e.clientX, y: e.clientY };
  };
  const move = (e: PointerEvent): void => {
    const d = dragRef.current;
    if (s === null || d === null) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    d.x = e.clientX;
    d.y = e.clientY;
    if (d.kind === "pan") s.panPixels(dx, dy);
    else s.rotatePixels(dx, dy);
  };
  const up = (): void => {
    dragRef.current = null;
  };

  return (
    <section class="cnx-expression" data-status={s?.status.value ?? "loading"}>
      {s !== null && names !== null && (
        <>
          <div class="cnx-controls">
            <Select label="Projection" value={s.projection.value} options={s.projections.map((p) => ({ value: p.id, label: `${p.name} (${p.dims}D)` }))} onChange={(id) => void s.setProjection(id)} />
            <label class="cnx-check">
              <input type="checkbox" checked={s.topFirst.value} onChange={(e) => void s.setTopFirst((e.currentTarget as HTMLInputElement).checked)} /> Highest expression on top
            </label>
          </div>
          <GeneSelector names={names} chosen={genes} missing={s.missing.value} onText={(t) => void s.addText(t)} onToggle={(g) => void (genes.includes(g) ? s.removeGene(g) : s.setGenes([...genes, g]))} onClear={() => void s.setGenes([])} />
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
          </div>
        </>
      )}
      <div class="cnx-canvas-frame" ref={frame}>
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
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
        {s?.status.value === "loading" && <p class="cnx-loading">Loading…</p>}
        {(failure ?? s?.error.value) != null && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {failure ?? s?.error.value}
          </p>
        )}
      </div>
    </section>
  );
}
