// The download links of an R page, as the page offers them. The links of a
// table are out of sight on purpose (the table's "Download" button presses
// them), so they count when the part of the page they belong to is shown.

const text = (el: Element): string => (el.textContent ?? "").replace(/\s+/g, " ").trim();

/** No element from `from` up to the root is taken out of the page with `display: none`. */
function shownFrom(from: Element | null): boolean {
  for (let el = from; el !== null; el = el.parentElement) {
    if (getComputedStyle(el).display === "none") return false;
  }
  return true;
}

/** The words of the download links the page offers. */
export function downloadLinks(root: ParentNode): string[] {
  return Array.from(root.querySelectorAll("a.shiny-download-link"))
    .filter((a) => {
      const own = a.closest(".cnx-result-downloads");
      return own !== null ? shownFrom(own.parentElement) : a.getClientRects().length > 0;
    })
    .map(text);
}
