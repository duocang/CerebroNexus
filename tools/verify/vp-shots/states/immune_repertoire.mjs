import { clickText, lassoRect, openInfo, openSettings, openShare } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });
const tab = (name) => ({ desc: `the tab ${name}`, ...both((c) => clickText(c, "a[data-toggle=tab], button", name)) });

export default {
  page: "immune_repertoire",
  dataset: "pbmc-tcr-bcr",
  states: {
    empty: { desc: "the page as it opens (Clonal projection)", viewports: ["1440x900", "390x844"] },
    "tab-abundance": tab("Abundance"),
    "tab-diversity": tab("Diversity"),
    "tab-homeostasis": tab("Homeostasis"),
    "tab-isotype": tab("Isotype"),
    "tab-paired-scatter": tab("Paired Scatter"),
    "tab-clone-sharing": tab("Clone Sharing"),
    "tab-compare": tab("Compare"),
    "tab-sizedist": tab("SizeDist"),
    selection: { desc: "Clonal projection with a lasso round the middle", ...both((c) => lassoRect(c, [0.3, 0.3], [0.7, 0.7])) },
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "ir_more_button")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "ir_visualizations_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
  },
};
