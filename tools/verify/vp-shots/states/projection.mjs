import { NotOffered } from "../lib/notoffered.mjs";
import { clickAt, clickText, escape, hoverAt, lassoRect, openInfo, openNav, openSettings, openShare, pick, scrollMain } from "../lib/helpers.mjs";

// The same code drives both Viewers: `c.side` is "old" or "new" and the helpers know the difference.
const both = (fn) => ({ old: fn, new: fn });
const select = (c) => lassoRect(c, [0.55, 0.45], [0.95, 0.9]);

export default {
  page: "projection",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens (umap, coloured by the first group)", viewports: ["1440x900", "390x844"] },
    selection: { desc: "a lasso round the lower right part of the plot: cohort bar, composition card", ...both(select) },
    "selection-bottom": { desc: "the same, scrolled to the end of the page (the boxes under the plot)", scroll: 1, ...both(select) },
    table: {
      desc: "selection, then the table of selected cells opened (the button Show table of the table box), scrolled to the end",
      scroll: 1,
      ...both(async (c) => {
        await select(c);
        await c.sleep(1500);
        await c.page.getByRole("button", { name: "Show table" }).first().click();
        await c.sleep(1500);
      }),
    },
    hover: { desc: "the mouse over a cell: the hover card", ...both((c) => hoverAt(c, [0.82, 0.72])) },
    pinned: { desc: "a cell clicked: the card stays (pinned)", ...both((c) => clickAt(c, [0.82, 0.72])) },
    split: {
      desc: "Split by seurat_clusters: one panel per level (the new data set groups only that column; the old Viewer also offers tissue and section)",
      ...both((c) => pick(c, "Split by", "seurat_clusters", "overview_projection_split_by")),
    },
    settings: {
      desc: "the Settings drawer open",
      viewports: ["1440x900", "390x844"],
      ...both((c) => openSettings(c, "overview_projection_more_button")),
    },
    notice: {
      desc: "a link that names a data set the app does not have: the notice card at the bottom right (the old Viewer takes the data set from its own address, so only the new side is taken)",
      old: () => {
        throw new NotOffered("the old Viewer has no address that names a data set");
      },
      new: async (c) => {
        const link = new URL(c.page.url());
        link.search = "?page=projection&dataset=missing";
        await c.page.goto(link.href, { waitUntil: "load" });
        await c.page.waitForSelector(".cnx-notice", { timeout: 60_000 });
        await c.sleep(600);
      },
    },
    "settings-moved": {
      desc: "the Settings drawer dragged by its handle 480 px to the left, so that it floats over the plot",
      ...both(async (c) => {
        await openSettings(c, "overview_projection_more_button");
        const box = await c.page.locator(c.side === "old" ? ".cerebro-settings-drag" : ".cnx-drawer-handle").boundingBox();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        await c.page.mouse.move(x, y);
        await c.page.mouse.down();
        await c.page.mouse.move(x - 240, y, { steps: 8 });
        await c.page.mouse.move(x - 480, y, { steps: 8 });
        await c.page.mouse.up();
        await c.sleep(700);
      }),
    },
    info: { desc: "the page's Info dialog", ...both((c) => openInfo(c, "overview_projection_info")) },
    share: { desc: "the Share dialog", ...both(openShare) },
    collapsed: {
      desc: "the sidebar folded away with the tab at its edge",
      ...both(async (c) => {
        await c.page.locator(c.side === "old" ? "a.sidebar-toggle" : "button.cnx-collapse-tab").click();
        await c.sleep(900);
      }),
    },
    "gpu-off": {
      desc: "Preferences: GPU acceleration switched off (the new Viewer then draws on a 2D canvas)",
      ...both(async (c) => {
        await c.page.getByText("GPU acceleration", { exact: true }).first().click();
        await c.sleep(1500);
      }),
    },
    nav: {
      desc: "narrow screen: the navigation slid in",
      viewports: ["390x844"],
      ...both(openNav),
    },
  },
};
