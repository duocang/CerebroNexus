// The programs that draw the tiles of a tiled picture (VIV-13d, spec 8.4). A tile is a quad placed by the picture's
// matrix and the camera; the fragment shader goes from the pixel back to the tile's own texel (`texelFetch`, nearest,
// no filtering: integer textures cannot be filtered), takes the sample through the channel's window to 0 to 255, and
// looks the colour up in a 256-entry table (a colour scale, or black to the channel's colour). The channels are added
// by blending, so a pixel needs the table lookup only, whatever the sample type.
import type { TileSampler } from "./tilecache";
import { SPLIT_DECLARE, SPLIT_DISCARD } from "./tilesplit";

/** The quad of one tile, in the tile's own pixels; `vLocal` is the position inside the tile, in texels. */
const VERTEX = `#version 300 es
precision highp float;
// space to clip
uniform mat3 uView;
// pixel of level 0 to space
uniform mat3 uModel;
// the tile's first pixel in its level
uniform vec2 uOrigin;
// the pixels of the tile that are picture (an edge tile is cut at the level's width and height)
uniform vec2 uSize;
// pixel of the level to pixel of level 0
uniform vec2 uScale;
uniform float uDepth;
out vec2 vLocal;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  // a hair wider than the tile, so that no pixel centre falls in a gap between two tiles; the fragment shader keeps
  // only the pixels whose texel is inside the tile, so none is drawn twice
  vec2 local = mix(vec2(-0.01), uSize + vec2(0.01), c);
  vLocal = local;
  vec3 space = uModel * vec3((uOrigin + local) * uScale, 1.0);
  vec3 p = uView * vec3(space.xy, 1.0);
  gl_Position = vec4(p.xy, uDepth, 1.0);
}
`;

/** Which tile pixel a fragment is, or nothing: the check shared by the colour and the depth-only programs. */
export const INSIDE = `
  if (any(lessThan(vLocal, vec2(0.0))) || any(greaterThanEqual(vLocal, uSize))) discard;
  ivec2 p = ivec2(vLocal);
`;

export const FRAGMENT_HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp isampler2D;
uniform vec2 uSize;
in vec2 vLocal;
`;

const READ: Record<TileSampler, { sampler: string; read: string }> = {
  uint: { sampler: "usampler2D", read: "float(texelFetch(uTile, p, 0).r)" },
  int: { sampler: "isampler2D", read: "float(texelFetch(uTile, p, 0).r)" },
  float: { sampler: "sampler2D", read: "texelFetch(uTile, p, 0).r" },
};

export const tileVertex = (): string => VERTEX;

/** One channel of a tile: the sample through the window, then the table. The alpha is 1: the picture is opaque where a tile is. */
export function tileFragment(sampler: TileSampler): string {
  const { sampler: type, read } = READ[sampler];
  return `${FRAGMENT_HEAD}uniform ${type} uTile;
uniform sampler2D uLut;
// the window: a sample at or below x is level 0, at or above y level 255
uniform vec2 uWindow;
${SPLIT_DECLARE}out vec4 outColor;
void main() {${SPLIT_DISCARD}${INSIDE}
  float v = clamp((${read} - uWindow.x) / (uWindow.y - uWindow.x), 0.0, 1.0);
  int k = int(floor(v * 255.0 + 0.5));
  outColor = vec4(texelFetch(uLut, ivec2(k, 0), 0).rgb, 1.0);
}
`;
}

/** Writes depth only, for a tile the file does not have: what lies under it (a coarser level) must not show through. */
export function tileDepthFragment(): string {
  return `${FRAGMENT_HEAD}void main() {${INSIDE}
}
`;
}

/** A picture composed off screen, put on the panel with its opacity (premultiplied, so the alpha is the picture's coverage times it). */
const COMPOSE_VERTEX = `#version 300 es
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  gl_Position = vec4(c * 2.0 - 1.0, 0.0, 1.0);
}
`;

const COMPOSE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uSource;
// where the panel's viewport starts in the canvas, in device pixels
uniform ivec2 uOrigin;
uniform float uOpacity;
out vec4 outColor;
void main() {
  outColor = texelFetch(uSource, ivec2(gl_FragCoord.xy) - uOrigin, 0) * uOpacity;
}
`;

export const composeVertex = (): string => COMPOSE_VERTEX;
export const composeFragment = (): string => COMPOSE_FRAGMENT;
