import { turnPoints } from "./turnpoints";
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { SpatialSession } from "../../pages/spatial/session";
import { datasetPath, type RecipeDataset, type Edit } from "../recipe";

type Spatial = NonNullable<RecipeDataset["spatial"]>;
type Props = { session: SpatialSession; id: string; spatial?: RecipeDataset["spatial"]; edit: (change: Edit) => void };

function NumberField({
  title,
  value,
  min,
  max,
  save,
}: {
  title: string;
  value: number | undefined;
  min?: number;
  max?: number;
  save: (value: number | null) => void;
}): VNode {
  const [invalid, setInvalid] = useState(false);
  return (
    <label class="bld-field">
      <span class="bld-field-label">{title}</span>
      <input
        type="number"
        step="any"
        min={min}
        max={max}
        placeholder="Viewer default"
        value={value ?? ""}
        aria-invalid={invalid}
        onInput={(e) => setInvalid(!e.currentTarget.validity.valid)}
        onChange={(e) => {
          if (e.currentTarget.validity.valid) save(e.currentTarget.value === "" ? null : Number(e.currentTarget.value));
        }}
      />
      {invalid && <span role="alert">Enter a number {min === undefined ? "in degrees" : "from " + min + " to " + max}.</span>}
    </label>
  );
}

export function Looks({ session, id, spatial, edit }: Props): VNode | null {
  const { scope } = session;
  const section = session.sections.find((s) => s.id === session.chosen.value[0]);
  const [fixed, setFixed] = useState(false);
  const [selected, setSelected] = useState("");
  if (!section || session.chosen.value.length !== 1) return null;
  const name = section.name;
  const rois = scope.rois.value;
  const region = rois.find((r) => r.name === selected)?.name;
  const own = region === undefined ? undefined : spatial?.roi?.[name]?.[region];
  const turn = region === undefined ? spatial?.transform?.[name] : own;
  const look = region === undefined ? spatial?.point?.[name] : own;
  const key = session.focusId();
  const data = key && session.state.value.panels.length ? session.section(key) : undefined;
  const target = region === undefined && scope.roi.value === "all" && data?.id === section.id && data.images.length > 0 && data.images.length === data.pictures.length ? data : undefined;
  const write = (group: keyof Spatial, field: string, value: number | boolean | null): void => {
    const keys = region === undefined ? [group, name] : ["roi", name, region];
    edit({ path: datasetPath(id, "spatial", ...keys, field), value });
  };
  return (
    <>
      <div class="bld-panel-fields">
        {scope.samples.value.length > 0 && (
          <label class="bld-field">
            <span class="bld-field-label">Preview sample</span>
            <select
              aria-label="Preview sample"
              value={String(scope.sample.value ?? "")}
              onChange={(e) => void session.setSample(Number(e.currentTarget.value))}
            >
              {scope.samples.value.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        {rois.length > 0 && (
          <label class="bld-field">
            <span class="bld-field-label">Preview regions</span>
            <select
              aria-label="Preview regions"
              value={String(scope.roi.value)}
              onChange={(e) => {
                const v = e.currentTarget.value;
                void session.setRoi(v === "all" || v === "separate" ? v : Number(v));
              }}
            >
              <option value="all">All regions</option>
              <option value="separate">Separate regions</option>
              {rois.map((r) => (
                <option key={r.code} value={r.code}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <details class="bld-panel">
        <summary>Point appearance and orientation · {name}</summary>
        {rois.length > 0 && (
          <label class="bld-field">
            <span class="bld-field-label">Apply settings to</span>
            <select aria-label="Apply settings to" value={region ?? ""} onChange={(e) => setSelected(e.currentTarget.value)}>
              <option value="">Entire section</option>
              {rois.map((r) => (
                <option key={r.code} value={r.name}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div class="bld-panel-fields" key={JSON.stringify([name, region])}>
          <NumberField title="Point size" min={1} max={20} value={look?.point_size} save={(v) => write("point", "point_size", v)} />
          <NumberField title="Point opacity" min={0.1} max={1} value={look?.point_opacity} save={(v) => write("point", "point_opacity", v)} />
          <NumberField title="View rotation" value={turn?.rotation_degrees} save={(v) => {
            if (fixed && target) edit({ path: datasetPath(id, "spatial"), value: turnPoints(spatial ?? {}, name, target, v ?? 0) });
            else write("transform", "rotation_degrees", v);
          }} />
          {target && (
            <label class="bld-field">
              <input type="checkbox" checked={fixed} onChange={(e) => setFixed(e.currentTarget.checked)} />
              Rotate points only (keep section images in place)
            </label>
          )}
        </div>
        {region === undefined && (
          <div class="bld-add-buttons">
            {(["flip_x", "flip_y"] as const).map((f) => (
              <button
                type="button"
                key={f}
                aria-pressed={!!spatial?.transform?.[name]?.[f]}
                onClick={() => write("transform", f, spatial?.transform?.[name]?.[f] ? null : true)}
              >
                Flip view {f === "flip_x" ? "X" : "Y"}
              </button>
            ))}
            <button type="button" onClick={() => edit({ path: datasetPath(id, "spatial", "transform", name), value: null })}>
              Reset coordinates
            </button>
          </div>
        )}
      </details>
    </>
  );
}
