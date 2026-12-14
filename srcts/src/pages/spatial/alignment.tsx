// The picture settings of the Spatial page (SPT-021 to SPT-025): which picture
// each section shows, and how the user moved the one of the section they last
// pointed at, on top of the author's placement. None of it is written back.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import { recipeAlign } from "@cnx/derive";
import type { ReadonlySignal, Signal } from "@preact/signals";
import type { Bounds } from "@cnx/state";
import { PopMenu, Section, Select, Slider } from "@cnx/ui";
import type { SectionData } from "./data";
import type { Pictured, SectionImages } from "./images";

const NONE = "__none__";

/** What the picture settings use of a page's session; the Linked views page has the same. */
export interface AlignmentSession {
  readonly chosen: ReadonlySignal<string[]>;
  readonly sections: readonly { id: string; name: string; images: readonly { id: string; label: string }[] }[];
  readonly images: SectionImages;
  readonly focus: Signal<string | null>;
  focusId(): string;
  section(id: string): SectionData | undefined;
}

/** The controls that adjust the picture `sec` shows on top of the author's placement: shown or not, opacity, move, scale, turn, flip. */
export function AdjustPicture({ images, sec, bounds }: { images: SectionImages; sec: Pictured; bounds: Bounds }): VNode | null {
  const [locked, setLocked] = useState(false);
  const [copy, setCopy] = useState<{ text: string; ok: boolean } | null>(null);
  const img = images.picked(sec);
  if (img === null) return null;
  const al = images.alignOf(sec, img);
  const [x0, x1] = bounds[0];
  const [y0, y1] = bounds[1];
  const reach = Math.max(x1 - x0, y1 - y0, 1);
  const text = JSON.stringify({ align: recipeAlign(al) }, null, 2);
  const changeScale = (key: "sx" | "sy", value: number) => {
    const other = key === "sx" ? "sy" : "sx";
    const factor = Math.min(4 / al[other], Math.max(0.25 / al[other], value / al[key]));
    images.setAlign(sec, locked ? { [key]: al[key] * factor, [other]: al[other] * factor } : { [key]: value });
  };
  return (
    <>
      <label class="cnx-check">
        <input type="checkbox" checked={al.shown} onChange={(e) => images.setAlign(sec, { shown: (e.currentTarget as HTMLInputElement).checked })} /> Show the picture
      </label>
      <Adjustment label="Picture opacity" min={0} max={1} step={0.05} value={al.opacity} onChange={(v) => images.setAlign(sec, { opacity: v })} />
      <Adjustment label="Move right" min={-reach / 2} max={reach / 2} step={reach / 200} value={al.dx} onChange={(v) => images.setAlign(sec, { dx: v })} />
      <Adjustment label="Move down" min={-reach / 2} max={reach / 2} step={reach / 200} value={al.dy} onChange={(v) => images.setAlign(sec, { dy: v })} />
      <label class="cnx-check">
        <input type="checkbox" checked={locked} onChange={(e) => setLocked(e.currentTarget.checked)} /> Lock aspect ratio
      </label>
      <Adjustment label="Scale X" min={0.25} max={4} step={0.05} value={al.sx} onChange={(v) => changeScale("sx", v)} />
      <Adjustment label="Scale Y" min={0.25} max={4} step={0.05} value={al.sy} onChange={(v) => changeScale("sy", v)} />
      <Adjustment label="Rotation" min={-180} max={180} step={1} value={al.rotation} onChange={(v) => images.setAlign(sec, { rotation: v })} />
      <label class="cnx-check">
        <input type="checkbox" checked={al.flipX} onChange={(e) => images.setAlign(sec, { flipX: (e.currentTarget as HTMLInputElement).checked })} /> Flip horizontally
      </label>
      <label class="cnx-check">
        <input type="checkbox" checked={al.flipY} onChange={(e) => images.setAlign(sec, { flipY: (e.currentTarget as HTMLInputElement).checked })} /> Flip vertically
      </label>
      <button type="button" onClick={() => images.reset(sec)}>
        Reset to the preset
      </button>
      <details>
        <summary>Copy alignment as preset</summary>
        <p class="cnx-hint">Apply this adjustment to the same starting image placement.</p>
        <pre>{text}</pre>
        <button type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(text);
            setCopy({ text, ok: true });
          } catch {
            setCopy({ text, ok: false });
          }
        }}>Copy preset</button>
        <span role="status">{copy?.text === text ? (copy.ok ? "Copied" : "Select and copy the code above.") : ""}</span>
      </details>
      <p class="cnx-hint">Changes apply only to this session.</p>
    </>
  );
}

function Adjustment(props: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void }) {
  const { label, min, max, value, onChange } = props;
  return <Slider {...props} aside={
    <input type="number" aria-label={label + " value"} min={min} max={max} step="any" value={value}
      onChange={(e) => {
        const input = e.currentTarget;
        if (input.validity.valid && Number.isFinite(input.valueAsNumber)) onChange(input.valueAsNumber);
        else input.value = String(value);
      }} />
  } />;
}

export function BackgroundChoices({ session }: { session: AlignmentSession }): VNode | null {
  const ids = session.chosen.value;
  const withImages = ids.map((id) => session.sections.find((s) => s.id === id)).filter((s) => s !== undefined && s.images.length > 0);
  if (withImages.length === 0) return null;
  const choices = withImages.map((s) => {
        if (s === undefined) return null;
        const current = session.images.choice.value[s.id];
        const value = current === null ? NONE : (current ?? s.images[0]?.id ?? NONE);
        return (
          <Select
            key={s.id}
            label={ids.length > 1 ? `Background images · ${s.name}` : "Background image"}
            value={value}
            options={[{ value: NONE, label: "None" }, ...s.images.map((i) => ({ value: i.id, label: i.label }))]}
            onChange={(v) => {
              session.images.choose(s.id, v === NONE ? null : v);
              session.focus.value = s.id;
            }}
          />
        );
      });
  if (ids.length === 1) return <>{choices}</>;
  return <PopMenu trigger={({ open, menu, toggle }) => (
    <button type="button" aria-expanded={open} aria-controls={menu} onClick={toggle}>Background images</button>
  )}>{choices}</PopMenu>;
}

export function Alignment({ session }: { session: AlignmentSession }): VNode | null {
  const pictured = session.sections.filter((s) => session.chosen.value.includes(s.id) && s.images.length > 0);
  const current = pictured.find((s) => s.id === session.focusId()) ?? pictured[0];
  if (!current) return null;
  const sec = session.section(current.id);
  const img = sec === undefined ? null : session.images.picked(sec);
  const name = current.name;
  return (
    <Section title="Background image" info="Move the picture behind the cells. Changes apply only to this session.">
      {pictured.length > 1 && <div class="cnx-bar">
        {pictured.map((s) => <button key={s.id} type="button" aria-pressed={s.id === current.id}
          onClick={() => { session.focus.value = s.id; }}>{s.name}</button>)}
      </div>}
      {img === null && <p class="cnx-hint">Choose a background image for {name} in the toolbar.</p>}
      {sec !== undefined && img !== null && (
        <>
          <p class="cnx-hint">Adjusting the picture of {name}</p>
          <AdjustPicture key={current.id + "/" + img.id} images={session.images} sec={sec} bounds={sec.bounds} />
        </>
      )}
    </Section>
  );
}
