import type { VNode } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { centerTarget, fitTarget, matrixAlign, recipeAlign, type RecipeAlign, type Affine } from "@cnx/derive";
import { panBy } from "@cnx/state";
import type { SpatialSession } from "../../pages/spatial/session";
import type { BuilderModel } from "../model";
import { datasetPath, type RecipeDataset } from "../recipe";

// Match R round() for exact half units, including negative positions.
function whole(value = 0): number {
  const lower = Math.floor(value);
  return value - lower === 0.5 && lower % 2 === 0 ? lower : Math.round(value);
}

type Spatial = NonNullable<RecipeDataset["spatial"]>;
type Picture = NonNullable<Spatial["images"]>[number];
type Field = "opacity" | "rotation" | "scale_x" | "scale_y" | "dx" | "dy";
export interface DragImage {
  section: string;
  move(x: number, y: number): void;
  finish(cancel: boolean): void;
}
interface Props {
  model: BuilderModel;
  session: SpatialSession;
  id: string;
  fingerprint: string;
  spatial: Spatial | undefined;
  drag: { current: DragImage | null };
}

export function alignedPictures(images: Picture[], section: string, label: string, align: RecipeAlign, fit = false): Picture[] {
  const clean = recipeAlign({ ...matrixAlign(align), opacity: align.opacity ?? 1 });
  const index = images.findIndex((p) => p.section === section && p.label === label);
  const item: Picture = { ...(images[index] ?? { section, label, file: null }) };
  if (Object.keys(clean).length) item.align = clean;
  else delete item.align;
  if (fit) delete item.range;
  const next = images.slice();
  if (!item.file && !item.align) {
    if (index >= 0) next.splice(index, 1);
  } else if (index < 0) next.push(item);
  else next[index] = item;
  return next;
}

export function Align(props: Props): VNode | null {
  const { session, model } = props;
  const key = session.focusId();
  // The section map fills asynchronously. startView publishes a new panel
  // camera when the section arrives, even if the focused id did not change.
  const panels = session.state.value.panels;
  if (!key || !panels.some((p) => p.space.kind === "section" && p.space.id === key)) return null;
  const section = session.section(key);
  if (!section) return null;
  const image = session.images.current(section);
  if (!image) return null;
  return (
    <Editor {...props} key={JSON.stringify([props.fingerprint, key, image.id, model.refusals.value])} panel={key} section={section.name} label={image.label} />
  );
}

function Editor({ session, model, id, fingerprint, spatial, drag, panel, section, label }: Props & { panel: string; section: string; label: string }): VNode {
  const images = spatial?.images ?? [];
  const index = images.findIndex((p) => p.section === section && p.label === label);
  const saved = images[index]?.align ?? {};
  const [values, setValues] = useState(saved);
  // Local geometry between pointer events. R owns all jobs and their state.
  const placementDraft = useRef<RecipeAlign | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [moving, setMoving] = useState(false);
  const [bad, setBad] = useState<Field | null>(null);
  const clear = (): void => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => {
    if (!placementDraft.current && !model.spatialDraft.value) setValues(saved);
  }, [JSON.stringify(saved)]);
  useEffect(
    () => () => {
      clear();
      drag.current = null;
      if (model.spatialDraft.value?.id === id) model.spatialDraft.value = null;
    },
    [],
  );
  const preview = (value: RecipeAlign): void => {
    placementDraft.current = value;
    setValues(value);
    model.spatialDraft.value = { id, fingerprint, value: { ...spatial, images: alignedPictures(images, section, label, value) } };
  };
  const commit = (value = placementDraft.current, fit = false): void => {
    clear();
    if (!value) return;
    setBad(null);
    preview(value);
    placementDraft.current = null;
    const next = alignedPictures(images, section, label, value, fit);
    const path = datasetPath(id, "spatial", "images");
    if (index >= 0 && !fit && next.length === images.length) {
      model.commitSpatial({ path: [...path, String(index), "align"], value: next[index]?.align ?? null });
    } else model.commitSpatial({ path, value: next.length ? next : null });
  };
  const sec = session.section(panel);
  const img = sec && session.images.current(sec);
  if (!sec || !img) return <></>;
  const [[xmin, xmax], [ymin, ymax]] = sec.bounds;
  const span = Math.max(1, xmax - xmin, ymax - ymin);
  const nudge = (x: number, y: number): void => commit({ ...values, dx: (values.dx ?? 0) + x, dy: (values.dy ?? 0) + y });
  if (moving)
    drag.current = {
      section: panel,
      move(x, y) {
        const cam = session.state.value.panels[session.index(panel)]?.camera;
        const box = session.pointer.panelBox(panel);
        if (cam?.kind !== "2d" || !box) return;
        const moved = panBy(cam, sec.bounds, box, sec.yDown ?? true, x, y);
        const old = placementDraft.current ?? values;
        preview({ ...old, dx: (old.dx ?? 0) + (cam.cx - moved.cx), dy: (old.dy ?? 0) + (moved.cy - cam.cy) });
      },
      finish(cancel) {
        if (!cancel) commit();
        else {
          placementDraft.current = null;
          model.spatialDraft.value = null;
          setValues(saved);
        }
      },
    };
  else drag.current = null;
  const control = (key: Field, title: string, min: number, max: number, step: number, defaultValue: number): VNode => {
    const current = values[key] ?? defaultValue;
    const change = (raw: string, slider: boolean): void => {
      clear();
      const n = Number(raw);
      if (!raw.trim() || !Number.isFinite(n) || (key.startsWith("scale") && n <= 0) || (key === "opacity" && (n < 0 || n > 1))) {
        placementDraft.current = null;
        model.spatialDraft.value = null;
        setValues(saved);
        setBad(key);
        return;
      }
      setBad(null);
      preview({ ...values, [key]: n });
      if (slider) timer.current = setTimeout(() => commit(), 300);
    };
    return (
      <div class="bld-field">
        <label class="bld-field-label">
          {title}
          <input
            aria-label={title}
            type="number"
            step="any"
            value={current}
            aria-invalid={bad === key}
            onInput={(e) => change(e.currentTarget.value, false)}
            onBlur={() => {
              if (bad !== key) commit();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && bad !== key) commit();
            }}
          />
        </label>
        <input
          type="range"
          aria-label={title + " slider"}
          min={Math.min(min, current)}
          max={Math.max(max, current)}
          step={step}
          value={current}
          onInput={(e) => change(e.currentTarget.value, true)}
          onPointerUp={() => commit()}
        />
        {bad === key && (
          <span role="alert">
            {key.startsWith("scale") ? "Scale must be above zero." : key === "opacity" ? "Opacity must be between zero and one." : "Enter a finite number."}
          </span>
        )}
      </div>
    );
  };
  const level = img.levels[0];
  return (
    <details
      class="bld-panel bld-align"
      onToggle={(e) => {
        if (!e.currentTarget.open) setMoving(false);
      }}
    >
      <summary>Align {label}</summary>
      <div class="bld-panel-fields">
        {control("opacity", "Opacity", 0, 1, 0.01, 1)}
        {control("rotation", "Rotation", -180, 180, 1, 0)}
        {control("scale_x", "Scale X", 0.01, 4, 0.01, 1)}
        {control("scale_y", "Scale Y", 0.01, 4, 0.01, 1)}
        {control("dx", "X position", -span, span, 1, 0)}
        {control("dy", "Y position", -span, span, 1, 0)}
      </div>
      <div class="bld-add-buttons">
        <button type="button" aria-pressed={moving} onClick={() => setMoving(!moving)}>
          Drag image
        </button>
        <button type="button" onClick={() => commit({ ...values, dx: whole(values.dx), dy: whole(values.dy) })}>
          Round position
        </button>
        {(
          [
            ["Left", -1, 0],
            ["Right", 1, 0],
            ["Up", 0, 1],
            ["Down", 0, -1],
          ] as const
        ).map(([name, x, y]) => (
          <button type="button" key={name} onClick={() => nudge(x, y)}>
            {name}
          </button>
        ))}
        <button type="button" onClick={() => commit({ ...values, ...centerTarget(img.affine as Affine, level.width, level.height, [xmin, xmax, ymin, ymax]) })}>
          Center image
        </button>
        <button type="button" aria-pressed={!!values.flip_x} onClick={() => commit({ ...values, flip_x: !values.flip_x })}>
          Flip X
        </button>
        <button type="button" aria-pressed={!!values.flip_y} onClick={() => commit({ ...values, flip_y: !values.flip_y })}>
          Flip Y
        </button>
        {images[index]?.file && (
          <button type="button" onClick={() => commit(fitTarget(values).align ?? {}, true)}>
            Fit
          </button>
        )}
        <button type="button" onClick={() => commit({})}>
          Reset image
        </button>
      </div>
    </details>
  );
}
