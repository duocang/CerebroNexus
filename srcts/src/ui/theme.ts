// The look of the Viewer is a set of CSS variables (spec 8.8). Most of it is
// only read by the stylesheet; the few values the canvas needs (the default
// size and opacity of a point, the colour of a point without a colour) are read
// here. The charts take their colours and font from the same variables.
import type { ChartStyle } from "@cnx/charts";

export interface Tokens {
  /** Diameter of a point in CSS pixels when the data set gives none. */
  pointSize: number;
  /** Opacity of a point, 0 to 1, when the data set gives none. */
  pointOpacity: number;
  /** A point that is not coloured by anything. */
  pointNone: string;
  /** The outline of a cell. */
  boundary: string;
  /** A molecule. */
  molecule: string;
  /** The cell the pointer is on in another panel (LNK-033). */
  highlight: string;
  /** What the overview of a large picture is drawn on, so that the panel under it does not show through. */
  surface: string;
}

/** What the variables of `style.css` hold in the light theme; used where there is no page (a test). */
export const DEFAULT_TOKENS: Readonly<Tokens> = {
  pointSize: 4,
  pointOpacity: 1,
  pointNone: "#7b8794",
  boundary: "#1f2937",
  molecule: "#ea6a0f",
  highlight: "#0f172a",
  surface: "#ffffff",
};

/** The colour of the "Other" bucket of a composition: the stylesheet gives it, a dot takes it as it is. */
export const OTHER_COLOR = "var(--cnx-point-other)";

export type ThemeMode = "auto" | "light" | "dark";

/** What the page announces on `document` after the theme changed. */
export const THEME_EVENT = "cnx-theme";

/** The variable of each token. */
export const TOKEN_VARIABLES: Readonly<Record<keyof Tokens, string>> = {
  pointSize: "--cnx-point-size",
  pointOpacity: "--cnx-point-opacity",
  pointNone: "--cnx-point-none",
  boundary: "--cnx-point-boundary",
  molecule: "--cnx-point-molecule",
  highlight: "--cnx-point-highlight",
  surface: "--cnx-color-surface",
};

type Lookup = (variable: string) => string;

function number(text: string, fallback: number, low: number, high: number): number {
  const v = Number.parseFloat(text);
  return Number.isFinite(v) && v >= low && v <= high ? v : fallback;
}

function hex(text: string, fallback: string): string {
  return /^#[0-9a-f]{6}$/i.test(text) ? text : fallback;
}

/** The tokens as `lookup` gives their variables; a missing or bad value is the default. */
export function tokensFrom(lookup: Lookup): Tokens {
  const text = (name: keyof Tokens) => lookup(TOKEN_VARIABLES[name]).trim();
  return {
    pointSize: number(text("pointSize"), DEFAULT_TOKENS.pointSize, 0.5, 64),
    pointOpacity: number(text("pointOpacity"), DEFAULT_TOKENS.pointOpacity, 0, 1),
    pointNone: hex(text("pointNone"), DEFAULT_TOKENS.pointNone),
    boundary: hex(text("boundary"), DEFAULT_TOKENS.boundary),
    molecule: hex(text("molecule"), DEFAULT_TOKENS.molecule),
    highlight: hex(text("highlight"), DEFAULT_TOKENS.highlight),
    surface: hex(text("surface"), DEFAULT_TOKENS.surface),
  };
}

/** The tokens of the page (the defaults where there is none). */
export function readTokens(root: Element | null = typeof document === "undefined" ? null : document.documentElement): Tokens {
  if (root === null || typeof getComputedStyle === "undefined") return { ...DEFAULT_TOKENS };
  const style = getComputedStyle(root);
  return tokensFrom((v) => style.getPropertyValue(v));
}

/**
 * Sets the theme of the page: only the `data-theme` of the root changes, the
 * stylesheet takes the dark values from it. `auto` follows the system and keeps
 * following it. Returns what stops following the system.
 */
export function applyTheme(mode: ThemeMode, root: HTMLElement, media: MediaQueryList | null, onChange: () => void): () => void {
  const set = (dark: boolean) => {
    const theme = dark ? "dark" : "light";
    if (root.dataset.theme !== theme) {
      root.dataset.theme = theme;
      onChange();
    }
  };
  if (mode !== "auto" || media === null) {
    set(mode === "dark");
    return () => undefined;
  }
  set(media.matches);
  const follow = (e: MediaQueryListEvent) => set(e.matches);
  media.addEventListener("change", follow);
  return () => media.removeEventListener("change", follow);
}

/** The variable of each colour a chart takes from the stylesheet. */
export const CHART_VARIABLES: Readonly<Record<keyof ChartStyle, string>> = {
  font: "--cnx-font-family",
  grid: "--cnx-color-border-soft",
  axis: "--cnx-color-border",
  tick: "--cnx-color-muted",
  title: "--cnx-color-text",
  surface: "--cnx-color-surface",
  box: "--cnx-chart-box",
  fallback: "--cnx-chart-fallback",
};

/** What the charts use when there is no page (a test): the light theme. */
export const DEFAULT_CHART_STYLE: Readonly<ChartStyle> = {
  font: '-apple-system, BlinkMacSystemFont, "Segoe UI", "Inter", "Helvetica Neue", Arial, sans-serif',
  grid: "#ececec",
  axis: "#e0e0e0",
  tick: "#6b6b70",
  title: "#1c1c1e",
  surface: "#ffffff",
  box: "#555555",
  fallback: "#898989",
};

/** The style of the charts as `lookup` gives the variables; a missing value is the default. */
export function chartStyleFrom(lookup: Lookup): ChartStyle {
  const out = { ...DEFAULT_CHART_STYLE };
  for (const key of Object.keys(CHART_VARIABLES) as (keyof ChartStyle)[]) {
    const value = lookup(CHART_VARIABLES[key]).trim();
    if (value !== "") out[key] = value;
  }
  return out;
}

/** The style of the charts of the page, in the theme in force (call again after `THEME_EVENT`). */
export function readChartStyle(root: Element | null = typeof document === "undefined" ? null : document.documentElement): ChartStyle {
  if (root === null || typeof getComputedStyle === "undefined") return { ...DEFAULT_CHART_STYLE };
  const style = getComputedStyle(root);
  return chartStyleFrom((v) => style.getPropertyValue(v));
}
