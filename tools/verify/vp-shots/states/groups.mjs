import { clickText, openInfo, pick } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });

export default {
  page: "groups",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens: composition bars" },
    full: { desc: "the whole page in full height (both boxes)", full: true, old: async () => {}, new: async () => {} },
    sankey: { desc: "Plot type Sankey plot", ...both((c) => pick(c, "Plot type", "Sankey", "groups_by_other_group_plot_type")) },
    table: {
      desc: "Show table switched on",
      full: true,
      old: async (c) => c.page.locator("label[for=groups_by_other_group_show_table], #groups_by_other_group_show_table").first().click(),
      new: (c) => clickText(c, "label, .cnx-switch", "Show table"),
    },
    percent: { desc: "Bars show: Percent of cells", ...both((c) => pick(c, "Bars show", "Percent", "groups_by_other_group_show_as_percent")) },
    info: { desc: "the Info dialog of the composition box", ...both((c) => openInfo(c, "groups_by_other_group_info")) },
    "metrics-tab": { desc: "Expression metrics: the second tab (expressed genes), full height", full: true, ...both((c) => clickText(c, "a, button", "Number of expressed genes")) },
  },
};
