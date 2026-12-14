import { clickAt, clickText, escape, hoverAt, lassoRect, openInfo, openNav, openSettings, openShare, pick, scrollMain } from "../lib/helpers.mjs";

// The same code drives both Viewers: `c.side` is "old" or "new" and the helpers know the difference.
const both = (fn) => ({ old: fn, new: fn });
const select = (c) => lassoRect(c, [0.55, 0.45], [0.95, 0.9]);

export default {
  page: "projection",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens (umap, coloured by the first group)", viewports: ["1440x900", "390x844"] },
    selection: { desc: "a lasso round the lower right part of the plot: cohort bar, composition card", ...both(select) },
    "selection-bottom": { desc: "the same, scrolled to the end of the page (the boxes under the plot)", scroll: 1, ...both(select) },
    table: {
      desc: "selection, then the table of selected cells opened (the button Show table of the table box), scrolled to the end",
      scroll: 1,
      ...both(async (c) => {
        await select(c);
        await c.sleep(1500);
        await c.page.getByRole("button", { name: "Show table" }).first().click();
        await c.sleep(1500);
      }),
    },
    hover: { desc: "the mouse over a cell: the hover card", ...both((c) => hoverAt(c, [0.82, 0.72])) },
    pinned: { desc: "a cell clicked: the card stays (pinned)", ...both((c) => clickAt(c, [0.82, 0.72])) },
    split: {
      desc: "Split by seurat_clusters: one panel per level (the new data set groups only that column; the old Viewer also offers tissue and section)",
      ...both((c) => pick(c, "Split by", "seurat_clusters", "overview_projection_split_by")),
    },
    settings: {
      desc: "the Settings drawer open",
      viewports: ["1440x900", "390x844"],
      ...both((c) => openSettings(c, "overview_projection_more_button")),
    },
    info: { desc: "the page's Info dialog", ...both((c) => openInfo(c, "overview_projection_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
    nav: {
      desc: "narrow screen: the navigation slid in",
      viewports: ["390x844"],
      ...both(openNav),
    },
  },
};
