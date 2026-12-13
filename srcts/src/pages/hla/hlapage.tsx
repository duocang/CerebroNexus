// The HLA and TCR motifs page (HLA-001, HLA-039): the tabs the data set can show. The Motif Network is the first; the
// Network data tab is the second (HLA-020 to HLA-022), and the HLA association and QC tabs R serves are the last, as one
// tab that holds the page R writes (`rPage`). More tabs are added to `TABS` by the pages that make them.
import type { VNode } from "preact";
import { useMemo, useState } from "preact/hooks";
import type { PageProps } from "../shell/shell";
import { RPage } from "../stats/rpage";
import { HlaLink } from "./link";
import { MotifNetwork } from "./motifnetwork";
import { NetworkData } from "./networktable";

export const SUBTITLE = "Exploratory HLA context and association — not inferred restriction.";

export interface HlaTab {
  id: string;
  render: (props: PageProps, link: HlaLink) => VNode;
}

export const TABS: readonly HlaTab[] = [
  { id: "Motif Network", render: (p, link) => <MotifNetwork {...p} link={link} /> },
  { id: "Network data", render: (p, link) => <NetworkData {...p} link={link} /> },
  { id: "Association and QC", render: (p) => <RPage page="hla_tcr_motifs" {...p} /> },
];

export function HlaPage(props: PageProps): VNode {
  const [tab, setTab] = useState<string>(TABS[0]?.id ?? "");
  // what the tabs share lasts as long as the page and the data set are the same
  const link = useMemo(() => new HlaLink(), [props.dataset]);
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
      {mine !== undefined && mine.render(props, link)}
    </section>
  );
}
