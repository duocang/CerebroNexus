// The Motif Network tab of the HLA and TCR motifs page (HLA-002 to HLA-006, HLA-007 to HLA-013, HLA-015 to HLA-018): the
// CDR3 nodes of one chain with their edges, the controls that choose what is drawn (the chain, the scope and its alleles,
// the colour), the settings drawer (appearance, cohort filters, evidence status), and a note for what must not be misread.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Manifest } from "@cnx/protocol";
import { Drawer, MultiSelect, Section, Select, Slider } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { ScatterStage, useScatter } from "../scatter/frame";
import { HlaLink } from "./link";
import { alleleLabel } from "./scope";
import type { HlaTyping, ScopeKind, ScopeSpec } from "./scope";
import type { LegendMode } from "./session";
import { NetworkSession } from "./session";
import { CARRIER, cohortFilters } from "./colourscope";
import { MAX_MOTIF, MIN_MOTIF, NODE_EXACT, NODE_SCALE_MAX, NODE_SCALE_MIN } from "./view";

export const EDGE_RULE = "Edges use Hamming distance 1 (fixed).";
export const NO_CHAIN = "This data set has no TCR chain to build a motif network from.";
export const NO_FILTERS = "No sample or grouping columns are available to filter by.";
export const NO_TYPING_NOTE = "HLA context: none loaded";
export const CANDIDATES = "Alleles shown for a motif are candidate co-occurrences, not confirmed TCR restrictions.";
export const SYNTHETIC_NOTE = "The typing is synthetic or of unknown origin: descriptive context only.";

const LEGEND_CHOICES: Array<{ value: LegendMode; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "always", label: "Always show" },
  { value: "never", label: "Hide" },
];

const SCOPES: Array<{ value: ScopeKind; label: string; hint: string }> = [
  { value: "all", label: "All cells", hint: "one graph; the allele only re-colours it" },
  { value: "allele", label: "One HLA allele", hint: "the graph of its carriers" },
  { value: "pair", label: "Class I x Class II pair", hint: "one allele of each; both classes at once" },
];

const SELECTION: Record<string, string> = {
  "association-conditioned": "Positive control - the contrast below is built in.",
  synthetic: "Fabricated fixture - nothing below is a measurement.",
  "antigen-selected": "Selected repertoire - read the contrast as suggestive, not as a test.",
};

/** What the Evidence status section says (HLA-035): where the HLA context comes from, how far it covers, and what to be careful of. */
export function evidenceLines(hla: Manifest["hla"], typing: HlaTyping | null): string[] {
  if (hla === null || hla === undefined) return [NO_TYPING_NOTE];
  const out: string[] = [];
  if (typing === null || !typing.typing) out.push(NO_TYPING_NOTE);
  else {
    const samples = hla.filters.sample ?? [];
    const typed = new Set<string>();
    for (const a of typing.alleles) for (const s of [...a.carriers, ...a.non_carriers]) typed.add(s);
    out.push(`HLA context: stored typing (${typing.source_type ?? "unknown"} source).`, `Coverage: ${typed.size} / ${samples.length} samples typed.`);
    if (typing.source_type === "synthetic" || typing.source_type === "unknown" || typing.source_type === "mixed") out.push(SYNTHETIC_NOTE);
  }
  if (hla.lineage_column !== null && !hla.lineage_declared) out.push(`Lineage column inferred: '${hla.lineage_column}'. MHC context and the Class I x Class II scope rest on it. Declare technical_info$lineage_column to pin it.`);
  if (hla.tcr_selection !== null && SELECTION[hla.tcr_selection] !== undefined) out.push(SELECTION[hla.tcr_selection] as string);
  out.push(CANDIDATES);
  return out;
}

export function MotifNetwork(props: PageProps & { link?: HlaLink }): VNode {
  const { bridge } = props;
  const link = props.link ?? new HlaLink(bridge ?? null);
  const { canvas, frame, session, failure } = useScatter<NetworkSession>(
    props,
    (m, renderer, picker, tokens) => new NetworkSession(props.dataset, m, renderer, picker, tokens, link),
    (s) => s.open(),
  );
  const [settings, setSettings] = useState(false);
  useEffect(() => setSettings(false), [props.dataset]);
  const status = session?.status.value;
  const live = session !== null && !session.empty;
  const chain = session?.current();
  const ok = chain !== undefined && chain.status === "ok";
  const counts = session?.counts.value;
  const off = session?.legendOff() ?? null;
  const spec = link.scope.value;
  const typing = link.typing.value;
  const choices = live && ok ? session.typingChoices() : null;
  const hla = live ? session.hlaDeclared() : null;
  const filters = live ? Object.entries(cohortFilters(session.manifest)) : [];
  const set = (next: Partial<ScopeSpec>) => {
    if (session === null) return;
    void session.setScope({ ...link.scope.peek(), ...next });
  };
  const firstOf = (list: readonly { allele: string }[], now: string | null): string | null => (now !== null && list.some((a) => a.allele === now) ? now : (list[0]?.allele ?? null));
  const chooseScope = (kind: ScopeKind) => {
    if (choices === null) return;
    set({ kind, allele: firstOf(choices.alleles, spec.allele), pairI: firstOf(choices.classI, spec.pairI), pairII: firstOf(choices.classII, spec.pairII) });
  };
  const colourBy = session?.colour.value ?? "";
  const shownAllele = choices === null ? null : firstOf(choices.alleles, spec.allele);
  return (
    <section class="cnx-projection cnx-hla" data-status={status ?? "loading"}>
      <div class="cnx-controls">
        {live && session.chains.length > 1 && <Select label="Chain" value={session.chain.value ?? ""} options={session.chains.map((c) => ({ value: c.id, label: c.chain }))} onChange={(v) => void session.choose(v)} />}
        {live && session.chains.length === 1 && (
          <span class="cnx-label" data-chain>
            Chain: {session.chains[0]?.chain}
          </span>
        )}
        {live && ok && choices !== null && (
          <Select
            label="Network scope:"
            value={spec.kind}
            options={SCOPES.filter((s) => s.value !== "pair" || choices.pair).map((s) => ({ value: s.value, label: s.label, hint: s.hint }))}
            onChange={(v) => chooseScope(v as ScopeKind)}
          />
        )}
        {live && ok && (
          <Select label="Colour by" value={session.colour.value} options={session.colourChoices()} onChange={(v) => session.setColour(v)} />
        )}
        {live && ok && choices !== null && (colourBy === CARRIER || spec.kind === "allele") && (
          <Select label="HLA allele" value={shownAllele} options={choices.alleles.map((a) => ({ value: a.allele, label: alleleLabel(a) }))} onChange={(v) => set({ allele: v })} />
        )}
        {live && ok && choices !== null && spec.kind === "pair" && (
          <>
            <Select label="Class I allele (CD8 cells)" value={firstOf(choices.classI, spec.pairI)} options={choices.classI.map((a) => ({ value: a.allele, label: alleleLabel(a) }))} onChange={(v) => set({ pairI: v })} />
            <Select label="Class II allele (CD4 cells, HLA-DRB1)" value={firstOf(choices.classII, spec.pairII)} options={choices.classII.map((a) => ({ value: a.allele, label: alleleLabel(a) }))} onChange={(v) => set({ pairII: v })} />
          </>
        )}
        {live && ok && (
          <>
            <Slider label="Minimum motif size (nodes)" min={MIN_MOTIF} max={MAX_MOTIF} step={1} value={session.minSize.value} onChange={(v) => session.setMinSize(v)} />
            <span class="cnx-readout" role="status" data-readout>
              {counts === undefined ? "" : `${counts.motifs.toLocaleString("en-US")} motifs, ${counts.nodes.toLocaleString("en-US")} nodes, ${counts.edges.toLocaleString("en-US")} edges`}
            </span>
            <label class="cnx-check">
              <input type="checkbox" checked={session.unconnected.value} onChange={(e) => session.setUnconnected((e.currentTarget as HTMLInputElement).checked)} /> Show unconnected CDR3s
            </label>
            <button type="button" class="cnx-settings-button" aria-haspopup="dialog" onClick={() => setSettings(true)}>
              Settings
            </button>
          </>
        )}
      </div>
      {live && ok && session.notes.value.length > 0 && (
        <div class="cnx-scope-notes" data-scope-notes>
          {session.notes.value.map((n) => (
            <p key={n.text} class={n.tone === "error" ? "cnx-error" : n.tone === "warn" ? "cnx-warning" : "cnx-hint"} data-tone={n.tone}>
              {n.text}
            </p>
          ))}
        </div>
      )}
      {session !== null && session.empty && (
        <p class="cnx-hint" data-empty="hla">
          {NO_CHAIN}
        </p>
      )}
      {live && session.message.value !== null && (
        <p class="cnx-hint" data-message="hla">
          {session.message.value}
        </p>
      )}
      {live && ok && (
        <Drawer open={settings} title="Settings" movable onClose={() => setSettings(false)}>
          <Section title="Appearance" info="How the network is drawn: whether it has a legend, and how large the nodes are. The area of a node is proportional to the cells it stands for, up to a cap.">
            <div class="cnx-radio-row" role="radiogroup" aria-label="Legend">
              <span class="cnx-label">Legend</span>
              {LEGEND_CHOICES.map((c) => (
                <label key={c.value} class="cnx-check">
                  <input type="radio" name="hla-legend" value={c.value} checked={session.legendMode.value === c.value} onChange={() => session.setLegendMode(c.value)} /> {c.label}
                </label>
              ))}
            </div>
            <Slider label="Node size" min={NODE_SCALE_MIN} max={NODE_SCALE_MAX} step={0.1} value={session.nodeScale.value} onChange={(v) => session.setNodeScale(v)} />
          </Section>
          <Section title="Group filters" info="Select sample or metadata levels to define the cohort used by the motif network. Filters are combined with AND across grouping variables; a variable with nothing chosen keeps all its levels.">
            {filters.length === 0 ? (
              <p class="cnx-hint">{NO_FILTERS}</p>
            ) : (
              filters.map(([column, levels]) => {
                const chosen = spec.cohort[column] ?? [];
                return (
                  <MultiSelect
                    key={column}
                    label={column}
                    options={levels.map((l) => ({ value: l, label: l }))}
                    values={chosen.length === 0 ? levels : chosen}
                    onChange={(values) => {
                      const cohort = { ...spec.cohort };
                      if (values.length === 0 || values.length >= levels.length) delete cohort[column];
                      else cohort[column] = values;
                      set({ cohort });
                    }}
                  />
                );
              })
            )}
            {session.cohortText.value !== null && (
              <p class="cnx-hint" data-cohort-line>
                {session.cohortText.value}
              </p>
            )}
          </Section>
          <Section title="Evidence status" info="Where the HLA context comes from, how far it covers the samples, and what to be careful of when reading it.">
            {evidenceLines(hla, typing).map((t) => (
              <p key={t} class="cnx-hint">
                {t}
              </p>
            ))}
          </Section>
        </Drawer>
      )}
      <ScatterStage session={live && ok ? session : null} canvas={canvas} frame={frame} failure={failure} bridge={bridge} table={false} />
      {live && ok && (
        <p class="cnx-note" data-note="hla">
          {EDGE_RULE} Node area is proportional to the {session.unitNoun()} it stands for up to {NODE_EXACT} of them; larger nodes are drawn the same size, so do not compare them by size.
          {off === null ? "" : ` ${off}`}
        </p>
      )}
    </section>
  );
}
