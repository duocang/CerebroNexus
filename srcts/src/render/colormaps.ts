// The nine colour scales a channel of a tiled picture can be drawn with, as the old Viewer (8.8.0) had them: stops
// sampled evenly over 0 to 1 (jet has its own positions), `hot`, `copper` and `greys` as formulas. A scale is used as
// a 256-entry table: the sample is first taken to 0 to 255 through the window, then looked up (VIV-13a).
import { RenderError } from "./palette";
import type { ColormapName } from "./tiletypes";

export const COLORMAP_NAMES: readonly ColormapName[] = ["viridis", "magma", "inferno", "plasma", "hot", "jet", "bone", "copper", "greys"];

type Rgb = readonly [number, number, number];

const STOPS: Partial<Record<ColormapName, readonly Rgb[]>> = {
  viridis: [[68, 1, 84], [71, 44, 122], [59, 81, 139], [44, 113, 142], [33, 144, 141], [39, 173, 129], [92, 200, 99], [170, 220, 50], [253, 231, 37]],
  magma: [[0, 0, 4], [28, 16, 68], [79, 18, 123], [129, 37, 129], [181, 54, 122], [229, 80, 100], [251, 135, 97], [254, 194, 135], [252, 253, 191]],
  inferno: [[0, 0, 4], [31, 12, 72], [85, 15, 109], [136, 34, 106], [186, 54, 85], [227, 89, 51], [249, 140, 10], [249, 201, 50], [252, 255, 164]],
  plasma: [[13, 8, 135], [75, 3, 161], [125, 3, 168], [168, 34, 150], [203, 70, 121], [229, 107, 93], [248, 148, 65], [253, 195, 40], [240, 249, 33]],
  jet: [[0, 0, 128], [0, 0, 255], [0, 255, 255], [255, 255, 0], [255, 0, 0], [128, 0, 0]],
  bone: [[0, 0, 0], [56, 56, 79], [111, 127, 143], [167, 199, 199], [255, 255, 255]],
};

/** Where the stops of a scale that is not evenly spaced are. */
const STOP_AT: Partial<Record<ColormapName, readonly number[]>> = { jet: [0, 0.125, 0.375, 0.625, 0.875, 1] };

const clamp01 = (t: number): number => (t < 0 ? 0 : t > 1 ? 1 : t);

/** The colour of the scale `name` at `t` (0 to 1, clamped), each of red, green and blue from 0 to 255 and not rounded. */
export function colormapColor(name: ColormapName, t: number): [number, number, number] {
  const u = clamp01(t);
  if (name === "greys") return [255 * u, 255 * u, 255 * u];
  if (name === "hot") return [255 * Math.min(1, u / 0.365), 255 * Math.min(1, Math.max(0, (u - 0.365) / 0.365)), 255 * Math.min(1, Math.max(0, (u - 0.73) / 0.27))];
  if (name === "copper") return [255 * Math.min(1, 1.25 * u), 199 * u, 127 * u];
  const stops = STOPS[name];
  if (stops === undefined) throw new RenderError(`not a colour scale: ${String(name)}`);
  const n = stops.length;
  const at = STOP_AT[name];
  let i: number;
  let f: number;
  if (at !== undefined) {
    for (i = 0; i < n - 2 && u > (at[i + 1] as number); i++);
    f = (u - (at[i] as number)) / ((at[i + 1] as number) - (at[i] as number));
  } else {
    const x = u * (n - 1);
    i = Math.min(n - 2, Math.floor(x));
    f = x - i;
  }
  const a = stops[i] as Rgb;
  const b = stops[i + 1] as Rgb;
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
}

/** The 256-entry table of a scale: red, green, blue, 255 for each of the levels 0 to 255 (level `k` is the colour at `k / 255`). */
export function colormapBytes(name: ColormapName): Uint8Array {
  const out = new Uint8Array(256 * 4);
  for (let k = 0; k < 256; k++) {
    const c = colormapColor(name, k / 255);
    out[k * 4] = Math.round(c[0]);
    out[k * 4 + 1] = Math.round(c[1]);
    out[k * 4 + 2] = Math.round(c[2]);
    out[k * 4 + 3] = 255;
  }
  return out;
}

/** The table of a channel with no scale: black up to `rgb` (bytes), as 256 entries of red, green, blue, 255. */
export function fadeBytes(rgb: readonly [number, number, number]): Uint8Array {
  const out = new Uint8Array(256 * 4);
  for (let k = 0; k < 256; k++) {
    out[k * 4] = Math.round((rgb[0] * k) / 255);
    out[k * 4 + 1] = Math.round((rgb[1] * k) / 255);
    out[k * 4 + 2] = Math.round((rgb[2] * k) / 255);
    out[k * 4 + 3] = 255;
  }
  return out;
}
