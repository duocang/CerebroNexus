// VIV-15 (VIV-201): the Z and T sliders of a picture with planes: which plane is shown, which sliders there are, and what
// they write beside the slider (the number of the plane, and for Z the depth: the plane's number from the first times the
// spacing the picture says).
import { describe, expect, it } from "vitest";
import { DeriveError, planeFromSlider, planeSliders, planeText, resolvePlane } from "@cnx/derive";
import type { PlaneImage } from "@cnx/derive";

const xenium: PlaneImage = { size_z: 11, size_t: 1, rgb: false, physical_size: { z: 3, unit: "µm" } };

describe("the plane shown", () => {
  it("is the first when the view says nothing, and the view's when it does", () => {
    expect(resolvePlane(xenium, undefined)).toEqual({ z: 0, t: 0 });
    expect(resolvePlane(xenium, {})).toEqual({ z: 0, t: 0 });
    expect(resolvePlane(xenium, { z: 4 })).toEqual({ z: 4, t: 0 });
    expect(resolvePlane({ ...xenium, size_t: 6 }, { z: 10, t: 5 })).toEqual({ z: 10, t: 5 });
  });

  it("is an error for a plane the picture does not have, not the nearest one", () => {
    expect(() => resolvePlane(xenium, { z: 11 })).toThrow(DeriveError);
    expect(() => resolvePlane(xenium, { z: 11 })).toThrow(/Z plane 12 and the picture has 11/);
    expect(() => resolvePlane(xenium, { t: 1 })).toThrow(/time point 2 and the picture has 1/);
    expect(() => resolvePlane({ size_z: 1, size_t: 1 }, { z: 1 })).toThrow(DeriveError);
  });
});

describe("the sliders", () => {
  it("are Z for a picture with several planes (the Xenium form: 11 planes 3 µm apart), T for several time points, none for one plane", () => {
    expect(planeSliders(xenium, { z: 4, t: 0 })).toEqual([{ axis: "z", name: "Z", size: 11, at: 4, text: "5 / 11 · 12 µm" }]);
    const both = planeSliders({ ...xenium, size_t: 3 }, { z: 0, t: 2 });
    expect(both.map((s) => [s.name, s.size, s.at, s.text])).toEqual([
      ["Z", 11, 0, "1 / 11 · 0 µm"],
      ["T", 3, 2, "3 / 3"],
    ]);
    expect(planeSliders({ size_z: 1, size_t: 5, rgb: false, physical_size: null }, { z: 0, t: 1 }).map((s) => s.name)).toEqual(["T"]);
    expect(planeSliders({ size_z: 1, size_t: 1, rgb: false, physical_size: null }, { z: 0, t: 0 })).toEqual([]);
  });

  it("are not there for a colour picture", () => {
    expect(planeSliders({ ...xenium, rgb: true }, { z: 0, t: 0 })).toEqual([]);
  });

  it("write the depth as the plane's place times the spacing, in the picture's unit, and no depth when the spacing is not known", () => {
    for (const at of [0, 1, 4, 10]) expect(planeText("z", at, 11, xenium)).toBe(`${at + 1} / 11 · ${at * 3} µm`);
    expect(planeText("z", 2, 11, { physical_size: { z: 0.35, unit: "µm" } })).toBe("3 / 11 · 0.7 µm");
    expect(planeText("z", 7, 11, { physical_size: { z: 1.2345678, unit: "mm" } })).toBe("8 / 11 · 8.642 mm");
    expect(planeText("z", 2, 11, { physical_size: { z: null, unit: "µm" } })).toBe("3 / 11");
    expect(planeText("z", 2, 11, { physical_size: null })).toBe("3 / 11");
    expect(planeText("z", 2, 11, { physical_size: { z: 3, unit: "" } })).toBe("3 / 11 · 6 µm");
    // time has no depth
    expect(planeText("t", 2, 11, xenium)).toBe("3 / 11");
  });

  it("turn the slider's number (from 1) into a plane inside the picture", () => {
    expect(planeFromSlider(1, 11)).toBe(0);
    expect(planeFromSlider(5, 11)).toBe(4);
    expect(planeFromSlider(11, 11)).toBe(10);
    expect(planeFromSlider(99, 11)).toBe(10);
    expect(planeFromSlider(-3, 11)).toBe(0);
    expect(planeFromSlider(Number.NaN, 11)).toBe(0);
    expect(planeFromSlider(4.6, 11)).toBe(4);
  });
});
