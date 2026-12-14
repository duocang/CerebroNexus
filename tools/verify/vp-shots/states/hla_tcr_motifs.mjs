import { clickText, openInfo, openSettings, openShare } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });
const tab = (name) => ({ desc: `the tab ${name}`, ...both((c) => clickText(c, "a[data-toggle=tab], button", name)) });

export default {
  page: "hla_tcr_motifs",
  dataset: "hla-dextramer",
  states: {
    empty: { desc: "the page as it opens (Motif Network)" },
    "tab-network-data": tab("Network data"),
    "tab-associations": tab("HLA Associations"),
    "tab-data-qc": tab("Data & QC"),
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "hla_more_button")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "hla_visualizations_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
  },
};
