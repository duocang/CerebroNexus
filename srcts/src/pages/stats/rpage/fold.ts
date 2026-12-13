// The fold button of a box that R writes (`vapp_box()`): it hides and shows the
// body of the box, as the old Viewer's box did. The markup has no script of its
// own; the page that holds the block listens for the click.

/** Folds or unfolds the box of the button inside `event.target`, if there is one; says whether it did. */
export function foldBox(target: EventTarget | null, doc: Document = document): boolean {
  const button = (target as Element | null)?.closest<HTMLButtonElement>("button[data-cnx-fold]") ?? null;
  if (button === null) return false;
  const body = doc.getElementById(button.getAttribute("aria-controls") ?? "");
  if (body === null) return false;
  const folded = !body.hidden;
  body.hidden = folded;
  button.setAttribute("aria-expanded", String(!folded));
  const label = button.getAttribute("aria-label") ?? "";
  button.setAttribute("aria-label", label.replace(/^(Collapse|Expand)/, folded ? "Expand" : "Collapse"));
  button.querySelector("use")?.setAttribute("href", folded ? "#cnx-icon-plus" : "#cnx-icon-minus");
  return true;
}
