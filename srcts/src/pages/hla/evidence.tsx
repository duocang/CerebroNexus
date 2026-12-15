// The Evidence status section of the settings drawer (HLA-035), in the words of the old page: where the HLA context
// comes from, how far it covers the samples, and what to be careful of when reading it.
import type { VNode } from "preact";
import type { Manifest } from "@cnx/protocol";
import type { HlaTyping } from "./scope";

export const NO_TYPING_NOTE = "none loaded";
export const CANDIDATES = "Alleles shown for a motif are candidate co-occurrences, not confirmed TCR restrictions.";
export const SYNTHETIC_NOTE = "Contains synthetic / unknown-provenance typing: descriptive context only.";
export const MOTIF_ONLY = "Motif network uses cell-type / sample colouring only.";
export const UPLOAD_TO_ENABLE = "Upload HLA typing in Data & QC to enable donor-level HLA context.";
export const NONE_STORED = "No HLA typing is stored in this data set.";

/** What a declared way of selecting the receptors says on every tab (HLA-023): its headline. */
export const SELECTION: Record<string, string> = {
  "association-conditioned": "Positive control - the contrast below is built in.",
  synthetic: "Fabricated fixture - nothing below is a measurement.",
  "antigen-selected": "Selected repertoire - read the contrast as suggestive, not as a test.",
};

export const inferredLineage = (column: string): string => `Lineage column inferred: '${column}'. MHC context and the Class I x Class II scope rest on it. Declare technical_info$lineage_column to pin it.`;

const small = (text: string, tone: "muted" | "warning"): VNode => (
  <p key={text} class={tone === "warning" ? "cnx-warning cnx-evidence-note" : "cnx-hint cnx-evidence-note"}>
    {text}
  </p>
);

export interface EvidenceProps {
  hla: Manifest["hla"];
  typing: HlaTyping | null;
  /** The app lets visitors upload a typing. */
  uploads: boolean;
  uploaded?: boolean;
}

export function EvidenceStatus({ hla, typing, uploads, uploaded }: EvidenceProps): VNode {
  const lineage = hla !== null && hla !== undefined && hla.lineage_column !== null && !hla.lineage_declared ? small(inferredLineage(hla.lineage_column), "warning") : null;
  const caveat = hla !== null && hla !== undefined && hla.tcr_selection !== null && SELECTION[hla.tcr_selection] !== undefined ? SELECTION[hla.tcr_selection] : undefined;
  if (typing === null || !typing.stored) {
    return (
      <div data-evidence="none">
        <p>
          <b>HLA context: </b>
          {NO_TYPING_NOTE}
        </p>
        {small(`${MOTIF_ONLY} ${uploads ? UPLOAD_TO_ENABLE : NONE_STORED}`, "muted")}
        {lineage}
      </div>
    );
  }
  const source = typing.sources.length > 0 ? typing.sources.join(", ") : (typing.source_type ?? "unknown");
  const synthetic = typing.sources.some((s) => s === "synthetic" || s === "unknown") || typing.source_type === "synthetic" || typing.source_type === "unknown";
  return (
    <div data-evidence="typing">
      <p>
        <b>HLA context source: </b>
        {uploaded ? "session override" : "stored"} ({source})
      </p>
      <p>{`Coverage: ${typing.covered} / ${typing.n_samples} IR samples typed.`}</p>
      {synthetic && small(SYNTHETIC_NOTE, "warning")}
      {lineage}
      {typing.reason !== null && (
        <>
          <p class="cnx-warning cnx-evidence-note">
            <b>No allele can be analysed here.</b>
          </p>
          {small(typing.reason, "muted")}
        </>
      )}
      {caveat !== undefined && (
        <p class="cnx-warning cnx-evidence-note">
          <b>{caveat}</b>
        </p>
      )}
      {small(CANDIDATES, "muted")}
    </div>
  );
}
