// The charts under the picture of the Gene expression page (EXP-021 to EXP-023)
// and the card of a gene of the list (EXP-005). The drawing is the charts
// module's; this file puts them in boxes and tells the session when they are
// in view.
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { Chart, drawChart } from "@cnx/charts";
import type { ChartSpec } from "@cnx/charts";
import { chartHost } from "@cnx/render";
import { readChartStyle, Section, Select, THEME_EVENT } from "@cnx/ui";
import type { Made } from "./summary";
import type { ExpressionSummary } from "./summarysession";
import { previewBars } from "./preview";
import type { Preview } from "./preview";

/** The size of the little histogram of a gene's card, in pixels. */
const PREVIEW_WIDTH = 220;
const PREVIEW_HEIGHT = 90;

function useChartStyle() {
  const [style, setStyle] = useState(() => readChartStyle());
  useEffect(() => {
    const again = (): void => setStyle(readChartStyle());
    document.addEventListener(THEME_EVENT, again);
    return () => document.removeEventListener(THEME_EVENT, again);
  }, []);
  return style;
}

function Plot({ made, style, name, empty }: { made: Made<ChartSpec>; style: ReturnType<typeof readChartStyle>; name: string; empty: string }): VNode {
  return (
    <div class="cnx-summary-chart" style={{ height: `${made.height}px` }}>
      <Chart spec={made.spec} style={style} host={chartHost} filename={name} empty={empty} />
    </div>
  );
}

export function SummaryView({ summary }: { summary: ExpressionSummary }): VNode {
  const root = useRef<HTMLDivElement>(null);
  const style = useChartStyle();
  // nothing is made while the charts are not on screen
  useEffect(() => {
    const el = root.current;
    if (el === null) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      summary.setVisible(true);
      return undefined;
    }
    const watch = new IntersectionObserver((entries) => summary.setVisible(entries.some((e) => e.isIntersecting)));
    watch.observe(el);
    return () => watch.disconnect();
  }, [summary]);
  const bars = summary.bars.value;
  const byGroup = summary.byGroup.value;
  const inSelection = summary.inSelection.value;
  return (
    <div class="cnx-summary" ref={root} aria-busy={summary.busy.value > 0}>
      {bars !== null && (
        <Section title="Expression levels by gene" info="Mean log-normalised expression across the cells that are drawn, for up to 50 of the chosen genes. It is shown when at least two genes are chosen.">
          <Plot made={bars} style={style} name="expression-by-gene" empty="No gene" />
        </Section>
      )}
      {byGroup !== null && (
        <Section title="Expression levels by group" info="Log-normalised expression of each level of a group. The mean mode averages the chosen genes for each cell; separate panels and RGB keep a panel for each gene or channel.">
          <Select label="Group" value={summary.column.value} options={summary.columns.map((c) => ({ value: c, label: c }))} onChange={(c) => summary.setColumn(c)} />
          <Plot made={byGroup} style={style} name="expression-by-group" empty="No cell" />
        </Section>
      )}
      {inSelection !== null && (
        <Section title="Expression levels in selected cells" info="Compares the selected cells with the others that are drawn. The mean mode averages the chosen genes for each cell; separate panels and RGB keep a panel for each gene or channel.">
          <Plot made={inSelection} style={style} name="expression-in-selection" empty="No cell" />
        </Section>
      )}
      {summary.error.value !== null && (
        <p class="cnx-error" role="alert">
          Unable to draw the charts: {summary.error.value}
        </p>
      )}
    </div>
  );
}

/** The card beside the gene list: how the gene is spread over the cells that are drawn. */
export function PreviewCard({ preview }: { preview: Preview }): VNode {
  const style = useChartStyle();
  const svg = drawChart(previewBars(preview, style.title), PREVIEW_WIDTH, PREVIEW_HEIGHT, { style }).svg;
  const share = preview.n === 0 ? 0 : (preview.nonzero / preview.n) * 100;
  return (
    <div class="cnx-gene-preview" role="status" aria-label={`Preview of ${preview.gene}`}>
      <strong>{preview.gene}</strong>
      <div class="cnx-gene-preview-facts">
        <span>max {Number(preview.max.toPrecision(4))}</span>
        <span>mean {Number(preview.mean.toPrecision(3))}</span>
        <span>
          {preview.nonzero.toLocaleString("en-US")} of {preview.n.toLocaleString("en-US")} cells ({share.toFixed(1)}%)
        </span>
      </div>
      {preview.nonzero > 0 ? <div class="cnx-gene-preview-bars" dangerouslySetInnerHTML={{ __html: svg }} /> : <p class="cnx-muted">No cell that is drawn has a value above zero.</p>}
    </div>
  );
}
