export default {
  page: "about",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens", viewports: ["1440x900", "390x844"] },
    full: { desc: "the whole page in full height", full: true, old: async () => {}, new: async () => {} },
  },
};
