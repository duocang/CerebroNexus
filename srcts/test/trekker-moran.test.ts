// The Moran's I of the colouring on the tissue (TK-09): the old page's number, which each nucleus's six nearest
// nuclei give, from at most 1,000 of the nuclei with a value.
import { describe, expect, it } from "vitest";
import { moransI, moranWords } from "../src/pages/trekker/moran";

/** A grid with `at` giving each place its value. */
function grid(side: number, at: (x: number, y: number) => number): { xy: Float32Array; v: Float32Array } {
  const xy = new Float32Array(side * side * 2);
  const v = new Float32Array(side * side);
  for (let i = 0; i < side * side; i++) {
    const x = i % side;
    const y = Math.floor(i / side);
    xy[i * 2] = x;
    xy[i * 2 + 1] = y;
    v[i] = at(x, y);
  }
  return { xy, v };
}

describe("moransI", () => {
  it("is high where like values lie together, and near zero where they do not", () => {
    const smooth = grid(12, (x) => x);
    expect(moransI(smooth.xy, smooth.v) as number).toBeGreaterThan(0.8);
    let k = 0;
    const noise = grid(12, () => ((k = (k * 1103515245 + 12345) % 2147483648), k / 2147483648));
    expect(Math.abs(moransI(noise.xy, noise.v) as number)).toBeLessThan(0.25);
  });

  it("needs seven nuclei with a value and a place, skips the others, and is 0 for a constant", () => {
    const g = grid(3, (x) => x);
    expect(moransI(g.xy, g.v)).not.toBeNull();
    const six = grid(2, (x) => x);
    expect(moransI(six.xy, six.v)).toBeNull();
    const withGaps = grid(4, (x) => x);
    for (let i = 0; i < 5; i++) withGaps.v[i] = Number.NaN;
    expect(moransI(withGaps.xy, withGaps.v)).not.toBeNull();
    const flat = grid(4, () => 2);
    expect(moransI(flat.xy, flat.v)).toBe(0);
  });

  it("does not change with the scale of the values, as the old page's byte values and the real values must agree", () => {
    const a = grid(10, (x, y) => Math.sin(x / 2) + y / 5);
    const b = new Float32Array(a.v.map((v) => v * 255 + 7));
    expect(moransI(a.xy, b) as number).toBeCloseTo(moransI(a.xy, a.v) as number, 4);
  });

  it("works on a sample of 1,000 when there are more", () => {
    const g = grid(40, (x) => x);
    const v = moransI(g.xy, g.v) as number;
    expect(v).toBeGreaterThan(0.7);
    expect(moransI(g.xy, g.v)).toBe(v);
  });

  it("is written to three places, between -1 and 1", () => {
    expect(moranWords(0.15221)).toBe("Moran's I 0.152");
    expect(moranWords(1.4)).toBe("Moran's I 1.000");
  });
});
