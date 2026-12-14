// The histogram of a channel with the two ends of its window drawn on it, and the scale bar of a picture (VIV-106,
// VIV-111). Both are drawn as SVG: the canvas is `render`'s. The numbers (bar heights, where the window falls) are
// `derive`'s.
import type { VNode } from "preact";
import { histogramBars, windowMarks } from "@cnx/derive";
import type { ChannelStats, ScaleBar } from "@cnx/derive";

/** The drawing's size in its own units; CSS stretches it to the width of the row. */
export const HIST_WIDTH = 220;
export const HIST_HEIGHT = 28;

export interface ChannelHistProps {
  stats: ChannelStats | undefined;
  window: readonly [number, number];
  /** The colour of the two window lines: the channel's. */
  color: string;
}

/** The histogram: counts of the samples above zero on a log scale, in 64 bins, and a line at each end of the window. */
export function ChannelHist({ stats, window, color }: ChannelHistProps): VNode {
  if (stats === undefined) return <svg class="cnx-channel-hist" viewBox={`0 0 ${HIST_WIDTH} ${HIST_HEIGHT}`} aria-hidden="true" />;
  const bars = histogramBars(stats.hist, HIST_HEIGHT);
  const bw = HIST_WIDTH / bars.length;
  const [lo, hi] = windowMarks(stats.hist, window, HIST_WIDTH);
  return (
    <svg class="cnx-channel-hist" viewBox={`0 0 ${HIST_WIDTH} ${HIST_HEIGHT}`} preserveAspectRatio="none" aria-hidden="true" data-bins={bars.length}>
      <path class="cnx-channel-bars" d={bars.map((h, i) => `M${(i * bw).toFixed(2)} ${HIST_HEIGHT}h${Math.max(1, bw - 0.5).toFixed(2)}v${(-h).toFixed(2)}h${(-Math.max(1, bw - 0.5)).toFixed(2)}z`).join("")} />
      <line class="cnx-channel-edge" x1={lo} x2={lo} y1="0" y2={HIST_HEIGHT} style={{ stroke: color }} data-edge="min" />
      <line class="cnx-channel-edge" x1={hi} x2={hi} y1="0" y2={HIST_HEIGHT} style={{ stroke: color }} data-edge="max" />
    </svg>
  );
}

/** The scale bar in a corner of a picture: its label over a bar of the length it names. */
export function ScaleBarView({ bar }: { bar: ScaleBar | null }): VNode | null {
  if (bar === null) return null;
  return (
    <div class="cnx-scale-bar" role="img" aria-label={`Scale bar ${bar.label}`}>
      <span>{bar.label}</span>
      <i style={{ width: `${bar.widthPx}px` }} />
    </div>
  );
}
