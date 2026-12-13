// The expansion levels of a clone (spec 4.9, IMR-008): the clone size is in the first level whose upper bound it
// does not pass. R holds the same definition as `CNX_CLONE_BINS`; `tests/specialist-fixtures/clone-bins.json` is the
// copy both are checked against.

export interface CloneBin {
  level: string;
  /** What the legend and the card say: the level and the sizes in it, as the old Viewer wrote it (IR-10). */
  label: string;
  /** The largest clone size in the level; `Infinity` for the last. */
  upper: number;
  color: string;
}

export const CLONE_BINS: readonly CloneBin[] = [
  { level: "Single", label: "Single (0 < X <= 1)", upper: 1, color: "#c7dcf0" },
  { level: "Small", label: "Small (1 < X <= 5)", upper: 5, color: "#8bb8de" },
  { level: "Medium", label: "Medium (5 < X <= 20)", upper: 20, color: "#5e9bc7" },
  { level: "Large", label: "Large (20 < X <= 100)", upper: 100, color: "#2f6fd6" },
  { level: "Hyperexpanded", label: "Hyperexpanded (100 < X)", upper: Infinity, color: "#1d4ea0" },
];

/** The cells that have no clone (the background). */
export const OTHER_LEVEL = "Other cells";
export const OTHER_COLOR = "#D9D9D9";
/** The code of the background in a level array: one past the last expansion level. */
export const OTHER_CODE = CLONE_BINS.length;

/** The level names, the expansion levels and then the background, as a colouring lists them. */
export const LEVELS: readonly string[] = [...CLONE_BINS.map((b) => b.label), OTHER_LEVEL];
export const COLORS: readonly string[] = [...CLONE_BINS.map((b) => b.color), OTHER_COLOR];

/** The expansion level (0 to 4) of a clone of this size. */
export function expansionOf(size: number): number {
  for (let k = 0; k < CLONE_BINS.length; k++) if (size <= (CLONE_BINS[k] as CloneBin).upper) return k;
  return CLONE_BINS.length - 1;
}
