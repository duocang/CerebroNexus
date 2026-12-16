import { readFile } from "node:fs/promises";
import { settingsSection } from "../lib/helpers.mjs";
import { addGenes, pick, openField, clickText, lassoRect, newChooseFrom, openInfo, openSettings, openShare, oldSelect } from "../lib/helpers.mjs";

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
    split: {
      desc: "each level of seurat_clusters in a separate panel",
      ...both(c => pick(c, "Split by", "seurat_clusters", "spatial_projection_split_by")),
    },
    gene: {
      desc: "KLK3 expression and spatial statistics",
      ...both(async c => {
        await geneMode(c);
        await addGenes(c, ["KLK3"], "spatial_projection_feature_to_display");
        await c.sleep(1800);
      }),
    },
    rgb: {
      desc: "RGB co-expression with a separate panel for each channel",
      ...both(async c => {
        await pick(c, "Display mode", "RGB co-expression", "spatial_projection_plot_type");
        await c.sleep(900);
        await pick(c, "RGB display", "Separate channels", "spatial_projection_rgb_layout");
      }),
    },
    multi: { desc: "all sections shown as a grid", ...both(allSections) },
    single: { desc: "a single section (Xenium Prime, one section with a picture)", dataset: "xenium-prime" },
    "sections-open": { desc: "the Sections field has the focus: the chosen sections and the list", ...both((c) => openField(c, "spatial_projection_sections", "Sections")) },
    "sections-all-open": { desc: "both sections chosen (All), the Sections field open: two chips in the list", ...both(async (c) => { await allSections(c); await openField(c, "spatial_projection_sections", "Sections"); }) },
    selection: { desc: "a lasso in the first panel", ...both((c) => lassoRect(c, [0.3, 0.3], [0.7, 0.7])) },
    thumbnail: {
      desc: "preview of the section under the pointer", keepMouse: true,
      ...both(async c => {
        await allSections(c);
        await c.sleep(900);
        await openField(c, "spatial_projection_sections", "Sections");
        if (c.side === "old") {
          await c.page.evaluate(() => document.getElementById("spatial_projection_sections").selectize.open());
          await c.page.locator(".cerebro-ms-chosen:visible .cerebro-ms-chip").first().hover({ timeout: 10000 });
          await c.page.locator(".cv-chosen-card:visible, .cv-chosen-hover:visible").first().waitFor({ timeout: 8000 });
        } else {
          await c.page.locator(".cnx-section-preview label.cnx-check").first().hover({ timeout: 10000 });
          await c.page.locator(".cnx-thumb").waitFor();
        }
        await c.sleep(1000);
      }),
    },
    png: {
      desc: "actual image downloaded from Share", exportPng: true,
      ...both(async c => {
        await openShare(c);
        const button = c.side === "old" ? c.page.locator("#cv-config-png")
          : c.page.locator("dialog.cnx-dialog").getByRole("button", { name: "Download PNG" });
        const [file] = await Promise.all([c.page.waitForEvent("download"), button.click()]);
        return readFile(await file.path());
      }),
    },
    "settings-data": settingsSection("spatial_projection_more_button", "Data"),
    "settings-image": settingsSection("spatial_projection_more_button", "Background image"),
    "settings-filters": settingsSection("spatial_projection_more_button", "Group filters"),
    settings: { desc: "the Settings drawer open", ...both((c) => openSettings(c, "spatial_projection_more_button")) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "spatial_projection_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
  },
};
