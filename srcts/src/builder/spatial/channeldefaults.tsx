import { CHANNEL_COLORMAPS } from "@cnx/state";
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { BldPicture } from "@cnx/bridge";
import type { RecipeDataset } from "../recipe";

type Picture = NonNullable<NonNullable<RecipeDataset["spatial"]>["images"]>[number];
type Channels = NonNullable<BldPicture["microscopy"]>["channels"];
type Row = { label: string; color: string; colormap: string; visible: boolean; min: string; max: string };

export function ChannelDefaults({ picture, channels, change }: {
  picture: Picture; channels: Channels; change: (next: Picture) => void;
}): VNode {
  const [rows, setRows] = useState<Row[]>(() => channels.map((ch, i) => {
    const saved = picture.channels?.[ch.name];
    return {
      label: saved?.label ?? ch.name, color: saved?.color ?? ch.color, colormap: saved?.colormap ?? "",
      visible: saved?.visible ?? (picture.channels ? !!saved : i < 4),
      min: String(saved?.min ?? ""), max: String(saved?.max ?? ""),
    };
  }));
  const update = (index: number, patch: Partial<Row>) =>
    setRows(old => old.map((row, i) => i === index ? { ...row, ...patch } : row));
  const names = rows.map(r => r.label.trim());
  const problem = names.includes("") || new Set(names).size !== names.length
    ? "Give each channel a different, non-empty name."
    : rows.some(r => (r.min || r.max) && (!r.min || !r.max || !Number.isFinite(+r.min) || !Number.isFinite(+r.max) || +r.min >= +r.max))
      ? "Leave both limits blank or set a minimum below the maximum."
      : "";
  const apply = () => {
    if (problem) return;
    const entries = rows.map((r, i) => {
      const key = channels[i]!.name;
      const previous = picture.channels?.[key];
      const setting = { ...previous, label: r.label.trim(), color: r.color, visible: r.visible };
      if (r.colormap) setting.colormap = r.colormap;
      else delete setting.colormap;
      if (r.min && r.max) {
        setting.min = Number(r.min);
        setting.max = Number(r.max);
      } else {
        delete setting.min;
        delete setting.max;
      }
      return [key, setting] as const;
    });
    change({ ...picture, channels: Object.fromEntries(entries) });
  };
  return <details class="bld-panel" data-channel-defaults>
    <summary>Channel defaults</summary>
    <p class="bld-hint">Apply to set the opening view. Leave both limits blank for automatic contrast.</p>
    {rows.map((r, i) => <fieldset key={i} class="bld-panel">
      <legend>{channels[i]?.name}</legend>
      <label><input type="checkbox" checked={r.visible} onChange={e => update(i, { visible: e.currentTarget.checked })}/> Show on open</label>
      <label class="bld-field">Display name<input value={r.label} onInput={e => update(i, { label: e.currentTarget.value })}/></label>
      <label class="bld-field">Colour<input type="color" value={r.color} onInput={e => update(i, { color: e.currentTarget.value })}/></label>
      <label class="bld-field">Colour map
        <select value={r.colormap} onChange={e => update(i, { colormap: e.currentTarget.value })}>
          <option value="">Single colour</option>
          {CHANNEL_COLORMAPS.map(name => <option key={name}>{name}</option>)}
        </select>
      </label>
      {(["min", "max"] as const).map(k => <label key={k} class="bld-field">{k === "min" ? "Minimum" : "Maximum"}
        <input type="number" step="any" placeholder="Auto" value={r[k]} onInput={e => update(i, { [k]: e.currentTarget.value })}/>
      </label>)}
    </fieldset>)}
    {problem && <p role="alert">{problem}</p>}
    <button type="button" disabled={!!problem} onClick={apply}>Apply channel defaults</button>
    <button type="button" onClick={() => {
      const next = { ...picture };
      delete next.channels;
      change(next);
      setRows(channels.map((c, i) => ({ label: c.name, color: c.color, colormap: "", visible: i < 4, min: "", max: "" })));
    }}>Reset channels</button>
  </details>;
}
