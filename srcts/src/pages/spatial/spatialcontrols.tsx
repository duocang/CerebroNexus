// The controls that choose what part of a section is drawn and how the groups are marked (SPT-004, SPT-007 to SPT-009,
// SPT-014, SPT-016 to SPT-018): Sample, ROI and Split by, the projection panel of a grid, RGB split, the switches of
// group outlines, group names and rings, the names written over the panels, the tool strip of a panel, and the small
// picture of a section when the pointer rests on its name.
import { useEffect, useState } from "preact/hooks";
import type { VNode } from "preact";
import { MultiSelect, Section, Select } from "@cnx/ui";
import type { SectionThumbs } from "./thumbs";
import type { SpatialSession } from "./session";

const NONE = "none";

const roiValue = (roi: "all" | "separate" | number): string => (typeof roi === "number" ? String(roi) : roi);

/** Sample, ROI and Split by: they describe the one section in view, so a grid has none of them. */
export function ScopeControls({ session }: { session: SpatialSession }): VNode | null {
  if (session.chosen.value.length !== 1) return null;
  const sc = session.scope;
  const samples = sc.samples.value;
  const rois = sc.rois.value;
  const split = sc.splitChoices;
  return (
    <>
      {samples.length > 1 && (
        <Select
          label="Sample"
          value={sc.sample.value === null ? null : String(sc.sample.value)}
          options={samples.map((l) => ({ value: String(l.code), label: l.name }))}
          onChange={(v) => void session.setSample(Number(v))}
        />
      )}
      {rois.length > 0 && (
        <Select
          label="ROI"
          value={roiValue(sc.roi.value)}
          options={[
            { value: "all", label: "All ROIs" },
            ...(rois.length > 1 ? [{ value: "separate", label: "Separate ROIs" }] : []),
            ...rois.map((l) => ({ value: String(l.code), label: l.name })),
          ]}
          onChange={(v) => void session.setRoi(v === "all" || v === "separate" ? v : Number(v))}
        />
      )}
      {split.length > 0 && (
        <Select
          label="Split by"
          value={sc.splitColumn.value ?? NONE}
          options={[{ value: NONE, label: "None" }, ...split.map((c) => ({ value: c, label: c }))]}
          onChange={(v) => void session.setSplit(v === NONE ? null : v)}
        />
      )}
    </>
  );
}

/** The projection that may be laid among the sections of a grid, and how RGB colouring is laid out. */
export function LayoutControls({ session }: { session: SpatialSession }): VNode | null {
  const grid = session.chosen.value.length > 1;
  const rgb = session.genes.mode.value === "rgb";
  return (
    <>
      {grid && session.projections.length > 0 && (
        <Select
          label="Embedding"
          value={session.embedding.value ?? NONE}
          options={[{ value: NONE, label: "None" }, ...session.projections.map((p) => ({ value: p.id, label: p.name }))]}
          onChange={(v) => session.setEmbedding(v === NONE ? null : v)}
        />
      )}
      {rgb && (
        <Select
          label="RGB display"
          value={session.genes.layout.value}
          options={[
            { value: "merged", label: "Composite RGB" },
            { value: "split", label: "Separate channels" },
          ]}
          onChange={(v) => session.setLayout(v === "split" ? "split" : "merged")}
        />
      )}
    </>
  );
}

/** The settings of how the groups and the points are marked. */
export function Marks({ session }: { session: SpatialSession }): VNode {
  const d = session.decor;
  const grouped = session.state.value.panels[0]?.colorBy.kind === "meta";
  const single = session.chosen.value.length === 1;
  const flip = (s: { value: boolean }) => (e: Event) => {
    s.value = (e.currentTarget as HTMLInputElement).checked;
    session.push();
  };
  return (
    <Section title="Groups and points" info="Marks that help to read the groups: the outline round the cells of a group, the name of each group where its cells are, a ring round each point, and a light ring on points over a dark picture. Outlines and names are for one section coloured by a column.">
      <label class="cnx-check">
        <input type="checkbox" checked={d.regions.value} disabled={!grouped || !single} onChange={flip(d.regions)} /> Outline group regions (convex hull)
      </label>
      <label class="cnx-check">
        <input type="checkbox" checked={d.labels.value} disabled={!grouped || !single} onChange={flip(d.labels)} /> Group labels
      </label>
      <label class="cnx-check">
        <input type="checkbox" checked={d.border.value} onChange={flip(d.border)} /> Draw border around cells
      </label>
      <label class="cnx-check">
        <input type="checkbox" checked={d.darkOutline.value} onChange={flip(d.darkOutline)} /> Outline points on dark pictures
      </label>
      <label class="cnx-check">
        <input type="checkbox" checked={d.square.value} onChange={flip(d.square)} /> Keep plots square
      </label>
    </Section>
  );
}

/** The names of the groups, over each panel that has them. */
export function GroupLabels({ session }: { session: SpatialSession }): VNode | null {
  if (!session.decor.labels.value || session.status.value !== "ready") return null;
  const by = session.state.value.panels[0]?.colorBy;
  const group = by !== undefined && by.kind === "meta" ? session.groupData.get(by.column) : undefined;
  if (group === undefined || session.chosen.value.length !== 1) return null;
  const hidden = session.state.value.hidden[group.name] ?? [];
  const keys = session.panelSections();
  return (
    <>
      {session.layout().boxes.map((b) => {
        const key = keys[b.index];
        const sec = key === undefined ? undefined : session.section(key);
        const cam = key === undefined ? undefined : session.state.value.panels[session.index(key)]?.camera;
        if (key === undefined || sec === undefined || cam === undefined || cam.kind !== "2d" || !b.visible) return null;
        return session.decor.labelsFor(sec, group, cam, { width: b.rect.width, height: b.rect.height }, hidden).map((l) => (
          <span key={`${key}:${l.level}`} class="cnx-group-label" style={{ left: `${b.rect.x + l.x}px`, top: `${b.rect.y - session.scrollTop + l.y}px`, fontSize: `${session.decor.labelSize.value}px` }}>
            {l.text}
          </span>
        ));
      })}
    </>
  );
}

/** The tools of one panel: its picture as a file, and its view back to the start. */
export function PanelBar({ session, onPng }: { session: SpatialSession; onPng: (key: string) => void }): VNode | null {
  const keys = session.panelSections();
  return (
    <>
      {session.layout().boxes.map((b) => {
        const key = keys[b.index];
        if (key === undefined || !b.visible || session.section(key) === undefined) return null;
        const sec = session.section(key);
        return (
          <div key={key} class="cnx-panel-tools" style={{ left: `${b.rect.x + b.rect.width}px`, top: `${b.rect.y + b.rect.height - session.scrollTop}px` }} role="toolbar" aria-label={`Tools of ${session.defOf(key)?.label ?? sec?.name ?? key}`}>
            <button type="button" title="Back to the whole panel" onClick={() => session.resetView(key)}>
              Reset
            </button>
            <button type="button" title="Save this panel as a PNG file" onClick={() => onPng(key)}>
              PNG
            </button>
          </div>
        );
      })}
    </>
  );
}

/** The panel titles: the name of each section of a grid, and the part of a section a divided view shows. */
export function PanelTitles({ session }: { session: SpatialSession }): VNode | null {
  const keys = session.panelSections();
  return (
    <>
      {session.layout().boxes.map((b) => {
        const key = keys[b.index];
        const label = key === undefined ? null : (session.defOf(key)?.label ?? null);
        if (key === undefined || !b.visible || label === null) return null;
        return (
          <div key={key} class="cnx-panel-label" style={{ left: `${b.rect.x}px`, top: `${b.rect.y - session.scrollTop}px` }}>
            {label}
          </div>
        );
      })}
    </>
  );
}

/** The picture of a section under the pointer, in the list of sections. */
export function SectionPreview({ session, thumbs }: { session: SpatialSession; thumbs: SectionThumbs }): VNode {
  const [at, setAt] = useState<string | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    if (at !== null) void thumbs.of(at).then((u) => live && setSrc(u));
    return () => {
      live = false;
    };
  }, [at, thumbs]);
  const find = (el: EventTarget | null): string | null => {
    const label = (el as HTMLElement | null)?.closest?.("label.cnx-check");
    const name = label?.textContent?.trim();
    return name === undefined ? null : (session.sections.find((s) => s.name === name)?.id ?? null);
  };
  return (
    // A selection reflows the chips and may put a different row under a
    // stationary pointer. Only a real move or keyboard focus asks for a preview.
    <div class="cnx-section-preview" onMouseMove={(e) => setAt(find(e.target))} onFocusIn={(e) => setAt(find(e.target))} onMouseLeave={() => setAt(null)} onFocusOut={() => setAt(null)}>
      <MultiSelect chips keepOne tools="one" placeholder="Pick one or more sections" label="Sections" options={session.sections.map((x) => ({ value: x.id, label: x.name }))} values={session.chosen.value} onChange={(v) => { setAt(null); void session.setSections(v); }} />
      {at !== null && src !== null && <img class="cnx-thumb" src={src} alt={`Cells of ${session.sections.find((s) => s.id === at)?.name ?? at}`} />}
    </div>
  );
}
