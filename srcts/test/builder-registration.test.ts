import { expect, test } from "vitest";
import { pixelTransform } from "../src/builder/spatial/registration";

test("read matrix rows, use Xenium pixel size and invert the MERSCOPE map", () => {
  expect(pixelTransform("2,1,7\n3,4,9\n0,0,1", "section")).toEqual([2,3,1,4,7,9]);
  expect(pixelTransform("1,0,10\n0,1,20\n0,0,1", "xenium")).toEqual([.2125,0,0,.2125,2.125,4.25]);
  expect(pixelTransform("2,1,7\n3,4,9\n0,0,1", "merscope")).toEqual([.8,-.6,-.2,.4,-3.8,.6]);
  for (const bad of ["", "1,2,2,4,0,0", "1,2,0,0,1,0,0,0,2", "1,0,0,1,0,Infinity"]) {
    expect(pixelTransform(bad, "section")).toBeUndefined();
  }
});
