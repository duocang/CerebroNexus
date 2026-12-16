import { expect, test } from "vitest";
import { NO_ALIGN } from "../src/pages/spatial/data";
import { SectionImages } from "../src/pages/spatial/images";

test("preview orientation follows an author placement without losing its offsets", () => {
  const images = new SectionImages({} as never, {} as never, () => undefined);
  const picture = { id: "p", opacity: 1 };
  const draft = { ...NO_ALIGN, dx: 21, sy: 0.75, opacity: 0.8, flipY: true };
  images.draft.set("a", new Map([["p", draft]]));
  expect(images.touched("a", picture)).toBe(true);
  expect(images.touched("b", picture)).toBe(false);
  expect(images.alignAt("a", picture)).toEqual(draft);
  images.setAlignAt("a", picture, { flipX: true });
  expect(images.alignAt("a", picture)).toEqual({ ...draft, flipX: true });
  expect(draft.flipX).toBe(false);
});
