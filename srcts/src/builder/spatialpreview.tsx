// The spatial preview of a data set (spec 6.11): the sections of a data set
// that has them, drawn by the Viewer's own Spatial session. The points are
// drawn by `render`, read through `store`, and kept by `SpatialSession`; this
// file only owns a canvas, picks the section to look at, and turns the
// pointer into the session's pan, zoom and scroll. There is no second set of
// point-drawing code here.
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { PreviewChannels, PreviewDataset, previewTiles } from "./microscopy";
import type { DatasetEntry } from "@cnx/protocol";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import type { Store } from "@cnx/store";
import { Legend, readTokens, THEME_EVENT } from "@cnx/ui";
import { SpatialSession } from "../pages/spatial/session";
import { Looks } from "./spatial/looks";
import { Align, type DragImage } from "./spatial/align";
import type { BuilderModel } from "./model";
import { applySpatialDraft } from "./spatialdraft";
import type { RecipeDataset } from "./recipe";
import { applyColumn } from "./preview";
import type { PreviewChoice } from "./preview";

export interface SpatialPreviewProps {
  store: Store;
  entry: DatasetEntry;
  choice: PreviewChoice;
  model?: BuilderModel;
  saved?: RecipeDataset["spatial"];
  spatial?: RecipeDataset["spatial"];
  /** The probe is told of the session (`null` when it goes away). */
  onSession(session: SpatialSession | null): void;
}

/** The value of the section picker that stands for every section. */
const ALL = "*";

export function SpatialPreview({ store, entry, choice, onSession, spatial, model, saved }: SpatialPreviewProps): VNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<SpatialSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const latest = useRef(choice);
  latest.current = choice;
  const imageDrag = useRef<DragImage | null>(null);
  const drag = useRef<{ id: string; x: number; y: number } | null>(null);

  useEffect(() => {
    const el = canvas.current;
    const box = frame.current;
    if (el === null || box === null) return;
    setFailure(null);
    let renderer: Renderer;
    try {
      renderer = createRenderer(el);
    } catch (e) {
      setFailure(e instanceof Error ? e.message : String(e));
      return;
    }
    const dataset = new PreviewDataset(entry, store);
    const endpoint = model?.state.value?.tileUrl;
    if (endpoint) dataset.endpoint = new URL(endpoint, document.baseURI).href;
    let live = true;
    let made: SpatialSession | null = null;
    const fit = (): void => {
      // The canvas fills the content inside the frame border.
      const w = Math.max(1, box.clientWidth);
      const h = Math.max(1, box.clientHeight);
      renderer.resize(w, h, window.devicePixelRatio || 1);
      made?.resize({ width: w, height: h });
    };
    void dataset
      .manifest()
      .then(async (raw) => {
        const pictures = model?.state.value?.datasets.find(d=>d.id===entry.key)?.pictures ?? [];
        const m = dataset.endpoint ? previewTiles(raw, pictures, saved) : raw;
        if (!live) return;
        // Preview the recipe's columns using the same sample and ROI semantics
        // as a published data set. Never mutate the store's manifest.
        const layer = m.spatial;
        const selected = saved?.sections;
        const manifest = !layer ? m : {
          ...m,
          spatial: {
            ...layer,
            sample_column: saved?.sample_column ?? layer.sample_column,
            roi_column: saved?.roi_column ?? layer.roi_column,
            sections: selected ? layer.sections.filter(s=>selected.includes(s.name)) : layer.sections,
          },
        };
        made = new SpatialSession(dataset, manifest, renderer, null, readTokens(), null);
        fit();
        await made.open();
        if (!live) return;
        await applyColumn(made, latest.current);
        if (!live) return;
        for (const section of made.sections) {
          const recent = spatial?.images?.filter(p => p.file && p.section === section.name).at(-1);
          const picture = section.images.find(p => p.label === recent?.label);
          if (picture) made.images.choose(section.id, picture.id);
        }
        setSession(made);
        onSession(made);
      })
      .catch((e: unknown) => {
        if (live) setFailure(e instanceof Error ? e.message : String(e));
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
      dataset.close();
      onSession(null);
      renderer.dispose();
      setSession(null);
    };
  }, [entry.base_url, entry.fingerprint, store]);

  useEffect(() => {
    if (session !== null) applySpatialDraft(session, spatial);
  }, [session, spatial]);

  const colorsKey = JSON.stringify(choice.colors);
  useEffect(() => {
    if (session !== null) void applyColumn(session, choice);
  }, [session, choice.column, colorsKey]);

  /** A grid taller than the frame is scrolled by the wheel; a single section is zoomed by it. */
  const wheel = (e: WheelEvent): void => {
    if (session === null) return;
    e.preventDefault();
    const room = session.layout().contentHeight - (frame.current?.clientHeight ?? 0);
    if (room > 0) {
      session.scroll(Math.min(room, Math.max(0, session.scrollTop + e.deltaY)));
      return;
    }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const hit = session.panelAt(e.clientX - r.left, e.clientY - r.top);
    if (hit !== null) session.zoom(hit.id, e.deltaY < 0 ? 1.25 : 1 / 1.25, hit.x, hit.y);
  };
  useEffect(() => {
    const el = canvas.current;
    if (el === null) return;
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });

  const move = (e: PointerEvent): void => {
    const d = drag.current;
    if (d === null || session === null) return;
    if (imageDrag.current?.section === d.id) imageDrag.current.move(e.clientX - d.x, e.clientY - d.y);
    else session.panPixels(d.id, e.clientX - d.x, e.clientY - d.y);
    drag.current = { id: d.id, x: e.clientX, y: e.clientY };
  };
  const by = session?.state.value.panels[0]?.colorBy;
  const column = by !== undefined && by.kind === "meta" ? by.column : null;
  const shown = session?.chosen.value ?? [];
  const all = session === null ? [] : session.sections.map((s) => s.id);
  const value = shown.length === all.length ? ALL : (shown[0] ?? ALL);
  return (
    <section class="bld-preview" aria-label="Preview of the sections" data-status={session?.status.value ?? "loading"}>
      <p class="bld-preview-caption" data-field="preview.caption">
        {session === null
          ? "Preparing the preview"
          : `${session.n.toLocaleString("en-US")} cells in ${session.sections.length} ${session.sections.length === 1 ? "section" : "sections"}${column === null ? "" : `, coloured by ${column}`}`}
      </p>
      {session !== null && session.sections.length > 1 && (
        <label class="bld-field">
          <span class="bld-field-label">Section</span>
          <select
            data-field="preview.section"
            value={value}
            onChange={(e) => {
              const v = (e.currentTarget as HTMLSelectElement).value;
              void session.setSections(v === ALL ? all : [v]);
            }}
          >
            <option value={ALL}>All sections</option>
            {session.sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {session?.sections.filter(s => shown.includes(s.id) && s.images.length > 1).map(s => (
        <label key={s.id} class="bld-field">
          <span class="bld-field-label">Picture in {s.name}</span>
          <select value={session.images.choice.value[s.id] ?? s.images[0]?.id} onChange={e => session.images.choose(s.id, e.currentTarget.value)}>
            {s.images.map(p => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        </label>
      ))}
      {session?.tiles.notice.value && <p role="alert">{session.tiles.notice.value}</p>}
      {session && <PreviewChannels session={session} spatial={saved} dataset={entry.key} edit={model ? e => model.edit(e) : undefined}/>}
      {session && (session.notice.value || session.showAll.value) && <div class="bld-add-buttons">
        <label><input type="checkbox" checked={session.showAll.value} onChange={e=>session.setShowAll(e.currentTarget.checked)}/>Show all panels</label>
        {session.notice.value && <span class="bld-hint">Showing {session.panelSections().length} of {session.defs.length} panels. Showing more may slow the preview.</span>}
      </div>}
      {session && model && <Looks key={session.chosen.value[0]} session={session} id={entry.key} spatial={saved} edit={e=>model.edit(e)}/>}
      <div class="bld-preview-frame" ref={frame}>
        <canvas
          ref={canvas}
          aria-label="Preview of the sections"
          onPointerDown={(e) => {
            const el = e.currentTarget as HTMLElement;
            const r = el.getBoundingClientRect();
            const hit = session?.panelAt(e.clientX - r.left, e.clientY - r.top) ?? null;
            if (hit === null) return;
            el.setPointerCapture(e.pointerId);
            drag.current = { id: hit.id, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={move}
          onPointerUp={() => {
            if (drag.current) imageDrag.current?.finish(false);
            drag.current = null;
          }}
          onPointerCancel={() => {
            if (drag.current) imageDrag.current?.finish(true);
            drag.current = null;
          }}
        />
        {session !== null && session.legend.value.length > 0 && column !== null && (
          <div class="bld-preview-legend">
            <Legend title={column} items={session.legend.value} onToggle={(i) => session.toggleLevel(i)} onIsolate={(i) => session.isolateLevel(i)} />
          </div>
        )}
        {failure !== null && (
          <p class="bld-error" role="alert">
            The preview could not be drawn: {failure}
          </p>
        )}
        {session?.error.value !== null && session?.error.value !== undefined && (
          <p class="bld-error" role="alert">
            The preview could not be drawn: {session.error.value}
          </p>
        )}
      </div>
      <button type="button" data-action="preview-reset" disabled={session === null} onClick={() => session?.resetView(session.focusId())}>
        Reset view
      </button>
      {session && model && <Align session={session} model={model} id={entry.key} fingerprint={entry.fingerprint} spatial={saved} drag={imageDrag} />}
    </section>
  );
}
