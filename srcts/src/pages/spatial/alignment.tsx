// The picture settings of the Spatial page (SPT-021 to SPT-025): which picture
// each section shows, and how the user moved the one of the section they last
// pointed at, on top of the author's placement. None of it is written back.
import type { VNode } from "preact";
import type { ReadonlySignal, Signal } from "@preact/signals";
import type { Bounds } from "@cnx/state";
import { Section, Select, Slider } from "@cnx/ui";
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
  const img = images.current(sec);
  if (img === null) return null;
  const al = images.alignOf(sec, img);
  const [x0, x1] = bounds[0];
  const [y0, y1] = bounds[1];
  const reach = Math.max(x1 - x0, y1 - y0);
  return (
    <>
      <label class="cnx-check">
        <input type="checkbox" checked={al.shown} onChange={(e) => images.setAlign(sec, { shown: (e.currentTarget as HTMLInputElement).checked })} /> Show the picture
      </label>
      <Slider label="Picture opacity" min={0} max={1} step={0.05} value={al.opacity} onChange={(v) => images.setAlign(sec, { opacity: v })} />
      <Slider label="Move right" min={-reach / 2} max={reach / 2} step={reach / 200} value={al.dx} onChange={(v) => images.setAlign(sec, { dx: v })} />
      <Slider label="Move down" min={-reach / 2} max={reach / 2} step={reach / 200} value={al.dy} onChange={(v) => images.setAlign(sec, { dy: v })} />
      <Slider label="Scale X" min={0.25} max={4} step={0.05} value={al.sx} onChange={(v) => images.setAlign(sec, { sx: v })} />
      <Slider label="Scale Y" min={0.25} max={4} step={0.05} value={al.sy} onChange={(v) => images.setAlign(sec, { sy: v })} />
      <Slider label="Rotation" min={-180} max={180} step={1} value={al.rotation} onChange={(v) => images.setAlign(sec, { rotation: v })} />
      <label class="cnx-check">
        <input type="checkbox" checked={al.flipX} onChange={(e) => images.setAlign(sec, { flipX: (e.currentTarget as HTMLInputElement).checked })} /> Flip horizontally
      </label>
      <label class="cnx-check">
        <input type="checkbox" checked={al.flipY} onChange={(e) => images.setAlign(sec, { flipY: (e.currentTarget as HTMLInputElement).checked })} /> Flip vertically
      </label>
      <button type="button" onClick={() => images.reset(sec)}>
        Reset to the preset
      </button>
    </>
  );
}

export function Alignment({ session }: { session: AlignmentSession }): VNode | null {
  const ids = session.chosen.value;
  const withImages = ids.map((id) => session.sections.find((s) => s.id === id)).filter((s) => s !== undefined && s.images.length > 0);
  if (withImages.length === 0) return null;
  const focus = session.focusId();
  const sec = session.section(focus);
  const img = sec === undefined ? null : session.images.current(sec);
  const name = session.sections.find((s) => s.id === focus)?.name ?? "";
  return (
    <Section title="Pictures" info="The tissue picture behind the cells of each section. Changes to the alignment are kept for this visit only; they are not written to the data set.">
      {withImages.map((s) => {
        if (s === undefined) return null;
        const current = session.images.choice.value[s.id];
        const value = current === null ? NONE : (current ?? s.images[0]?.id ?? NONE);
        return (
          <Select
            key={s.id}
            label={ids.length > 1 ? `${s.name}: picture` : "Picture"}
            value={value}
            options={[{ value: NONE, label: "None" }, ...s.images.map((i) => ({ value: i.id, label: i.label }))]}
            onChange={(v) => {
              session.images.choose(s.id, v === NONE ? null : v);
              session.focus.value = s.id;
            }}
          />
        );
      })}
      {sec !== undefined && img !== null && (
        <>
          <p class="cnx-hint">Adjusting the picture of {name}</p>
          <AdjustPicture images={session.images} sec={sec} bounds={sec.bounds} />
        </>
      )}
    </Section>
  );
}
