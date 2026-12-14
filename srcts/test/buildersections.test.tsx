// @vitest-environment happy-dom
import { render } from "preact";
import { act } from "preact/test-utils";
import { expect, test } from "vitest";
import type { Manifest } from "@cnx/protocol";
import type { RecipeDataset } from "../src/builder/recipe";
import { sectionEdit, Sections } from "../src/builder/spatial/sections";

const names = Array.from({ length: 59 }, (_, i) => "section " + (i + 1));
const recipe = { id: "d01", name: "many", source: { kind: "example", id: "x" } } as RecipeDataset;

test("the section list draws a window and reaches the last of 59 sections", () => {
  const el = document.createElement("div");
  const source = { sections: names.map((name) => ({ name, n: 20 })) } as NonNullable<Manifest["spatial"]>;
  act(() => render(<Sections source={source} recipe={recipe} columns={[]} errors={["Invalid coordinates"]} edit={() => {}} />, el));
  const list = el.querySelector<HTMLElement>('[role="list"]')!;
  expect(list.querySelectorAll('[role="listitem"]').length).toBeLessThanOrEqual(13);
  expect(list.textContent).toContain("section 1");
  expect(el.textContent).toContain("Invalid coordinates");
  act(() => {
    list.scrollTop = 42 * 52;
    list.dispatchEvent(new Event("scroll"));
  });
  expect(list.querySelectorAll('[role="listitem"]').length).toBeLessThanOrEqual(13);
  expect(list.textContent).toContain("section 59");
  act(() => render(null, el));
});

test("inclusion preserves source order, disables spatial content for none, and omits the all key", () => {
  expect(sectionEdit(recipe, names, "section 1", false).value).toEqual(names.slice(1));
  const subset = { ...recipe, spatial: { sections: ["section 1"] } };
  expect(sectionEdit(subset, names, "section 1", false)).toEqual({ path: ["datasets", "d01", "content", "exclude"], value: ["spatial"] });
  expect(sectionEdit(subset, names.slice(0, 2), "section 2", true).value).toBeNull();
});
