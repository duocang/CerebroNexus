// The look of the Viewer is a set of CSS variables (spec 8.8). Most of it is
// only read by the stylesheet; the few values the canvas needs (the default
// size and opacity of a point, the colour of a point without a colour) are read
// here.

export interface Tokens {
  /** Diameter of a point in CSS pixels when the data set gives none. */
  pointSize: number;
  /** Opacity of a point, 0 to 1, when the data set gives none. */
  pointOpacity: number;
  /** A point that is not coloured by anything. */
  pointNone: string;
}

/** What the variables of `style.css` hold in the light theme; used where there is no page (a test). */
export const DEFAULT_TOKENS: Readonly<Tokens> = {
  pointSize: 4,
  pointOpacity: 1,
  pointNone: "#6b7280",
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
};

type Lookup = (variable: string) => string;

function number(text: string, fallback: number, low: number, high: number): number {
  const v = Number.parseFloat(text);
  return Number.isFinite(v) && v >= low && v <= high ? v : fallback;
}

/** The tokens as `lookup` gives their variables; a missing or bad value is the default. */
export function tokensFrom(lookup: Lookup): Tokens {
  const text = (name: keyof Tokens) => lookup(TOKEN_VARIABLES[name]).trim();
  return {
    pointSize: number(text("pointSize"), DEFAULT_TOKENS.pointSize, 0.5, 64),
    pointOpacity: number(text("pointOpacity"), DEFAULT_TOKENS.pointOpacity, 0, 1),
    pointNone: /^#[0-9a-f]{6}$/i.test(text("pointNone")) ? text("pointNone") : DEFAULT_TOKENS.pointNone,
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
