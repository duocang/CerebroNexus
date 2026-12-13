// The settings drawer of the Linked views page: appearance, data, the Trekker neighbourhood, the pictures and the filters
// (LV-18, C-20, C-21), with the names the old Viewer gives them.
import type { VNode } from "preact";
import { Section, Select, Slider, Switch } from "@cnx/ui";
import { Filters } from "../projection/filters";
import { Alignment } from "../spatial/alignment";
import { CLIPS, clipLabel, isClip } from "./range";
import type { LinkedSession } from "./session";
import { DISSOLVE_MAX, DISSOLVE_STEP, NICHE_MAX, NICHE_MIN, NICHE_STEP } from "./trekkerpanel";

/** Whether a colour range applies: the colour is a number or a gene. */
function continuous(session: LinkedSession): boolean {
  const colour = session.state.value.panels[0]?.colorBy;
  return (colour?.kind === "meta" && session.isNumeric(colour.column)) || colour?.kind === "gene";
}

/** The dissolve slider, the radius and the evidence mark of the Trekker panel; only when there is one (LNK-061, LNK-062). */
function SpatialMapping({ session }: { session: LinkedSession }): VNode | null {
  if (!session.state.value.panels.some((p) => p.space.kind === "trekker")) return null;
  const t = session.trekker;
  const set = (change: () => void): void => {
    change();
    session.push();
  };
  return (
    <Section title="Spatial mapping" info="How the Trekker nuclei are drawn. Dissolving fades the nuclei whose position is least certain. A click on a nucleus shows its neighbourhood: the nuclei within the radius, counted by the column the panels are coloured by. Marks show the nuclei that carry positioning evidence.">
      {t.hasConfidence() && <Slider label="Dissolve least-confident (%)" min={0} max={DISSOLVE_MAX} step={DISSOLVE_STEP} value={t.dissolve.value} onChange={(v) => set(() => (t.dissolve.value = v))} />}
      <Slider label="Niche radius (µm)" min={NICHE_MIN} max={NICHE_MAX} step={NICHE_STEP} value={t.radius.value} onChange={(v) => set(() => (t.radius.value = v))} />
      {t.hasEvidence() && <Switch label="Mark positioning evidence" checked={t.evidence.value} onChange={(on) => set(() => (t.evidence.value = on))} />}
    </Section>
  );
}

export function LinkedSettings({ session }: { session: LinkedSession }): VNode {
  const a = session.state.value.appearance;
  return (
    <div id="cnx-linked-settings">
      <Section title="Appearance" info="How the cells are drawn: the size of a point (1 is the size the data set suggests) and how see-through it is. The same in every panel.">
        <Slider label="Point size" min={0.25} max={4} step={0.25} value={a.pointSize} onChange={(v) => session.setAppearance({ pointSize: v })} />
        <Slider label="Point opacity" min={0.1} max={1} step={0.05} value={a.opacity} onChange={(v) => session.setAppearance({ opacity: v })} />
        <Switch label="Cell tooltips" checked={session.tooltips.value} onChange={(on) => session.setTooltips(on)} help="The card of a cell follows the pointer. Off, the cell is still marked in the other panels, and a click still keeps its card." />
      </Section>
      <Section title="Data" info="How many of the cells are drawn, and how the colour of a number or a gene is spread. The same cells are drawn every time, and the counts follow what is drawn.">
        <Slider label="Show % of cells" min={10} max={100} step={10} value={a.pct} onChange={(v) => session.setAppearance({ pct: v })} />
        {continuous(session) && (
          <Select
            label="Colour range"
            value={String(session.colour.clip.value)}
            options={CLIPS.map((c) => ({ value: String(c), label: clipLabel(c) }))}
            onChange={(v) => {
              const c = Number(v);
              if (isClip(c)) session.setClip(c);
            }}
          />
        )}
        <Switch label="Show all panels, even without graphics hardware" checked={session.showAll.value} onChange={(on) => session.setShowAll(on)} />
        <Switch label="Highest expression on top" checked={session.genes.topFirst.value} onChange={(on) => session.genes.setTopFirst(on)} />
      </Section>
      <SpatialMapping session={session} />
      <Alignment session={session} />
      <Filters session={session} />
    </div>
  );
}
