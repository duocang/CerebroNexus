import { clickText, lassoRect, openInfo, openSettings, openShare, plotBox } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });

export default {
  page: "linked_views",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens (a projection and the sections)", viewports: ["1440x900", "390x844"] },
    selection: { desc: "a lasso in the first panel (the others highlight the cells)", ...both((c) => lassoRect(c, [0.3, 0.3], [0.7, 0.7])) },
    enlarge: { desc: "the first panel enlarged", ...both((c) => clickText(c, "button", "Enlarge")) },
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "cv-more-btn")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "coordinated_views_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
  },
};
