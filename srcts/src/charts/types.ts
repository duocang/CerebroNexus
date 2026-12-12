// What a chart takes and what it gives back (spec 8.2). A chart is a pure
// function of its data and a style: the colours come in as inputs, the page
// takes them from the style variables (`chartStyleFrom` in `ui/theme.ts`) and
// from the palette of the data set.

/** How a value is written: `percent` is a share between 0 and 1, `number` has three significant digits, a count of decimals is fixed. */
export type ValueFormat = "integer" | "number" | "percent" | number;

/** The colours and the font of everything a chart draws that the data does not colour. */
export interface ChartStyle {
  font: string;
  /** Grid lines. */
  grid: string;
  /** Axis lines and the edge of a node. */
  axis: string;
  /** Tick labels. */
  tick: string;
  /** Axis titles and labels. */
  title: string;
  /** The background of an exported picture. */
  surface: string;
  /** The box, whiskers and median of a violin. */
  box: string;
  /** What a colour that is not valid, or a point that has no group, is drawn in. */
  fallback: string;
}

/** The width of a text in pixels; the default is an estimate from the length (no canvas is read here). */
export type Measure = (text: string, size: number) => number;

/** One bar per series and category, stacked; or, with `categoryColors`, one bar per category in its own colour. */
export interface BarSpec {
  kind: "bar";
  categories: readonly string[];
  series: readonly string[];
  /** `values[i][j]`: series i in category j. */
  values: ReadonlyArray<ArrayLike<number>>;
  /** One colour per series. */
  colors: readonly string[];
  /** One colour per category: then there is a single series and no legend. */
  categoryColors?: readonly string[];
  /** Values are shares of 1; the value axis runs 0 to 100 %. */
  percent?: boolean;
  /** How a value is written when it is not a share; default `integer`. */
  format?: "integer" | "number";
  /** Cell counts behind shares, written in the tip in brackets. */
  counts?: ReadonlyArray<ArrayLike<number>>;
  xTitle?: string;
  yTitle?: string;
  legendTitle?: string;
  outline?: { color: string; width: number };
}

/** The shape of one violin: `density` (largest value 1) evenly spaced from `lo` to `hi`. */
export interface ViolinShape {
  lo: number;
  hi: number;
  density: ArrayLike<number>;
}

/** The violins of one panel: the box, mean and extremes of every group are exact, the shape may be approximate. */
export interface ViolinPanel {
  title?: string;
  groups: readonly string[];
  colors: readonly string[];
  n: ArrayLike<number>;
  mean: ArrayLike<number>;
  q1: ArrayLike<number>;
  median: ArrayLike<number>;
  q3: ArrayLike<number>;
  lowerFence: ArrayLike<number>;
  upperFence: ArrayLike<number>;
  min: ArrayLike<number>;
  max: ArrayLike<number>;
  /** The shape came from a sample of the values, not from all of them. */
  approximate: readonly boolean[];
  /** `null`: no shape (fewer than two values, or all equal). */
  shapes: ReadonlyArray<ViolinShape | null>;
}

/** Panels side by side, three to a row, on one value axis. */
export interface ViolinSpec {
  kind: "violin";
  panels: readonly ViolinPanel[];
  /** `percent`: the values are shares and the axis runs 0 to 100 %. */
  mode: "integer" | "number" | "percent";
  yTitle?: string;
}

/** Lines of `x` and `y` per series, filled to zero or open, on a linear or log10 x axis (values at x <= 0 are left out of a log axis). */
export interface LinesSpec {
  kind: "lines";
  series: readonly string[];
  colors: readonly string[];
  x: ReadonlyArray<ArrayLike<number>>;
  y: ReadonlyArray<ArrayLike<number>>;
  /** Fixes the x range; otherwise it is the range of the shown series. */
  xRange?: readonly [number, number];
  /** Fill to zero (default true). */
  fill?: boolean;
  fillOpacity?: number;
  xLog?: boolean;
  /** One colour for every line; default the colour of the series. */
  lineColor?: string;
  lineWidth?: number;
  /** `x`: every series at the pointer's x; `closest`: the nearest point. Default `x`. */
  hover?: "x" | "closest";
  hoverX?: string;
  hoverY?: string;
  xFormat?: ValueFormat;
  yFormat?: ValueFormat;
  xTitle?: string;
  yTitle?: string;
  legendTitle?: string;
  namePrefix?: string;
}

/** Points on a canvas layer under the axes; `group[p]` is the level of point p, or -1 for none. */
export interface ScatterSpec {
  kind: "scatter";
  x: ArrayLike<number>;
  y: ArrayLike<number>;
  group: ArrayLike<number>;
  levels: readonly string[];
  colors: readonly string[];
  xTitle?: string;
  yTitle?: string;
  groupTitle?: string;
  /** Diameter in CSS pixels, default 5. */
  size?: number;
  /** 0 to 1, default 1. */
  opacity?: number;
  /** Numbers shown in the tip of a point, one array per name. */
  hover?: ReadonlyArray<{ name: string; values: ArrayLike<number> }>;
  /** Texts shown in the tip of a point, one array per name. */
  labels?: ReadonlyArray<{ name: string; values: ReadonlyArray<string> }>;
  trend?: { x: ArrayLike<number>; y: ArrayLike<number>; color: string; width?: number };
}

/** Two rows of nodes (`sources` above, `targets` below) joined by links as wide as their value. */
export interface SankeySpec {
  kind: "sankey";
  sources: readonly string[];
  targets: readonly string[];
  sourceColors: readonly string[];
  targetColors: readonly string[];
  /** Indices into `sources` and `targets`; a link without a positive value is not drawn. */
  links: ReadonlyArray<{ source: number; target: number; value: number }>;
  firstTitle?: string;
  secondTitle?: string;
}

export type ChartSpec = BarSpec | ViolinSpec | LinesSpec | ScatterSpec | SankeySpec;
export type ChartKind = ChartSpec["kind"];

/** What a tip of the chart says; the colour is a swatch beside it. */
export interface Tip {
  title?: { text: string; color?: string };
  rows: ReadonlyArray<{ label: string; value: string; color?: string }>;
  note?: string;
}

/** The part of a canvas context that the scatter layer paints with. */
export type PointPainter = Pick<
  CanvasRenderingContext2D,
  "save" | "restore" | "beginPath" | "rect" | "clip" | "moveTo" | "arc" | "fill" | "stroke" | "fillStyle" | "strokeStyle" | "lineWidth" | "globalAlpha"
>;

export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The points of a scatter chart: painted on a canvas of `area`, or written as shapes for a vector picture. */
export interface PointsLayer {
  area: Area;
  count: number;
  paint(g: PointPainter, ratio: number): void;
  /** The points as SVG shapes in the coordinates of the whole chart. */
  vector(): string;
}

export interface DrawOptions {
  style: ChartStyle;
  /** Indices of the series that are switched off (bar, lines) or of the levels (scatter). */
  hidden?: ReadonlySet<number>;
  measure?: Measure;
  /** Keep the tips and the hit areas (on screen); an exported picture has none. */
  interactive?: boolean;
}

export interface ChartDrawing {
  /** The whole `<svg>` element. */
  svg: string;
  /** The tips by `data-tip` index of the shapes in `svg`. */
  tips: readonly Tip[];
  /** The tip under a pointer at (x, y) in the coordinates of the chart, for the charts that find it themselves. */
  hover: ((x: number, y: number) => Tip | null) | null;
  points: PointsLayer | null;
}

export class ChartError extends Error {
  override name = "ChartError";
}
