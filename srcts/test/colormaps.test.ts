// VIV-13a: the nine colour scales are the old Viewer's (8.8.0), and the 256-entry tables follow them.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { colormapBytes, colormapColor, COLORMAP_NAMES, fadeBytes } from "@cnx/render";
import type { ColormapName } from "@cnx/render";

// `colormapColor` of 8.8.0 (`git show 8.8.0:inst/viewer/www/ome_tiff.js`) run in Node, not rounded
const FIXTURE = path.resolve(import.meta.dirname, "fixtures", "colormaps-8.8.0.json");
const old = JSON.parse(readFileSync(FIXTURE, "utf8")) as { t: number[]; maps: Record<string, number[][]> };

describe("the colour scales", () => {
  it("are the nine of 8.8.0", () => {
    expect([...COLORMAP_NAMES].sort()).toEqual(Object.keys(old.maps).sort());
  });

  it("agree with 8.8.0 at 0, 0.25, 0.5, 0.75 and 1 to within one level", () => {
    for (const name of COLORMAP_NAMES) {
      old.t.forEach((t, k) => {
        const want = (old.maps[name] as number[][])[k] as number[];
        const got = colormapColor(name, t);
        for (let ch = 0; ch < 3; ch++) expect(Math.abs((got[ch] as number) - (want[ch] as number)), `${name} at ${t}`).toBeLessThanOrEqual(1);
      });
    }
  });

  it("clamp t to 0 to 1", () => {
    for (const name of COLORMAP_NAMES) {
      expect(colormapColor(name, -3)).toEqual(colormapColor(name, 0));
      expect(colormapColor(name, 7)).toEqual(colormapColor(name, 1));
    }
  });

  it("have a 256-entry table of the colour at k / 255, opaque", () => {
    for (const name of COLORMAP_NAMES) {
      const table = colormapBytes(name);
      expect(table.length).toBe(1024);
      for (const k of [0, 1, 63, 64, 127, 128, 200, 255]) {
        const c = colormapColor(name as ColormapName, k / 255);
        expect([...table.subarray(k * 4, k * 4 + 4)], `${name} ${k}`).toEqual([Math.round(c[0]), Math.round(c[1]), Math.round(c[2]), 255]);
      }
    }
  });

  it("start at black (greys, bone) and greys ends at white", () => {
    const greys = colormapBytes("greys");
    expect([...greys.subarray(0, 3)]).toEqual([0, 0, 0]);
    expect([...greys.subarray(1020, 1023)]).toEqual([255, 255, 255]);
    expect([...greys.subarray(512, 515)]).toEqual([128, 128, 128]);
    expect([...colormapBytes("bone").subarray(0, 3)]).toEqual([0, 0, 0]);
  });

  it("refuse a name that is not one", () => {
    expect(() => colormapColor("rainbow" as ColormapName, 0.5)).toThrow(/not a colour scale/);
  });

  it("have the fade of a channel with no scale: black up to its colour", () => {
    const t = fadeBytes([255, 128, 0]);
    expect([...t.subarray(0, 4)]).toEqual([0, 0, 0, 255]);
    expect([...t.subarray(1020, 1024)]).toEqual([255, 128, 0, 255]);
    expect([...t.subarray(128 * 4, 128 * 4 + 3)]).toEqual([128, 64, 0]);
  });
});
