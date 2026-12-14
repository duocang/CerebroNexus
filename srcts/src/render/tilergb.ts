// The fragment programs of a colour (`rgb`) tiled picture (VIV-13f, spec 4.8.1 and 8.4, docs/rebuild/contracts.md
// "Tile layer"). A colour picture is one picture, not channels to add: the tile holds red, green and blue as its first
// three samples, there is no window and no colour scale, and a fourth sample (RGBA8, RGBA16UI) is not read. The output
// is opaque. The vertex program, the "which texel is this fragment" check and the depth-only program of a tile the file
// does not have are those of `tileshaders.ts`.
import type { TileSampler } from "./tilecache";
import { FRAGMENT_HEAD, INSIDE } from "./tileshaders";

/** The two ways a colour tile is read: `float` is an 8-bit RGB8 or RGBA8 texture (0 to 1), `uint` a 16-bit RGB16UI or RGBA16UI one. */
export type RgbSampler = Extract<TileSampler, "float" | "uint">;

/** Which colour program draws a texture; a colour tile is never a signed type, so `int` cannot happen (the cache refuses it). */
export function rgbSamplerOf(sampler: TileSampler): RgbSampler {
  if (sampler === "int") throw new Error("a colour tile is not made of signed samples");
  return sampler;
}

/** The samples of one pixel as 0 to 1; a 16-bit sample is rounded to 8 bits the way the Canvas 2D drawing and the reference do. */
const READ: Record<RgbSampler, { sampler: string; color: string }> = {
  float: { sampler: "sampler2D", color: "texelFetch(uTile, p, 0).rgb" },
  uint: { sampler: "usampler2D", color: "floor(vec3(texelFetch(uTile, p, 0).rgb) * (255.0 / 65535.0) + 0.5) / 255.0" },
};

export function rgbFragment(sampler: RgbSampler): string {
  const { sampler: type, color } = READ[sampler];
  return `${FRAGMENT_HEAD}uniform ${type} uTile;
out vec4 outColor;
void main() {${INSIDE}
  outColor = vec4(${color}, 1.0);
}
`;
}
