// The charts under the picture of the Gene expression page (EXP-021 to EXP-023)
// and the card of a gene of the list (EXP-005). The drawing is the charts
// module's; this file puts them in boxes and tells the session when they are
// in view.
import { useEffect, useRef, useState } from "preact/hooks";
import type { VNode } from "preact";
import { Chart, drawChart } from "@cnx/charts";
import type { ChartSpec } from "@cnx/charts";
import { chartHost } from "@cnx/render";
import { Box, readChartStyle, Select, THEME_EVENT } from "@cnx/ui";
import { BY_GENE_INFO, BY_GROUP_INFO, IN_SELECTED_INFO, PLOT_INFO, PLOT_TITLE } from "./info";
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
  const byVariable = summary.byVariable.value;
  // the boxes in the order of the old page: the selection first, then by group, then by gene
  return (
    <div class="cnx-summary" ref={root} aria-busy={summary.busy.value > 0}>
      {byVariable !== null && (
        <Box title={PLOT_TITLE} info={PLOT_INFO}>
          <Select label="Variable to compare:" value={summary.variableColumn.value} options={summary.variables.map((c) => ({ value: c, label: c }))} onChange={(c) => summary.setVariable(c)} />
          <Plot made={byVariable} style={style} name="expression-selected-cells" empty="No cell" />
        </Box>
      )}
      {inSelection !== null && (
        <Box title="Expression levels in selected cells" info={IN_SELECTED_INFO}>
          <Plot made={inSelection} style={style} name="expression-in-selection" empty="No cell" />
        </Box>
      )}
      {byGroup !== null && (
        <Box title="Expression levels by group" info={BY_GROUP_INFO}>
          <Select label="Select a group to show expression by:" value={summary.column.value} options={summary.columns.map((c) => ({ value: c, label: c }))} onChange={(c) => summary.setColumn(c)} />
          <Plot made={byGroup} style={style} name="expression-by-group" empty="No cell" />
        </Box>
      )}
      {bars !== null && (
        <Box title="Expression levels by gene" info={BY_GENE_INFO}>
          <Plot made={bars} style={style} name="expression-by-gene" empty="No gene" />
        </Box>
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
