// What the author presets for the Viewer (B-17, spec 6.5.1, 4.14): the size and
// opacity of the points, the column the data set is compared on, the display
// choices of each page, and which pages of the immune repertoire show. They go
// into the recipe's `appearance` and, when the data set is assembled, into the
// manifest's `defaults`. A preset that is not given is the Viewer's own
// default, so every control has a place for "not set": an edit that sets the
// key, or removes it. The limits are the recipe schema's (a test compares the
// two); R refuses a value outside them.
import type { Edit, RecipeDataset } from "./recipe";
import { datasetPath } from "./recipe";

/** One choice of the display defaults. `unit` is shown after a number. */
export type DisplayField =
  | { kind: "flag"; key: string; label: string }
  | { kind: "choice"; key: string; label: string; options: ReadonlyArray<{ value: string | number; label: string }> }
  | { kind: "number"; key: string; label: string; min: number; max: number; step: number };

export interface DisplayGroup {
  id: string;
  title: string;
  note?: string;
  fields: readonly DisplayField[];
}

const flag = (key: string, label: string): DisplayField => ({ kind: "flag", key, label });
const number = (key: string, label: string, min: number, max: number, step: number): DisplayField => ({ kind: "number", key, label, min, max, step });
const choice = (key: string, label: string, options: ReadonlyArray<[string | number, string]>): DisplayField => ({ kind: "choice", key, label, options: options.map(([value, text]) => ({ value, label: text })) });

/** The display defaults, in the groups the old Builder had them in (capability list BI-L05). */
export const DISPLAY_GROUPS: readonly DisplayGroup[] = [
  {
    id: "linked",
    title: "Linked views",
    note: "The author's defaults for Linked views. Readers can change these while browsing.",
    fields: [
      flag("group_labels", "Show group labels"),
      flag("draw_border", "Draw cell borders"),
      flag("keep_square", "Keep plots square"),
      number("cell_percent", "Show % of cells by default", 10, 100, 5),
      number("label_size", "Group label size (CSS pixels)", 8, 24, 1),
      choice("font_family", "Group label font", [
        ["system-ui", "System"],
        ["Arial", "Arial"],
        ["Georgia", "Georgia"],
      ]),
      choice("color_clip", "Continuous colour range", [
        [0, "Full range"],
        [0.01, "1–99%"],
        [0.02, "2–98%"],
        [0.05, "5–95%"],
      ]),
    ],
  },
  {
    id: "genes",
    title: "Gene expression and Spatial feature plots",
    fields: [
      choice("gene_palette", "Expression colour scale", [
        ["cerebro_orange", "Cerebro orange"],
        ["blues", "Blues"],
        ["greens", "Greens"],
        ["viridis", "Viridis"],
      ]),
      choice("gene_panel_mode", "Gene panel colours", [
        ["shared", "Shared scale"],
        ["distinct", "Distinct colours"],
      ]),
      choice("gene_panel_palette", "Distinct panel palette", [
        ["default", "Default"],
        ["soft", "Soft"],
      ]),
    ],
  },
  {
    id: "projection",
    title: "Projection",
    fields: [flag("projection_group_labels", "Show group labels"), flag("projection_draw_border", "Draw cell borders"), flag("projection_keep_square", "Keep plots square")],
  },
  {
    id: "gene",
    title: "Gene expression",
    fields: [
      flag("gene_draw_border", "Draw cell borders"),
      flag("gene_keep_square", "Keep plots square"),
      flag("gene_show_trend_line", "Show pseudotime trend line"),
      choice("gene_plotting_order", "Plotting order", [
        ["Highest expression on top", "Highest expression on top"],
        ["Input order", "Input order"],
      ]),
      number("gene_trend_line_width", "Pseudotime line width (plot units)", 1, 10, 1),
    ],
  },
  {
    id: "spatial",
    title: "Spatial",
    fields: [
      number("spatial_cell_percent", "Show % of cells in Spatial", 10, 100, 5),
      flag("spatial_group_labels", "Show group labels"),
      flag("spatial_draw_border", "Draw cell borders"),
      flag("spatial_keep_square", "Square panels"),
      flag("spatial_region_outlines", "Outline group regions (convex hull)"),
      flag("spatial_picture_outline", "Outline points on dark pictures"),
      choice("spatial_layout", "Open Spatial with (data sets with several sections)", [
        ["grid", "All sections"],
        ["single", "The first section"],
      ]),
    ],
  },
  {
    id: "trajectory",
    title: "Trajectory",
    fields: [
      flag("trajectory_group_labels", "Show group labels"),
      flag("trajectory_draw_border", "Draw cell borders"),
      flag("trajectory_keep_square", "Keep plots square"),
      flag("trajectory_show_trend_line", "Show pseudotime trend line"),
      number("trajectory_density_opacity", "Pseudotime density opacity", 0, 1, 0.1),
      number("trajectory_trend_line_width", "Pseudotime line width (plot units)", 1, 10, 1),
    ],
  },
  {
    id: "immune",
    title: "Immune repertoire",
    note: "Clonal UMAP uses the point size above. Scatter and Paired Scatter use these (plot units, not CSS pixels).",
    fields: [
      flag("ir_group_labels", "Show group labels"),
      flag("ir_draw_border", "Draw cell borders"),
      flag("ir_keep_square", "Keep plots square"),
      number("ir_scatter_point_size", "Scatter point size", 0.1, 6, 0.1),
      number("ir_scatter_opacity", "Scatter point opacity", 0.1, 1, 0.05),
    ],
  },
  {
    id: "hla",
    title: "HLA and TCR motifs",
    fields: [
      choice("hla_legend_mode", "Legend", [
        ["auto", "Auto"],
        ["always", "Always show"],
        ["never", "Hide"],
      ]),
      number("hla_node_scale", "Node size multiplier", 0.3, 2.5, 0.1),
    ],
  },
];

/** The sub-pages of the Immune repertoire page, in the order the Viewer lists them. */
export const IMMUNE_TABS = ["Clonal UMAP", "Abundance", "Diversity", "Homeostasis", "Isotype", "Paired Scatter", "Clone Sharing", "Compare", "SizeDist"] as const;

/** The points of the projection pages: size 1 to 20, opacity 0.1 to 1. */
export const POINT_LIMITS = { size: { min: 1, max: 20, step: 0.5 }, opacity: { min: 0.1, max: 1, step: 0.05 } } as const;

/** What the recipe holds of the appearance: only what the author set. */
export function appearanceOf(dataset: RecipeDataset): NonNullable<RecipeDataset["appearance"]> {
  return dataset.appearance ?? {};
}

/** One preset of the appearance (`point_size`, `variable_to_compare`, ...); `null` takes it away. */
export const editAppearance = (id: string, key: string, value: unknown): Edit => ({ path: datasetPath(id, "appearance", key), value });

/** One of the display defaults; `null` takes it away. */
export const editDisplay = (id: string, key: string, value: unknown): Edit => ({ path: datasetPath(id, "appearance", "display", key), value });

/** All the display defaults back to the Viewer's own. */
export const clearDisplay = (id: string): Edit => ({ path: datasetPath(id, "appearance", "display"), value: null });

/** The immune sub-pages as an edit: in the Viewer's order; none ticked is "all of them", which is the key removed. */
export function editImmuneTabs(id: string, tabs: readonly string[]): Edit {
  const ordered = IMMUNE_TABS.filter((t) => tabs.includes(t));
  return editAppearance(id, "immune_tabs", ordered.length === 0 ? null : ordered);
}

/** How many of the display defaults the author has set. */
export function displayCount(dataset: RecipeDataset): number {
  return Object.keys(appearanceOf(dataset).display ?? {}).length;
}
