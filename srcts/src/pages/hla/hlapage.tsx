// The HLA and TCR motifs page (HLA-001, HLA-039): the tabs the data set can show. The Motif Network is the first; the
// HLA association and QC tabs R serves are the second, as one tab that holds the page R writes (`rPage`), and more
// tabs are added to `TABS` by the pages that make them.
import type { VNode } from "preact";
import { useState } from "preact/hooks";
import type { PageProps } from "../shell/shell";
import { RPage } from "../stats/rpage";
import { MotifNetwork } from "./motifnetwork";

export const SUBTITLE = "Exploratory HLA context and association — not inferred restriction.";

export interface HlaTab {
  id: string;
  render: (props: PageProps) => VNode;
}

export const TABS: readonly HlaTab[] = [
  { id: "Motif Network", render: (p) => <MotifNetwork {...p} /> },
  { id: "Association and QC", render: (p) => <RPage page="hla_tcr_motifs" {...p} /> },
];

export function HlaPage(props: PageProps): VNode {
  const [tab, setTab] = useState<string>(TABS[0]?.id ?? "");
  const mine = TABS.find((t) => t.id === tab);
  return (
    <section class="cnx-hla-page">
      <p class="cnx-subtitle" data-subtitle="hla">
        {SUBTITLE}
      </p>
      {TABS.length > 1 && (
        <div class="cnx-tabs" role="tablist" aria-label="HLA and TCR motifs">
          {TABS.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} data-tab={t.id} onClick={() => setTab(t.id)}>
              {t.id}
            </button>
          ))}
        </div>
      )}
      {mine !== undefined && mine.render(props)}
    </section>
  );
}
