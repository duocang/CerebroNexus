import { openInfo } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });

export default {
  page: "gene_id_conversion",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens" },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "geneIdConversion_info")) },
    rows: {
      desc: "three rows clicked (selected)",
      ...both(async (c) => {
        const rows = c.page.locator("table.dataTable tbody tr");
        for (let i = 0; i < 3; i++) await rows.nth(i).click();
        await c.sleep(500);
      }),
    },
  },
};
