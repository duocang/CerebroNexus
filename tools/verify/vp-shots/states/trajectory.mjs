import { lassoRect, openInfo, openSettings, openShare } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });

export default {
  page: "trajectory",
  dataset: "complete-viewer",
  states: {
    empty: { desc: "the page as it opens (Monocle 2, lineage)" },
    bottom: { desc: "scrolled to the end of the page (distribution, states by group, expression metrics)", scroll: 1, old: async () => {}, new: async () => {} },
    selection: { desc: "a lasso round the middle of the plot", ...both((c) => lassoRect(c, [0.3, 0.3], [0.7, 0.7])) },
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "trajectory_projection_more_button")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "trajectory_projection_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
  },
};
