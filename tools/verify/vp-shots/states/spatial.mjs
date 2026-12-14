import { openField, clickText, lassoRect, newChooseFrom, openInfo, openSettings, openShare, oldSelect } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });
const allSections = (c) => clickText(c, "button", "All");
const geneMode = async (c) => {
  if (c.side === "old") await oldSelect(c, "spatial_projection_plot_type", "Gene");
  else await newChooseFrom(c, "Groups", "Gene");
  await c.sleep(800);
};

export default {
  page: "spatial",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "two sections (Visium prostate), the page as it opens", viewports: ["1440x900", "390x844"] },
    multi: { desc: "all sections shown as a grid", ...both(allSections) },
    single: { desc: "a single section (Xenium Prime, one section with a picture)", dataset: "xenium-prime" },
    "sections-open": { desc: "the Sections field has the focus: the chosen sections and the list", ...both((c) => openField(c, "spatial_projection_sections", "Sections")) },
    "sections-all-open": { desc: "both sections chosen (All), the Sections field open: two chips in the list", ...both(async (c) => { await allSections(c); await openField(c, "spatial_projection_sections", "Sections"); }) },
    selection: { desc: "a lasso in the first panel", ...both((c) => lassoRect(c, [0.3, 0.3], [0.7, 0.7])) },
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "spatial_projection_more_button")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "spatial_projection_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
  },
};
