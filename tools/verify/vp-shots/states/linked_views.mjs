import { chipBox } from "../../../../tests/e2e/spatial/chips.mjs";
import { pick, clickText, openField, lassoRect, openInfo, openSettings, openShare, plotBox } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });

const extraPanel = (dataset, label, prefix) => ({
  dataset,
  desc: label + " panel with the projection",
  old: async c => { await c.sleep(1000); },
  new: async c => {
    const checkbox = await chipBox(c.page, label);
    if (!(await checkbox.isChecked())) await checkbox.click();
    await c.page.keyboard.press("Escape");
    await c.page.waitForFunction(key => window.__cnxProbe.panels().some(p => p.space.startsWith(key)), prefix);
  },
});

export default {
  page: "linked_views",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens (a projection and the sections)", viewports: ["1440x900", "390x844"] },
    "panels-open": { desc: "the Projection field has the focus", ...both((c) => openField(c, "cv-pick-proj", "Projection")) },
    "colour-open": {
      desc: "the Colour by menu open: the options under their headings",
      old: async (c) => { await c.page.evaluate(() => document.getElementById("cv-pick-color")?.selectize?.open()); await c.sleep(700); },
      new: async (c) => { await c.page.locator(".cnx-select:has(.cnx-label:text('Colour by')) button").first().click(); await c.sleep(700); },
    },
    clone: extraPanel("pbmc-tcr-bcr", "Clonal (TCR)", "clonal:"),
    trekker: extraPanel("trekker-demo", "Trekker", "trekker:"),
    "sections-open": {
      desc: "the sections selector with the current choices",
      ...both(c => openField(c, "cv-pick-spatial", "Sections")),
    },
    separate: {
      desc: "six genes in two spaces, twelve expression panels",
      ...both(async c => {
        await pick(c, "Colour by", "Separate panels", "cv-pick-color");
        await c.sleep(1000);
        const genes = ["KLK3", "MSMB", "ACPP", "EPCAM", "ACTB", "KRT8"];
        if (c.side === "old") {
          const all = c.page.locator("#panel_cap_unlock_checkbox");
          if (await all.isVisible()) await all.check();
          const input = c.page.locator("#cv-gene-ctl .selectize-input input").first();
          for (const gene of genes) {
            await input.focus({ timeout: 8000 });
            await input.fill(gene);
            await c.page.locator("#cv-gene-ctl .selectize-dropdown [data-value='" + gene + "']").first().waitFor({ timeout: 12000 });
            await input.press("Enter");
            await c.sleep(600);
          }
        } else {
          await c.page.locator(".cnx-settings-button").click();
          await c.page.locator(".cnx-drawer .cnx-switch[data-switch^='Show all panels'] input").check();
          await c.page.keyboard.press("Escape");
          const input = c.page.locator("#cnx-linked-genes");
          await c.sleep(650);
          await input.click();
          await input.fill("KLK3");
          await c.page.locator(".cnx-gene-list .cnx-gene").filter({ hasText: "KLK3" }).first().waitFor();
          await input.fill(genes.join(", "));
          await input.press("Enter");
          await c.page.waitForFunction(() => window.__cnxProbe.panels().length === 12);
        }
      }),
    },
    restored: {
      desc: "all visible panels again after enlarging the first",
      ...both(async c => {
        await clickText(c, "button", "Enlarge");
        await c.sleep(700);
        await clickText(c, "button", "Restore");
      }),
    },
    selection: { desc: "a lasso in the first panel (the others highlight the cells)", ...both((c) => lassoRect(c, [0.3, 0.3], [0.7, 0.7])) },
    enlarge: { desc: "the first panel enlarged", ...both((c) => clickText(c, "button", "Enlarge")) },
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "cv-more-btn")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "coordinated_views_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
  },
};
