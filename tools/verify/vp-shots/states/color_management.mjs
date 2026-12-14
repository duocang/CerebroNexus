import { openInfo } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });

export default {
  page: "color_management",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens (the boxes of the grouping columns)" },
    full: { desc: "the whole page in full height", full: true, old: async () => {}, new: async () => {} },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "color_assignments_info")) },
    picker: {
      desc: "the colour picker of the first level opened",
      old: (c) => c.page.locator(".tab-pane.active[id^=shiny-tab-] .colourpicker-input").first().click(),
      new: (c) => c.page.locator(".cnx-color-button").first().click(),
    },
  },
};
