// The view state (spec 8.3): one plain object per page and data set. A change
// makes a new object; nothing in an old one is touched.

export const STATE_VERSION = 1;

/**
 * What a panel shows the points of: a projection or a spatial section (by id in the manifest), or the points of a
 * specialist page: one trajectory, the clonal view of a projection, one of the two coordinate sets of a Trekker
 * data set, or the motif network of a chain.
 */
export type SpaceRef =
  | { kind: "projection"; id: string }
  | { kind: "section"; id: string }
  | { kind: "trajectory" | "clonal" | "trekker" | "network"; id: string };

/** What decides the colour of a point. */
export type ColorBy =
  | { kind: "none" }
  | { kind: "meta"; column: string }
  | { kind: "gene"; gene: string; expr: string }
  | { kind: "rgb"; genes: [string, string, string]; expr: string };

export interface Camera2D {
  kind: "2d";
  /** Centre in data coordinates. */
  cx: number;
  cy: number;
  /** Pixels per data unit relative to the fitted view; 1 shows everything. */
  zoom: number;
  rotation_degrees: number;
  flip_x: boolean;
  flip_y: boolean;
}

export interface Camera3D {
  kind: "3d";
  /** Orbit angles in degrees, and the point looked at. */
  yaw: number;
  pitch: number;
  zoom: number;
  target: [number, number, number];
}

export type Camera = Camera2D | Camera3D;

export interface PanelState {
  space: SpaceRef;
  colorBy: ColorBy;
  camera: Camera;
}

export type Filter =
  | { kind: "categorical"; column: string; levels: number[] }
  | { kind: "numeric"; column: string; min: number | null; max: number | null };

/** The rows selected, as a bitmap over the `n` cells of the data set. */
export interface Selection {
  n: number;
  /** Bit `i % 32` of word `i >> 5` is row `i`. Never changed in place. */
  words: Uint32Array;
}

export interface Appearance {
  /** Multiplier of the data set's point size. */
  pointSize: number;
  /** 0 to 1. */
  opacity: number;
  /** Share of the cells shown, 0 to 100. */
  pct: number;
  /** Opacity of the background pictures, 0 to 1. */
  imageOpacity: number;
}

/** The nine colour scales a channel of a tiled picture can be drawn along (`render`'s `ColormapName` is the same list). */
export const CHANNEL_COLORMAPS = ["viridis", "magma", "inferno", "plasma", "hot", "jet", "bone", "copper", "greys"] as const;
export type ChannelColormap = (typeof CHANNEL_COLORMAPS)[number];

/**
 * What the user changed of one channel of a tiled picture. A field that is not there is the author's preset
 * (the manifest's `channels`), so a view that changed nothing holds nothing.
 */
export interface ChannelView {
  visible?: boolean;
  /** `#rrggbb`. */
  color?: string;
  /** The contrast window `[low, high]`, low below high: a sample at or below low is black, at or above high full. */
  window?: readonly [number, number];
  /** A colour scale, or `null` for the channel's own colour (the preset may name one). */
  colormap?: ChannelColormap | null;
  /** What the window sliders span: the data's own range, or every value the sample type holds. */
  range?: "data" | "full";
  /** With the split on: where a ticked channel is drawn, on the left of the divider, on its right, or on both sides (absent). */
  side?: ChannelSide;
}

/** The side of the split divider a channel is drawn on. */
export type ChannelSide = "both" | "left" | "right";

/** The split view of a picture: whether the divider is there, and where, as a share of the picture's width. */
export interface SplitView {
  on: boolean;
  /** 0.01 to 0.99 of level 0's width. */
  x: number;
}

/** What the user chose for one tiled picture. The outlines join it (VIV-16). */
export interface ImageView {
  /** By the channel's number in the picture, as text. */
  channels: Record<string, ChannelView>;
  /** The Z plane and the time point shown, 0-based whole numbers; absent is the first. */
  z?: number;
  t?: number;
  /** `false`: the user put the overview away. Absent: it shows when the picture is not all in view. */
  overview?: boolean;
  /** Absent: no divider. */
  split?: SplitView;
}

export interface ViewState {
  v: typeof STATE_VERSION;
  /** Fingerprint of the data set. */
  dataset: string;
  page: string;
  panels: PanelState[];
  filters: Filter[];
  /** Column name to the codes of the levels that are hidden. */
  hidden: Record<string, number[]>;
  selection: Selection | null;
  appearance: Appearance;
  /** Column name to the colours the user chose, by level. */
  palette: Record<string, string[]>;
  /** `section/picture` to what the user chose for that tiled picture; a picture that is not here is as its author set it. */
  imageViews: Record<string, ImageView>;
}

export class StateError extends Error {
  override name = "StateError";
}
