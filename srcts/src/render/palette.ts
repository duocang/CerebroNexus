// Colours as the textures the shaders look them up in.

export class RenderError extends Error {
  override name = "RenderError";
}

/** `#rrggbb` or `#rrggbbaa` as bytes. */
export function parseColor(text: string): [number, number, number, number] {
  const m = /^#([0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(text);
  if (m === null) throw new RenderError(`not a colour: ${text}`);
  const hex = m[1] as string;
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
    m[2] === undefined ? 255 : parseInt(m[2], 16),
  ];
}

/** Width of the palette texture; level `k` is at (k % 256, k >> 8). */
export const PALETTE_WIDTH = 256;

/** RGBA bytes of a palette texture for `colors`, one per level. */
export function paletteBytes(colors: readonly string[]): { data: Uint8Array; width: number; height: number } {
  const height = Math.max(1, Math.ceil(colors.length / PALETTE_WIDTH));
  const data = new Uint8Array(PALETTE_WIDTH * height * 4);
  colors.forEach((c, i) => data.set(parseColor(c), i * 4));
  return { data, width: PALETTE_WIDTH, height };
}

/** Colour ramps for numbers; viridis is the default (it reads in grey scale and for colour-blind eyes). */
export const RAMPS = {
  viridis: ["#440154", "#482878", "#3e4989", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#b5de2b", "#fde725"],
  greys: ["#f0f0f0", "#bdbdbd", "#737373", "#252525"],
  "blue-red": ["#2166ac", "#67a9cf", "#f7f7f7", "#ef8a62", "#b2182b"],
} as const;

export type RampName = keyof typeof RAMPS;

/** A ramp of `n` colours by linear interpolation between the stops. */
export function rampBytes(stops: readonly string[], n = 256): Uint8Array {
  if (stops.length < 2) throw new RenderError("a ramp needs two colours at least");
  const rgba = stops.map(parseColor);
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * (rgba.length - 1);
    const k = Math.min(rgba.length - 2, Math.floor(t));
    const f = t - k;
    for (let ch = 0; ch < 4; ch++) {
      const a = (rgba[k] as number[])[ch] as number;
      const b = (rgba[k + 1] as number[])[ch] as number;
      out[i * 4 + ch] = Math.round(a + (b - a) * f);
    }
  }
  return out;
}

/** The colour a value gets on a ramp between `min` and `max`, as `#rrggbb`: what the renderer draws, in the form a test can compare. */
export function rampColor(ramp: RampName | readonly string[], value: number, min: number, max: number): string {
  const stops = typeof ramp === "string" ? RAMPS[ramp] : ramp;
  const bytes = rampBytes(stops);
  const t = max > min ? Math.min(1, Math.max(0, (value - min) / (max - min))) : 0;
  const i = Math.round(t * 255) * 4;
  const hex = (b: number): string => b.toString(16).padStart(2, "0");
  return `#${hex(bytes[i] as number)}${hex(bytes[i + 1] as number)}${hex(bytes[i + 2] as number)}`;
}
