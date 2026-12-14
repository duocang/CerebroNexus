import { expect, test } from "vitest";
import { nameProblem, shareFile } from "../src/builder/spatial/pictures";

test("names are unique within the section after trimming", () => {
  expect(nameProblem("  ", [])).toMatch(/name/);
  expect(nameProblem(" H&E ", ["H&E"])).toMatch(/already/);
  expect(nameProblem("H&E", [])).toBeNull();
});

test("sharing a file preserves three independent ranges and never copies a registration", () => {
  const file = { path: "image.png", identity: { bytes: 42, mtime: "now", file_id: null } };
  const a = { section: "A", label: "H&E", file, range: { mode: "pixels" as const }, region: "left", align: { dx: 4 } };
  const b = { section: "B", label: "H&E", file: { ...file, path: "other.png" }, range: { mode: "units" as const, per_pixel: 0.5 }, align: { dx: 2 } };
  const c = { section: "C", label: "H&E", file: { ...file, path: "third.png" }, range: { mode: "cell_box" as const } };
  expect(shareFile([a, b, c], a, ["A", "B", "C"])).toEqual([a, { ...b, file }, { ...c, file }]);
  expect(shareFile([a], a, ["A", "B"])[1]).toEqual({ section: "B", label: "H&E", file });
  expect(b.file.path).toBe("other.png");
});
