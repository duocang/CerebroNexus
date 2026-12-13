// The HLA and TCR motifs page (HLA-001, HLA-039): the title with its Info button, the subtitle, and the four tabs of the old
// Viewer in one row. The Motif Network and the Network data are drawn by the browser (HLA-020 to HLA-022); HLA
// Associations and Data & QC are the statistics R serves, one page (`rPage`) whose own tab is chosen from this row.
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import type { PageProps } from "../shell/shell";
import { PageHeader } from "../scatter/pageheader";
import { RPage } from "../stats/rpage";
import { HlaLink } from "./link";
import { MotifNetwork } from "./motifnetwork";
import { NetworkData } from "./networktable";

export const SUBTITLE = "Exploratory HLA context and association — not inferred restriction.";

export interface HlaTab {
  id: string;
  /** The value of the radio of the R page that shows it, for a tab that R serves. */
  r?: string;
  render: (props: PageProps, link: HlaLink) => VNode;
}

/** The page R serves, with its own row of tabs set to `rid`. */
function HlaStats({ rid, ...props }: PageProps & { rid: string }): VNode {
  useEffect(() => {
    const block = document.getElementById("cnx-stat-hla_tcr_motifs");
    const radio = block?.querySelector<HTMLInputElement>(`input[type="radio"][name$="-tab"][value="${rid}"]`) ?? null;
    if (radio === null || radio.checked) return;
    radio.checked = true;
    radio.dispatchEvent(new Event("change", { bubbles: true }));
  }, [rid]);
  return <RPage page="hla_tcr_motifs" {...props} />;
}

export const TABS: readonly HlaTab[] = [
  { id: "Motif Network", render: (p, link) => <MotifNetwork {...p} link={link} /> },
  { id: "Network data", render: (p, link) => <NetworkData {...p} link={link} /> },
  { id: "HLA Associations", r: "associations", render: (p) => <HlaStats rid="associations" {...p} /> },
  { id: "Data & QC", r: "data_qc", render: (p) => <HlaStats rid="data_qc" {...p} /> },
];

const GUIDE: Array<{ title: string; text: string }> = [
  { title: "Motif Network", text: "Every node is one CDR3 of the chain; two CDR3s are joined when they differ in exactly one letter (Hamming distance 1, fixed). A connected group is a motif. The area of a node follows the cells it stands for, up to a cap. The scope chooses which cells the network is made of: all of them, the carriers of one allele, or CD8 cells of a Class I carrier together with CD4 cells of a Class II carrier. A motif can have a CDR3 pair more than one letter apart, so the most mismatches is given on the card." },
  { title: "Network data", text: "The rows behind the picture: one row per node, or one row per cell (analysis unit). The rows follow the chain, the scope, the cohort, the smallest motif size and the nodes selected on the Motif Network." },
  { title: "HLA Associations", text: "Locks one motif or CDR3 of the network of all cells and counts the carriers and non-carriers of an allele that have it. Descriptive overlap only: no p-value and no restriction claim." },
  { title: "Data & QC", text: "Where the HLA typing comes from, which samples it covers, how samples map to analysis units, and what is wrong with the typing." },
];

export function HlaPage(props: PageProps): VNode {
  const [tab, setTab] = useState<string>(TABS[0]?.id ?? "");
  // what the tabs share lasts as long as the page and the data set are the same
  const link = useMemo(() => new HlaLink(props.bridge ?? null), [props.dataset]);
  const mine = TABS.find((t) => t.id === tab);
  const info = {
    title: "HLA & TCR Motifs — guide",
    body: (
      <>
        <p class="cnx-warning">
          <b>This page reports co-occurrence, not restriction.</b> It shows how TCR motifs and the HLA alleles donors happen to carry turn up together. That cannot establish that an allele restricts a receptor.
        </p>
        {GUIDE.map((g) => (
          <section key={g.title}>
            <h4>{g.title}</h4>
            <p>{g.text}</p>
          </section>
        ))}
      </>
    ),
  };
  return (
    <section class="cnx-hla-page">
      <PageHeader title="HLA & TCR Motifs" subtitle={SUBTITLE} subtitleId="hla" info={info} />
      <div class="cnx-tabs" role="tablist" aria-label="HLA and TCR motifs">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} data-tab={t.id} onClick={() => setTab(t.id)}>
            {t.id}
          </button>
        ))}
      </div>
      {mine !== undefined && mine.render(props, link)}
    </section>
  );
}
