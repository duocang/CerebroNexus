import { expect, it } from "vitest";
import { openingGroup } from "../src/pages/linked/color";

it("opens Trekker on cluster while respecting explicit colour and available groups", () => {
  const groups = ["seurat_clusters", "cluster"];
  expect(openingGroup(true, null, "seurat_clusters", groups)).toBe("cluster");
  expect(openingGroup(true, "seurat_clusters", "seurat_clusters", groups)).toBe("seurat_clusters");
  expect(openingGroup(true, null, "cell_type", ["cell_type"])).toBe("cell_type");
  expect(openingGroup(false, null, "seurat_clusters", groups)).toBe("seurat_clusters");
  expect(openingGroup(true, null, null, [])).toBeNull();
});
