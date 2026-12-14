// The chips fields (Sections, Projection, ...) list their boxes only while the field has the focus. `chipBox` gives the
// check box of the option with this name (text or regular expression): it puts the focus in each chips field in turn
// until the box is there. A field that is open stays open while its box is clicked.
export async function chipBox(page, name) {
  const box = page.locator(".cnx-chips-list label", { hasText: name }).locator("input").first();
  if ((await box.count()) > 0) return box;
  const fields = page.locator(".cnx-chips input[role=combobox]");
  const n = await fields.count();
  for (let i = 0; i < n; i++) {
    await fields.nth(i).focus();
    if ((await box.count()) > 0) return box;
  }
  throw new Error(`no chips field lists ${name}`);
}
