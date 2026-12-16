// The Motif Network tab of the HLA and TCR motifs page (HLA-002 to HLA-006, HLA-007 to HLA-013, HLA-015 to HLA-018): the
// CDR3 nodes of one chain with their edges, the controls above the picture that choose what is drawn (the chain, the
// scope and its alleles, the colour), the settings drawer with the four sections of the old page (Appearance, Analysis,
// Group filters, Evidence status), and a note for what must not be misread.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";
import { Drawer, MultiSelect, Section, Select, SettingsButton, ShareButton, ShareDialog, Slider } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { ScatterStage, useScatter } from "../scatter/frame";
import { AppearanceInfo, APPEARANCE_TITLE, EVIDENCE_TITLE, EvidenceInfo, GROUP_FILTERS_TITLE, GroupFiltersInfo } from "./guide";
import { EvidenceStatus } from "./evidence";
import { downloadNetworkPng } from "./exportpng";
import { HlaLink } from "./link";
import { alleleLabel, alleleHint } from "./scope";
import type { ScopeKind, ScopeSpec } from "./scope";
import type { LegendMode } from "./session";
import { AUTO_LEGEND_MOTIFS, NetworkSession } from "./session";
import { CARRIER, cohortFilters } from "./colourscope";
import { MAX_LEVELS } from "./colouring";
import { MAX_MOTIF, MIN_MOTIF, NODE_EXACT, NODE_SCALE_MAX, NODE_SCALE_MIN } from "./view";

export const EDGE_RULE = "Edges use Hamming distance 1 (fixed).";
export const NO_CHAIN = "This data set has no TCR chain to build a motif network from.";
export const NO_FILTERS = "No sample or grouping columns are available to filter by.";
export const CLASS_II_ONLY = "Class II here means HLA-DRB1 only. DQ and DP are alpha/beta heterodimers and need pairing rules this version does not have.";
export const OUTSIDE_COHORT = "The network was built on the recommended initial cohort: samples outside it have no nodes in it.";

const LEGEND_CHOICES: Array<{ value: LegendMode; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "always", label: "Always show" },
  { value: "never", label: "Hide" },
];

const LEGEND_NOTE = `Auto hides it only when colouring by motif cluster with more than ${AUTO_LEGEND_MOTIFS} motifs, where the numbers are arbitrary and the swatches map to nothing. Every other colouring always keeps its key.`;
const SCALE_NOTE = "Display only: it scales every node and the size cap by the same factor, so a node's area still reads as its count. A dense network can otherwise draw as one blob, a sparse one as specks.";

const SCOPES: Array<{ value: ScopeKind; label: string; hint: string }> = [
  { value: "all", label: "All cells", hint: "one graph; the allele only re-colours it" },
  { value: "allele", label: "One HLA allele", hint: "rebuild the graph on its carriers" },
  { value: "pair", label: "Class I x Class II pair", hint: "one allele of each; both classes at once" },
];

export function MotifNetwork(props: PageProps & { link?: HlaLink }): VNode {
  const { bridge } = props;
  const link = props.link ?? new HlaLink(bridge ?? null);
  const { canvas, frame, session, failure, flush } = useScatter<NetworkSession>(
    props,
    (m, renderer, picker, tokens) => new NetworkSession(props.dataset, m, renderer, picker, tokens, link),
    (s) => s.open(),
  );
  const [settings, setSettings] = useState(false);
  const [sharing, setSharing] = useState(false);
  useEffect(() => setSettings(false), [props.dataset]);
  const status = session?.status.value;
  const live = session !== null && !session.empty;
  const chain = session?.current();
  const ok = chain !== undefined && chain.status === "ok";
  const spec = link.scope.value;
  const typing = link.typing.value;
  const choices = live && ok ? session.typingChoices() : null;
  const hla = live ? session.hlaDeclared() : null;
  const filters = live ? Object.entries(cohortFilters(session.manifest)) : [];
  const dropped = hla === null ? [] : Object.entries(hla.color_levels).filter(([, levels]) => levels > MAX_LEVELS).map(([name]) => name);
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
  const alleleOptions = (list: readonly Parameters<typeof alleleLabel>[0][]) => list.map((a) => ({ value: a.allele, label: alleleLabel(a), hint: alleleHint(a) }));
  const png = (): void => {
    const el = canvas.current;
    if (session !== null && el !== null) void downloadNetworkPng(session, el, flush, window.devicePixelRatio || 1);
  };
  const off = session?.legendOff() ?? null;
  const counts = session?.counts.value;
  return (
    <section class="cnx-projection cnx-hla" data-status={status ?? "loading"}>
      <div class="cnx-controls">
        {live && session.chains.length > 1 && <Select label="Chain" value={session.chain.value ?? ""} options={session.chains.map((c) => ({ value: c.id, label: c.chain }))} onChange={(v) => void session.choose(v)} />}
        {live && session.chains.length === 1 && (
          <span class="cnx-label" data-chain>
            <b>Chain: </b>
            {session.chains[0]?.chain}
          </span>
        )}
        {live && ok && choices !== null && (
          <Select
            label="Network scope:"
            stacked
            value={spec.kind}
            options={SCOPES.filter((s) => s.value !== "pair" || choices.pair).map((s) => ({ value: s.value, label: s.label, hint: s.hint }))}
            onChange={(v) => chooseScope(v as ScopeKind)}
          />
        )}
        {live && ok && <Select label="Colour by" stacked value={session.colour.value} options={session.colourChoices()} onChange={(v) => session.setColour(v)} />}
        {live && ok && choices !== null && (colourBy === CARRIER || spec.kind === "allele") && (
          <Select label="HLA allele" stacked value={shownAllele} options={alleleOptions(choices.alleles)} onChange={(v) => set({ allele: v })} />
        )}
        {live && ok && choices !== null && spec.kind === "pair" && (
          <>
            <Select label="Class I allele (CD8 side):" stacked value={firstOf(choices.classI, spec.pairI)} options={alleleOptions(choices.classI)} onChange={(v) => set({ pairI: v })} />
            <Select label="Class II allele (CD4 side):" stacked value={firstOf(choices.classII, spec.pairII)} options={alleleOptions(choices.classII)} onChange={(v) => set({ pairII: v })} />
            <p class="cnx-hint cnx-class-two-note">{CLASS_II_ONLY}</p>
          </>
        )}
        {live && ok && (
          <span class="cnx-toolbar-actions">
            <SettingsButton open={settings} onClick={() => setSettings(true)} />
            <ShareButton onClick={() => setSharing(true)} />
          </span>
        )}
      </div>
      <ShareDialog open={sharing} onClose={() => setSharing(false)} onPng={png} />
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
          <Section title="Appearance" infoNode={<AppearanceInfo />} infoTitle={APPEARANCE_TITLE}>
            <div class="cnx-radio-row" role="radiogroup" aria-label="Legend">
              <span class="cnx-label">Legend</span>
              {LEGEND_CHOICES.map((c) => (
                <label key={c.value} class="cnx-check">
                  <input type="radio" name="hla-legend" value={c.value} checked={session.legendMode.value === c.value} onChange={() => session.setLegendMode(c.value)} /> {c.label}
                </label>
              ))}
            </div>
            <p class="cnx-hint cnx-note-small">{LEGEND_NOTE}</p>
            <Slider label="Node size" min={NODE_SCALE_MIN} max={NODE_SCALE_MAX} step={0.1} value={session.nodeScale.value} onChange={(v) => session.setNodeScale(v)} />
            <p class="cnx-hint cnx-note-small">{SCALE_NOTE}</p>
          </Section>
          <Section title="Analysis">
            <Slider label="Minimum motif size (nodes)" min={MIN_MOTIF} max={MAX_MOTIF} step={1} value={session.minSize.value} onChange={(v) => session.setMinSize(v)} />
            {session.notes.value.length > 0 && (
              <div class="cnx-scope-notes" data-scope-notes>
                {session.notes.value.map((n) => (
                  <p key={n.text} class={n.tone === "error" ? "cnx-error cnx-note-small" : n.tone === "warn" ? "cnx-warning cnx-note-small" : "cnx-hint cnx-note-small"} data-tone={n.tone}>
                    {n.text}
                  </p>
                ))}
              </div>
            )}
            <p class="cnx-readout" role="status" data-readout>
              {counts === undefined ? "" : `${counts.motifs.toLocaleString("en-US")} motifs, ${counts.nodes.toLocaleString("en-US")} nodes, ${counts.edges.toLocaleString("en-US")} edges`}
            </p>
            <label class="cnx-check" title={session.canRebuild() ? "Separate identical CDR3s with different V genes." : "Changing this setting requires the source repertoire."}>
              <input type="checkbox" data-by-v checked={session.link.split.value} disabled={!session.canRebuild()} onChange={(e) => void session.setSplit(e.currentTarget.checked)} /> Split motifs by V gene
            </label>
            <label class="cnx-check">
              <input type="checkbox" checked={session.unconnected.value} onChange={(e) => session.setUnconnected((e.currentTarget as HTMLInputElement).checked)} /> Show unconnected CDR3s
            </label>
            {dropped.length > 0 && <p class="cnx-hint cnx-note-small">{`${dropped.join(", ")} not offered above: more than ${MAX_LEVELS} levels, which colour cannot show on a network. Still on the node tooltips.`}</p>}
            <p class="cnx-hint cnx-note-small">{EDGE_RULE}</p>
          </Section>
          <Section title="Group filters" infoNode={<GroupFiltersInfo />} infoTitle={GROUP_FILTERS_TITLE}>
            {filters.length === 0 ? (
              <p class="cnx-hint">{NO_FILTERS}</p>
            ) : (
              filters.map(([column, levels]) => {
                const chosen = spec.cohort[column] ?? levels;
                return (
                  <MultiSelect
                    key={column}
                    label={column}
                    options={levels.map((l) => ({ value: l, label: l }))}
                    values={chosen}
                    onChange={(values) => {
                      const cohort = { ...spec.cohort };
                      if (values.length >= levels.length) delete cohort[column];
                      else cohort[column] = values;
                      set({ cohort });
                    }}
                  />
                );
              })
            )}
            {session.cohortText.value !== null && (
              <p class={session.cohortRecommended.value ? "cnx-warning cnx-note-small" : "cnx-hint cnx-note-small"} data-cohort-line data-recommended={session.cohortRecommended.value}>
                {session.cohortText.value}
              </p>
            )}
            {!session.canRebuild() && hla !== null && hla.initial_samples.length < (hla.filters.sample?.length ?? 0) && <p class="cnx-hint cnx-note-small">{OUTSIDE_COHORT}</p>}
          </Section>
          <Section title="Evidence status" infoNode={<EvidenceInfo />} infoTitle={EVIDENCE_TITLE}>
            <EvidenceStatus uploaded={link.uploaded} hla={hla} typing={typing} uploads={props.uploadSlot !== undefined && props.uploadSlot !== null} />
          </Section>
        </Drawer>
      )}
      <ScatterStage session={live && ok ? session : null} canvas={canvas} frame={frame} failure={failure} bridge={bridge} table={false} selectionFocused={session?.focusFrom.value != null} />
      {live && ok && (
        <p class="cnx-note" data-note="hla">
          Node AREA is proportional to the number of {session.unitNoun()} carrying that CDR3, up to {NODE_EXACT}; above that every node is the same size — read the tooltip for the exact count.
          {off === null ? "" : ` ${off}`}
        </p>
      )}
    </section>
  );
}
