export default {
  page: "data_info",
  dataset: "visium-prostate",
  states: {
    ...(process.env.VP_WELCOME ? {
      welcome: {
        desc: "author welcome above the overview", full: true,
        old: c => c.page.getByText(process.env.VP_WELCOME, { exact: false }).first().waitFor(),
        new: c => c.page.locator(".cnx-welcome").filter({hasText: process.env.VP_WELCOME}).first().waitFor(),
      },
    } : {}),
    empty: { desc: "the page as it opens, first screen", viewports: ["1440x900", "390x844"] },
    full: { desc: "the whole page in full height", full: true, viewports: ["1440x900", "390x844"], old: async () => {}, new: async () => {} },
  },
};
