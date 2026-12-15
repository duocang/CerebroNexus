// The HLA and TCR motifs page (HLA-001, HLA-039): the title with its Info button, the subtitle, and the four tabs of the old
// Viewer in one row. The Motif Network and the Network data are drawn by the browser (HLA-020 to HLA-022); HLA
// Associations and Data & QC are the statistics R serves, one page (`rPage`) whose own tab is chosen from this row.
import type { VNode } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import { PageHeader } from "@cnx/ui";
import type { PageProps } from "../shell/shell";
import { RPage } from "../stats/rpage";
import { guideInfo } from "./guide";
import { HlaLink } from "./link";
import { MotifNetwork } from "./motifnetwork";
import "./hla.css";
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
  { id: "Motif Network", render: (p, link) => <MotifNetwork key={link.revision.value} {...p} link={link} /> },
  { id: "Network data", render: (p, link) => <NetworkData key={link.revision.value} {...p} link={link} /> },
  { id: "HLA Associations", r: "associations", render: (p) => <HlaStats rid="associations" {...p} /> },
  { id: "Data & QC", r: "data_qc", render: (p) => <HlaStats rid="data_qc" {...p} /> },
];

export function HlaPage(props: PageProps): VNode {
  const [tab, setTab] = useState<string>(TABS[0]?.id ?? "");
  // R keeps the statistics block mounted between tabs. Read the current
  // summary on return too, without retaining an upload across data sets.
  const link = useMemo(() => new HlaLink(props.bridge ?? null), [props.dataset]);
  useEffect(() => {
    const output = document.getElementById("hla_tcr_motifs-network_override");
    if (!output) return;
    let previous = "";
    const read = () => {
      const summary = output.textContent ?? "";
      if (summary === previous) return;
      previous = summary;
      if (summary) {
        try {
          const value = JSON.parse(summary) as { fingerprint?: string; context?: unknown };
          if (value.fingerprint === props.dataset.fingerprint) return link.setOverride(value.context);
        } catch {
          // A Shiny diagnostic is not a typing summary.
        }
      }
      link.setOverride();
    };
    const observer = new MutationObserver(read);
    observer.observe(output, { childList: true, characterData: true, subtree: true });
    read();
    return () => observer.disconnect();
  }, [link, props.dataset]);
  const [showPackage, setShowPackage] = useState(false);
  useEffect(() => {
    if (!showPackage || tab !== "HLA Associations") return;
    const field = document.getElementById("hla_tcr_motifs-pkg_min");
    if (!field) return;
    const visible = new ResizeObserver(() => {
      if (!field.getClientRects().length) return;
      visible.disconnect();
      field.focus();
      field.closest(".cnx-hla-section")?.scrollIntoView({ block: "nearest" });
    });
    visible.observe(field);
    return () => visible.disconnect();
  }, [showPackage, tab]);
  function sendNetworkSettings(download: boolean) {
    const request = document.getElementById("hla_tcr_motifs-network_settings");
    if (request instanceof HTMLInputElement && link.chain.value !== null) {
      request.value = JSON.stringify({
        fingerprint: props.dataset.fingerprint,
        chain_id: link.chain.value,
        min: link.minSize.value,
        isolated: link.unconnected.value,
        download,
        click: Date.now(),
      });
      request.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  const mine = TABS.find((t) => t.id === tab);
  return (
    <section class="cnx-hla-page" data-package-first={showPackage ? "" : undefined}>
      <PageHeader title="HLA & TCR Motifs" subtitle={SUBTITLE} info={guideInfo()} />
      <div class="cnx-tabs" role="tablist" aria-label="HLA and TCR motifs">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} data-tab={t.id} onClick={() => {
            if (t.id === "HLA Associations" && (tab === "Motif Network" || tab === "Network data")) {
              sendNetworkSettings(false);
            }
            setShowPackage(false);
            setTab(t.id);
          }}>
            {t.id}
          </button>
        ))}
      </div>
      {mine !== undefined && mine.render(props, link)}
      {tab === "Motif Network" && props.bridge != null && (
        <div class="cnx-result-downloads">
          <button type="button" onClick={() => {
            sendNetworkSettings(true);
            setShowPackage(true);
            setTab("HLA Associations");
          }}>Download analysis (tables + manifest)…</button>
          <span class="cnx-hint">Review the export settings before downloading.</span>
        </div>
      )}
    </section>
  );
}
