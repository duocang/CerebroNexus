// The controls of the Linked views page: which panels, how they are laid out,
// what colours them and how the colour range is cut, and the settings drawer
// (LNK-001 to LNK-006, LNK-011 to LNK-014, LNK-032, LNK-033).
import type { VNode } from "preact";
import { RAMPS } from "@cnx/render";
import { MultiSelect, Section, Select, Slider } from "@cnx/ui";
import type { Option } from "@cnx/ui";
import { Filters } from "../projection/filters";
import { Alignment } from "../spatial/alignment";
import { GenePanel } from "../spatial/genecontrols";
import { RAMP } from "../spatial/genes";
import { GAP, STRIP } from "./arrange";
import { GENE_CHOICE, RGB_CHOICE } from "./color";
import { CLIPS, clipLabel, isClip } from "./range";
import type { LinkedSession } from "./session";

const COLUMN_OPTIONS: Option[] = [{ value: "auto", label: "Auto" }, ...[1, 2, 3, 4, 5, 6].map((n) => ({ value: String(n), label: String(n) }))];
const gradient = `linear-gradient(to right, ${RAMPS[RAMP].join(", ")})`;
const shown = (v: number): string => String(Number(v.toPrecision(4)));

/** The panels that can be chosen: every projection and every section, a 3-D projection marked as such. */
export function panelOptions(session: LinkedSession): Option[] {
  return [
    ...session.projections.map((p) => ({ value: `projection:${p.id}`, label: p.dims === 3 ? `${p.name} (3-D)` : p.name, hint: "projection" })),
    ...session.sections.map((s) => ({ value: `section:${s.id}`, label: s.name, hint: "section" })),
  ];
}

function clipFrom(session: LinkedSession, text: string): void {
  const c = Number(text);
  if (isClip(c)) session.setClip(c);
}

/** What the colour menu says now. */
function colourValue(session: LinkedSession): string | null {
  const mode = session.genes.mode.value;
  if (mode === "gene") return GENE_CHOICE;
  if (mode === "rgb") return RGB_CHOICE;
  return session.colorColumn();
}

function colourOptions(session: LinkedSession): Option[] {
  const out: Option[] = session.choices.map((c) => ({ value: c.value, label: c.label, hint: c.hint, ...(c.disabled === true ? { disabled: true } : {}) }));
  if (session.genes.names.value !== null) out.push({ value: GENE_CHOICE, label: "Gene expression", hint: "one gene" }, { value: RGB_CHOICE, label: "RGB co-expression", hint: "three genes" });
  return out;
}

/** The menus above the canvas. */
export function LinkedControls({ session }: { session: LinkedSession }): VNode {
  const refs = session.state.value.panels.map((p) => `${p.space.kind}:${p.space.id}`);
  const enlarged = session.enlarged.value;
  const colour = session.state.value.panels[0]?.colorBy;
  const continuous = (colour?.kind === "meta" && session.manifest.meta.some((m) => m.name === colour.column && m.kind === "numeric")) || colour?.kind === "gene";
  return (
    <>
      <MultiSelect
        label="Panels"
        options={panelOptions(session)}
        values={refs}
        onChange={(v) => {
          const next = v.map((x) => {
            const at = x.indexOf(":");
            return { kind: x.slice(0, at) === "section" ? ("section" as const) : ("projection" as const), id: x.slice(at + 1) };
          });
          void session.setPanels(next);
        }}
      />
      <Select
        label="Colour by"
        value={colourValue(session)}
        options={colourOptions(session)}
        onChange={(v) => void session.setChoice(v)}
      />
      {continuous && <Select label="Colour range" value={String(session.colour.clip.value)} options={CLIPS.map((c) => ({ value: String(c), label: clipLabel(c) }))} onChange={(v) => clipFrom(session, v)} />}
      {refs.length > 1 && <Select label="Columns" value={String(session.columns.value)} options={COLUMN_OPTIONS} onChange={(v) => session.setColumns(v === "auto" ? "auto" : Number(v))} />}
      {refs.length > 1 && (
        <Select
          label="Enlarge"
          value={enlarged === null ? "none" : `${enlarged.kind}:${enlarged.id}`}
          options={[{ value: "none", label: "None (all the same size)" }, ...panelOptions(session).filter((o) => refs.includes(o.value))]}
          onChange={(v) => {
            const at = v.indexOf(":");
            session.enlarge(v === "none" ? null : { kind: v.slice(0, at) === "section" ? "section" : "projection", id: v.slice(at + 1) });
          }}
        />
      )}
      <label class="cnx-check">
        <input type="checkbox" checked={session.crossHighlight.value} onChange={(e) => session.setCrossHighlight((e.currentTarget as HTMLInputElement).checked)} /> Mark the cell under the pointer in every panel
      </label>
    </>
  );
}

/** The gene boxes of the gene modes. */
export function LinkedGenes({ session }: { session: LinkedSession }): VNode {
  return <GenePanel session={session} />;
}

/** The colour bar of a number or a gene: the ends carry `≤` and `≥` when the range cuts off values (LNK-032). */
export function ColourBar({ session }: { session: LinkedSession }): VNode | null {
  const bar = session.bar.value;
  if (bar === null) return null;
  const lo = `${bar.clipped ? "≤ " : ""}${shown(bar.min)}`;
  const hi = `${bar.clipped ? "≥ " : ""}${shown(bar.max)}`;
  return (
    <div class="cnx-linked-bar" style={session.enlarged.value === null ? undefined : { bottom: `${STRIP + GAP + 2 * GAP}px` }}>
      <span class="cnx-colorbar" aria-label={`${bar.label}: colour scale ${lo} to ${hi}`}>
        <span>{bar.label}</span>
        <span>{lo}</span>
        <span class="cnx-ramp" style={{ background: gradient }} />
        <span>{hi}</span>
      </span>
    </div>
  );
}

/** The settings drawer: appearance, data, the pictures and the filters. */
export function LinkedSettings({ session }: { session: LinkedSession }): VNode {
  const a = session.state.value.appearance;
  return (
    <>
      <Section title="Appearance" info="How the cells are drawn: the size of a point (1 is the size the data set suggests) and how see-through it is. The same in every panel.">
        <Slider label="Point size" min={0.25} max={4} step={0.25} value={a.pointSize} onChange={(v) => session.setAppearance({ pointSize: v })} />
        <Slider label="Opacity" min={0.1} max={1} step={0.05} value={a.opacity} onChange={(v) => session.setAppearance({ opacity: v })} />
      </Section>
      <Section title="Data" info="How many of the cells are drawn. The same cells are drawn every time, and the counts follow what is drawn.">
        <Slider label="Cells shown (%)" min={10} max={100} step={5} value={a.pct} onChange={(v) => session.setAppearance({ pct: v })} />
        <label class="cnx-check">
          <input type="checkbox" checked={session.showAll.value} onChange={(e) => session.setShowAll((e.currentTarget as HTMLInputElement).checked)} /> Show all panels, even without graphics hardware
        </label>
        <label class="cnx-check">
          <input type="checkbox" checked={session.genes.topFirst.value} onChange={(e) => session.genes.setTopFirst((e.currentTarget as HTMLInputElement).checked)} /> Highest expression on top
        </label>
      </Section>
      <Alignment session={session} />
      <Filters session={session} />
    </>
  );
}
