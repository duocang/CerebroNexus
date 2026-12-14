// The colour a cell's outline takes (VIV-401): the colour of its point, so a change of the colouring, the hidden levels
// and the filters reach the polygons the way they reach the points. Worked out from the same `Coloring` the renderer is
// given, with the same ramp bytes, so a polygon and its point agree to the byte.
import { parseColor, RAMPS, rampBytes } from "@cnx/render";
import type { Coloring } from "@cnx/render";

const pack = (r: number, g: number, b: number): number => (r << 16) | (g << 8) | b;
const rgbOf = (text: string): number => {
  const [r, g, b] = parseColor(text);
  return pack(r, g, b);
};

/** `0xRRGGBB` as `#rrggbb`. */
export const hexOf = (rgb: number): string => `#${(rgb & 0xffffff).toString(16).padStart(6, "0")}`;

/** The colour of the point `i` of a panel coloured this way (`0xRRGGBB`). */
export function pointColor(coloring: Coloring): (i: number) => number {
  switch (coloring.kind) {
    case "none": {
      const c = rgbOf(coloring.color ?? "#7b8794");
      return () => c;
    }
    case "cat": {
      const table = coloring.colors.map(rgbOf);
      const { codes } = coloring;
      return (i) => table[codes[i] as number] ?? 0;
    }
    case "num": {
      const bytes = rampBytes(typeof coloring.ramp === "string" ? RAMPS[coloring.ramp] : coloring.ramp);
      const { values, min, max } = coloring;
      return (i) => {
        const t = max > min ? Math.min(1, Math.max(0, ((values[i] as number) - min) / (max - min))) : 0;
        const k = Math.round(t * 255) * 4;
        return pack(bytes[k] as number, bytes[k + 1] as number, bytes[k + 2] as number);
      };
    }
    case "rgb": {
      const [r, g, b] = coloring.values;
      const [mr, mg, mb] = coloring.max;
      const byte = (v: number, m: number): number => Math.round(255 * Math.min(1, Math.max(0, m > 0 ? v / m : 0)));
      return (i) => pack(byte(r[i] as number, mr), byte(g[i] as number, mg), byte(b[i] as number, mb));
    }
  }
}
