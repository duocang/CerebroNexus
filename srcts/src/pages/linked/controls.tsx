// The controls of the Linked views page: which spaces have a panel, what colours them (one gene, a panel for each gene, three
// genes, a column), the layout of the clones, the columns and the switches (LNK-001 to LNK-006, LNK-011 to LNK-014, LNK-032,
// LNK-033, LNK-051), in the places and the words of the old Viewer (LV-03 to LV-13).
import type { VNode } from "preact";
import { MultiSelect, Select, Switch } from "@cnx/ui";
import type { Option } from "@cnx/ui";
import type { SpaceRef } from "@cnx/state";
import { GeneSelector } from "../expression/geneselector";
import { GenePanel } from "../spatial/genecontrols";
import { CLONE_LAYOUTS } from "./clone";
import { GENE_CHOICE, PANELS_CHOICE, RGB_CHOICE } from "./color";
import { PANEL_SCALES, isPanelScale } from "./genepanels";
import type { LinkedSession } from "./session";
import { TREKKER_NAME, TREKKER_SPACE } from "./space";

const COLUMN_OPTIONS: Option[] = [{ value: "auto", label: "Auto" }, ...[1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ value: String(n), label: String(n) }))];

const CROSS_HELP = "Highlight the same cell in other linked plots. Cell tooltips are controlled in Preferences; clicking and selection remain available.";

type Group = "projection" | "section" | "other";
const groupOf = (r: SpaceRef): Group => (r.kind === "projection" ? "projection" : r.kind === "section" ? "section" : "other");
const valueOf = (r: SpaceRef): string => `${r.kind}:${r.id}`;
function refOf(value: string): SpaceRef {
  const at = value.indexOf(":");
  const kind = value.slice(0, at);
  const id = value.slice(at + 1);
  return kind === "section" ? { kind: "section", id } : kind === "clonal" ? { kind: "clonal", id } : kind === "trekker" ? { kind: "trekker", id } : { kind: "projection", id };
}

/** The spaces that can be chosen in one picker: the projections (a 3-D one marked as such), the sections, or the clone and Trekker spaces. */
export function panelOptions(session: LinkedSession, group: Group | "all" = "all"): Option[] {
  const out: Option[] = [];
  if (group === "all" || group === "projection") out.push(...session.projections.map((p) => ({ value: `projection:${p.id}`, label: p.dims === 3 ? `${p.name} (3-D)` : p.name })));
  if (group === "all" || group === "section") out.push(...session.sections.map((s) => ({ value: `section:${s.id}`, label: s.name })));
  if (group === "all" || group === "other") {
    out.push(...session.receptors.map((r) => ({ value: `clonal:${r.id}`, label: r.name })));
    if (session.hasTrekker) out.push({ value: `trekker:${TREKKER_SPACE}`, label: TREKKER_NAME });
  }
  return out;
}

/** The chosen spaces with one picker's choice put in: the others of the same picker leave, the other pickers' spaces stay where they were. */
export function withChoice(chosen: readonly SpaceRef[], group: Group, values: readonly string[]): SpaceRef[] {
  const kept = chosen.filter((r) => groupOf(r) !== group || values.includes(valueOf(r)));
  const added = values.filter((v) => !chosen.some((r) => valueOf(r) === v)).map(refOf);
  return [...kept, ...added];
}

/** What the colour menu says now. */
function colourValue(session: LinkedSession): string | null {
  const mode = session.genes.mode.value;
  if (mode === "gene") return session.genePanels.on.value ? PANELS_CHOICE : GENE_CHOICE;
  if (mode === "rgb") return RGB_CHOICE;
  return session.colorColumn();
}

const COLOUR_GROUPS = { group: "Grouping variables", category: "Other categorical", number: "Continuous" } as const;

/** The colour menu under the headings of the old Viewer; a column with too many levels to colour says so in its name. */
export function colourOptions(session: LinkedSession): Option[] {
  const out: Option[] = session.choices.map((c) => ({ value: c.value, label: c.disabled === true ? `${c.label} \u2014 ${c.hint}` : c.label, group: COLOUR_GROUPS[c.kind], ...(c.disabled === true ? { disabled: true } : {}) }));
  if (session.genes.names.value !== null) {
    const group = "Gene expression";
    out.push({ value: GENE_CHOICE, label: "Gene expression", group }, { value: PANELS_CHOICE, label: "Separate panels", group }, { value: RGB_CHOICE, label: "RGB co-expression", group });
  }
  return out;
}

function Picker({ session, group, label }: { session: LinkedSession; group: Group; label: string }): VNode | null {
  const options = panelOptions(session, group);
  if (options.length === 0) return null;
  const chosen = session.state.value.panels.map((p) => p.space);
  return <MultiSelect chips tools={group === "other" ? undefined : "one"} placeholder="Select…" label={label} options={options} values={chosen.filter((r) => groupOf(r) === group).map(valueOf)} onChange={(v) => void session.setPanels(withChoice(chosen, group, v))} />;
}

/** "Rank stack" and "Expansion bands", as two buttons, when a clone panel is chosen (LV-10). */
function CloneLayout({ session }: { session: LinkedSession }): VNode | null {
  if (!session.state.value.panels.some((p) => p.space.kind === "clonal")) return null;
  return (
    <div class="cnx-segmented" role="group" aria-label="Clonal layout">
      <span class="cnx-label">Clonal layout</span>
      {CLONE_LAYOUTS.map((l) => (
        <button type="button" key={l.value} aria-pressed={session.cloneLayout.value === l.value} onClick={() => session.setCloneLayout(l.value)}>
          {l.label}
        </button>
      ))}
    </div>
  );
}

/** The menus above the canvas. */
export function LinkedControls({ session }: { session: LinkedSession }): VNode {
  const shown = session.shownPanels().length;
  return (
    <>
      <Picker session={session} group="projection" label="Projection" />
      <Picker session={session} group="section" label="Sections" />
      <Picker session={session} group="other" label="Clonal and Trekker" />
      <Select label="Split by" value={session.split.group.value?.name ?? ""} options={[{ value: "", label: "None" }, ...session.filterable.filter((c) => c.kind === "categorical").map(({ name }) => ({ label: name, value: name }))]} onChange={(v) => void session.split.choose(session, v)} />
      <Select label="Colour by" value={colourValue(session)} options={colourOptions(session)} onChange={(v) => void session.setChoice(v)} />
      <CloneLayout session={session} />
      {shown > 1 && <Select label="Columns" value={String(session.columns.value)} options={COLUMN_OPTIONS} onChange={(v) => session.setColumns(v === "auto" ? "auto" : Number(v))} />}
      <Switch label="Cross-view highlight" help={CROSS_HELP} checked={session.crossHighlight.value} onChange={(on) => session.setCrossHighlight(on)} />
    </>
  );
}

/** The gene boxes of the gene modes: the genes of "Separate panels" and how they are coloured, or the one gene, or the three (LV-05 to LV-07). */
export function LinkedGenes({ session }: { session: LinkedSession }): VNode | null {
  const names = session.genes.names.value;
  const panels = session.genePanels;
  if (!(session.genes.mode.value === "gene" && panels.on.value)) return <GenePanel session={session} />;
  if (names === null) return null;
  const chosen = panels.genes.value;
  return (
    <>
      <GeneSelector
        names={names}
        chosen={chosen}
        missing={session.genes.missing.value}
        label="Gene(s)"
        inputId="cnx-linked-genes"
        onText={(t) => session.setPanelGenes([...chosen, ...t.split(/[\s,;]+/).filter((w) => w !== "")])}
        onToggle={(g) => session.setPanelGenes(chosen.includes(g) ? chosen.filter((x) => x !== g) : [...chosen, g])}
        onClear={() => session.setPanelGenes([])}
      />
      <Select label="Panel colours" value={panels.scale.value} options={PANEL_SCALES} onChange={(v) => isPanelScale(v) && session.setPanelScale(v)} />
    </>
  );
}
