export default {
  page: "data_info",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens, first screen", viewports: ["1440x900", "390x844"] },
    full: { desc: "the whole page in full height", full: true, viewports: ["1440x900", "390x844"], old: async () => {}, new: async () => {} },
  },
};
