import { NotOffered } from "../lib/notoffered.mjs";
import { clickText, newChooseFrom, oldSelect, openInfo, openSettings } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });
const view = (option) => ({ old: (c) => oldSelect(c, "trekker_view", option), new: (c) => newChooseFrom(c, "Side by side", option) });

export default {
  page: "trekker",
  dataset: "trekker-demo",
  states: {
    empty: { desc: "the page as it opens (Side by side, Cell type)" },
    "spatial-only": { desc: "View: Spatial only", ...view("Spatial only") },
    "umap-only": { desc: "View: UMAP only", ...view("UMAP only") },
    transition: { desc: "View: Transition (UMAP to Spatial)", ...view("Transition") },
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "trekker_more_button")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "trekker_viz_info")) },
    insights: {
      desc: "the Trekker insights section opened, scrolled to the end (the old page hides the section for this data set: baseline has no picture)",
      scroll: 1,
      old: async (c) => {
        if ((await c.page.locator("#cv-tk-insights-toggle:visible").count()) === 0) throw new NotOffered("the old Trekker page shows no insights section for this data set");
        await c.page.locator("#cv-tk-insights-toggle").click();
        await c.sleep(700);
      },
      new: (c) => clickText(c, "button.cnx-insights-head", "insights"),
    },
  },
};
