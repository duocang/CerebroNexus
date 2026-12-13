// The preview of a data set (spec 6.11): the staged data set drawn with the
// Viewer's own modules, all its cells, no sampling. The points are drawn by
// `render`, picked by `interact`, read through `store`, and kept in the
// Viewer's projection session; nothing here draws a point. What the user
// changes in the recipe (the projection to open on, the column that colours
// the points, the colours of its levels) is applied to what the session has
// already read, so it shows at once and nothing goes to the server.
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { Dataset } from "@cnx/dataset";
import { browserPickWorker, createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { ProjectionSession } from "../pages/projection/session";
import type { DatasetEntry } from "@cnx/protocol";
import { createRenderer } from "@cnx/render";
import type { Renderer } from "@cnx/render";
import type { Store } from "@cnx/store";
import { Legend, readTokens, THEME_EVENT } from "@cnx/ui";

/** What the recipe says about how the data set is shown. */
export interface PreviewChoice {
  /** The name of the projection to show; `null` leaves what the data set opens on. */
  projection: string | null;
  /** The column that colours the points. */
  column: string | null;
  /** Colours of the levels of `column`, by level name. */
  colors: Readonly<Record<string, string>> | null;
}

export interface PreviewProps {
  store: Store;
  entry: DatasetEntry;
  choice: PreviewChoice;
  /** The probe is told of the session (`null` when it goes away). */
  onSession(session: ProjectionSession | null): void;
}

/** What the colour choice needs of a session; the projection and the spatial sessions both have it. */
export type ColumnSession = Pick<ProjectionSession, "state" | "filterable" | "setColumn" | "levelsOf" | "usePalette">;

/** Bring the session to what the recipe says. Nothing is asked of the server: what is not read yet is read from the files, once. */
export async function applyChoice(session: ProjectionSession, choice: PreviewChoice): Promise<void> {
  const panel = session.state.value.panels[0];
  if (choice.projection !== null) {
    const wanted = session.projections.find((p) => p.name === choice.projection);
    if (wanted !== undefined && panel?.space.id !== wanted.id) await session.setProjection(wanted.id);
  }
  await applyColumn(session, choice);
}

/** The column that colours the points, and the colours of its levels: the same for the projection and for the sections. */
export async function applyColumn(session: ColumnSession, choice: PreviewChoice): Promise<void> {
  const by = session.state.value.panels[0]?.colorBy;
  const current = by !== undefined && by.kind === "meta" ? by.column : null;
  if (choice.column !== null && choice.column !== current && session.filterable.some((c) => c.name === choice.column && c.kind === "categorical")) {
    await session.setColumn(choice.column);
  }
  const column = choice.column ?? current;
  if (column !== null) {
    const levels = session.levelsOf(column);
    if (levels.length > 0 && choice.colors !== null) {
      // a level the recipe gives no colour keeps the one the data set has
      session.usePalette({ [column]: levels.map((l) => choice.colors?.[l] as string) });
    } else if (choice.colors === null) {
      session.usePalette({});
    }
  }
}

export function Preview({ store, entry, choice, onSession }: PreviewProps): VNode {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [session, setSession] = useState<ProjectionSession | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const latest = useRef(choice);
  latest.current = choice;
  const drag = useRef<{ x: number; y: number } | null>(null);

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
    const picker: Picker = createPicker(browserPickWorker() as unknown as Parameters<typeof createPicker>[0]);
    const dataset = new Dataset(entry, store);
    let live = true;
    let made: ProjectionSession | null = null;
    const fit = (): void => {
      const r = box.getBoundingClientRect();
      const w = Math.max(1, Math.floor(r.width));
      const h = Math.max(1, Math.floor(r.height));
      renderer.resize(w, h, window.devicePixelRatio || 1);
      made?.resize({ width: w, height: h });
    };
    void dataset
      .manifest()
      .then(async (m) => {
        if (!live) return;
        made = new ProjectionSession(dataset, m, renderer, picker, readTokens());
        fit();
        await made.open();
        if (!live) return;
        await applyChoice(made, latest.current);
        if (!live) return;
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
      picker.close();
      renderer.dispose();
      setSession(null);
    };
  }, [entry.base_url, entry.fingerprint, store]);

  const colorsKey = JSON.stringify(choice.colors);
  useEffect(() => {
    if (session !== null) void applyChoice(session, choice);
  }, [session, choice.projection, choice.column, colorsKey]);

  const panel = session?.state.value.panels[0];
  const by = panel?.colorBy;
  const column = by !== undefined && by.kind === "meta" ? by.column : null;
  const space = panel === undefined ? null : session?.projections.find((p) => p.id === panel.space.id);
  const move = (e: PointerEvent): void => {
    const d = drag.current;
    if (d === null || session === null) return;
    session.panPixels(e.clientX - d.x, e.clientY - d.y);
    drag.current = { x: e.clientX, y: e.clientY };
  };
  return (
    <section class="bld-preview" aria-label="Preview" data-status={session?.status.value ?? "loading"}>
      <p class="bld-preview-caption" data-field="preview.caption">
        {session === null
          ? "Preparing the preview"
          : `${session.n.toLocaleString("en-US")} cells${space === null || space === undefined ? "" : `, ${space.name}`}${column === null ? "" : `, coloured by ${column}`}`}
      </p>
      <div class="bld-preview-frame" ref={frame}>
        <canvas
          ref={canvas}
          aria-label="Preview of the data set"
          onPointerDown={(e) => {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerMove={move}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onWheel={(e) => {
            e.preventDefault();
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            session?.zoom(e.deltaY < 0 ? 1.25 : 1 / 1.25, e.clientX - r.left, e.clientY - r.top);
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
      <button type="button" data-action="preview-reset" disabled={session === null} onClick={() => session?.resetView()}>
        Reset view
      </button>
    </section>
  );
}
