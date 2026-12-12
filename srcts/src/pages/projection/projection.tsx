// The Projection page (PRJ-001 to PRJ-003, PRJ-103 to PRJ-105): a projection,
// coloured by a grouping column, with the point size, the opacity and the share
// of cells shown. The controls come from the manifest.
import { useEffect, useRef, useState } from "preact/hooks";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import { Legend, Select, Slider } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { ProjectionSession } from "./session";

export function ProjectionPage({ dataset }: PageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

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
      made = new ProjectionSession(dataset, m, renderer);
      fit();
      setSession(made);
      await made.open();
    });
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    return () => {
      live = false;
      watch.disconnect();
      made?.dispose();
      renderer.dispose();
      setSession(null);
    };
  }, [dataset]);

  const state = session?.state.value;
  const status = session?.status.value;
  const panel = state?.panels[0];
  return (
    <section class="cnx-projection" data-status={status ?? "loading"}>
      <div class="cnx-controls">
        {session !== null && state !== undefined && panel !== undefined && (
          <>
            <Select
              label="Projection"
              value={panel.space.id}
              options={session.projections.map((p) => ({ value: p.id, label: `${p.name} (${p.dims}D)` }))}
              onChange={(id) => void session.setProjection(id)}
            />
            <Select
              label="Colour by"
              value={panel.colorBy.kind === "meta" ? panel.colorBy.column : null}
              options={session.groups.map((g) => ({ value: g, label: g }))}
              onChange={(g) => void session.setColumn(g)}
            />
            <Slider
              label="Point size"
              min={1}
              max={20}
              step={0.5}
              value={session.pointSize.value}
              onChange={(v) => session.setAppearance({ pointSize: v / session.base.pointSize })}
            />
            <Slider label="Opacity" min={0.1} max={1} step={0.05} value={state.appearance.opacity} onChange={(v) => session.setAppearance({ opacity: v })} />
            <Slider label="Cells shown (%)" min={10} max={100} step={5} value={state.appearance.pct} onChange={(v) => session.setAppearance({ pct: v })} />
          </>
        )}
      </div>
      {session !== null && state !== undefined && (
        <p class="cnx-status" role="status">
          {session.shown.value === session.n ? "" : `Showing ${session.shown.value.toLocaleString("en-US")} of ${session.n.toLocaleString("en-US")} cells`}
        </p>
      )}
      <div class="cnx-canvas-frame" ref={frame}>
        <canvas ref={canvas} />
        {session !== null && session.legend.value.length > 0 && panel?.colorBy.kind === "meta" && (
          <div class="cnx-legend-box">
            <Legend
              title={panel.colorBy.column}
              items={session.legend.value}
              onToggle={(i) => session.toggleLevel(i)}
              onIsolate={(i) => session.isolateLevel(i)}
            />
          </div>
        )}
        {status === "loading" && <p class="cnx-loading">Loading…</p>}
        {(failure ?? session?.error.value) !== null && (failure ?? session?.error.value) !== undefined && (
          <p class="cnx-error" role="alert">
            Unable to update this view: {failure ?? session?.error.value}
          </p>
        )}
      </div>
    </section>
  );
}
