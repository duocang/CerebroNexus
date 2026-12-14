import { clickText, openInfo } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });

/** The four result-table pages share their states: the table as it opens, the Info dialog, the box collapsed, the Download menu. */
export function resultPage(page, oldInfoId, dataset = "complete-viewer") {
  return {
    page,
    dataset,
    states: {
      empty: { desc: "the page as it opens (the first table)" },
      info: { desc: "the Info dialog of the box", ...both((c) => openInfo(c, oldInfoId)) },
      collapsed: { desc: "the box collapsed (the minus button of the box header)", ...both((c) => clickText(c, ".btn-box-tool, .cnx-box-tool", "")) },
      download: { desc: "the Download menu of the table open", ...both((c) => clickText(c, "button", "Download")) },
    },
  };
}
