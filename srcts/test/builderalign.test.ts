import { expect, test } from "vitest";
import { alignedPictures } from "../src/builder/spatial/align";
import { centerTarget, fitTarget } from "@cnx/derive";

test("source alignments appear on demand, without defaults, and reset cleanly", () => {
  const next = alignedPictures([], "trekker", "scan", { dx: 0, dy: 2, opacity: 1, scale_x: 1, flip_y: false });
  expect(next).toEqual([{ section: "trekker", label: "scan", file: null, align: { dy: 2 } }]);
  expect(alignedPictures(next, "trekker", "scan", {})).toEqual([]);
});

test("Fit changes the range while preserving rotation, opacity and flips", () => {
  const picture = {
    section: "A",
    label: "scan",
    range: { mode: "pixels" as const },
    file: { path: "scan.png", identity: { bytes: 18, mtime: "now", file_id: null } },
    align: { dx: 1, scale_x: 2, dy: 5, scale_y: 4, rotation: 15, opacity: 0.4, flip_y: true },
  };
  const next = alignedPictures([picture], "A", "scan", fitTarget(picture.align).align ?? {}, true);
  expect(next[0]?.range).toBeUndefined();
  expect(next[0]?.align).toEqual({ rotation: 15, opacity: 0.4, flip_y: true });
  expect(centerTarget([1, 0, 0, 1, 0, 0], 100, 200, [0, 80, 0, 60])).toEqual({ dx: -10, dy: 70 });
});
