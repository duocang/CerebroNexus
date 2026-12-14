// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { installOrdering } from "../src/pages/clonal/ordering";

it("updates the static controls, escapes labels and resets a manual order", async () => {
  document.body.innerHTML = '<details hidden><ul class="cnx-order-list" data-input="custom"></ul><select></select><input id="custom"></details>';
  const list = document.querySelector("ul")!;
  const select = document.querySelector("select")!;
  const box = document.querySelector("details")!;
  const stop = installOrdering();
  const fill = (...labels: string[]) => select.replaceChildren(...labels.map((label) => {
    const option = document.createElement("option");
    option.value = label;
    option.textContent = label;
    return option;
  }));
  try {
    fill("a");
    await vi.waitFor(() => expect(list.children).toHaveLength(1));
    expect(box.hidden).toBe(true);
    fill("a", "<b>x</b>");
    await vi.waitFor(() => expect(box.hidden).toBe(false));
    expect(list.querySelector("b")).toBeNull();
    expect(list.lastElementChild?.textContent).toBe("<b>x</b>");
    list.firstElementChild?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", altKey: true, bubbles: true }));
    expect(document.querySelector("input")?.value).toBe(JSON.stringify(["<b>x</b>", "a"]));
    fill("a", "<b>x</b>");
    await vi.waitFor(() => expect(list.firstElementChild?.textContent).toBe("a"));
  } finally {
    stop();
    document.body.replaceChildren();
  }
});
