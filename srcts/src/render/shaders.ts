// GLSL ES 3.00 for the points (spec 8.4). One source, four programs: the
// colouring decides what is looked up, nothing else differs.

export type Mode = "none" | "cat" | "num" | "rgb";

const VERTEX = `#version 300 es
precision highp float;
precision highp int;

in vec2 aXY;
#if defined(MORPH)
in vec2 aXY2;
uniform float uMix;
#endif
in float aRank;
in uint aFlag;
#if defined(SIZED)
in float aSize;
uniform float uMaxPoint;
#endif
#if defined(SPACE3D)
in float aZ;
uniform mat3 uRot;
uniform vec3 uTarget;
uniform float uRadius;
#endif
#if defined(MODE_CAT)
in uint aCode;
uniform highp sampler2D uPalette;
#elif defined(MODE_NUM)
in float aVal;
uniform highp sampler2D uRamp;
uniform vec2 uRange;
#elif defined(MODE_RGB)
in float aV0;
in float aV1;
in float aV2;
uniform vec3 uMax;
#endif

uniform mat3 uView;
uniform float uSize;
uniform float uShare;
uniform vec4 uBase;
uniform float uDim;

out vec4 vColor;
out float vPx;

#if defined(SIZED)
#define POINT_SIZE min(uSize * aSize, uMaxPoint)
#else
#define POINT_SIZE uSize
#endif

void main() {
  vec4 c = uBase;
#if defined(MODE_CAT)
  int k = int(aCode);
  c = texelFetch(uPalette, ivec2(k & 255, k >> 8), 0);
#elif defined(MODE_NUM)
  if (isnan(aVal)) {
    c = uBase;
  } else {
    float t = clamp((aVal - uRange.x) / max(uRange.y - uRange.x, 1e-30), 0.0, 1.0);
    c = vec4(texture(uRamp, vec2(t, 0.5)).rgb, 1.0);
  }
#elif defined(MODE_RGB)
  vec3 v = vec3(aV0, aV1, aV2);
  if (isnan(v.x) || isnan(v.y) || isnan(v.z)) {
    c = uBase;
  } else {
    c = vec4(clamp(v / max(uMax, vec3(1e-30)), 0.0, 1.0), 1.0);
  }
#endif
  bool hidden = (aFlag & 1u) != 0u || aRank >= uShare || c.a <= 0.0;
  bool selected = (aFlag & 2u) != 0u;
  vColor = vec4(c.rgb, c.a * (selected ? 1.0 : uDim));
#if defined(SPACE3D)
  // orthographic: the view offset is turned from the data offset, and the
  // distance towards the viewer only makes near points a little larger
  vec3 q = uRot * (vec3(aXY, aZ) - uTarget);
  vec3 p = uView * vec3(q.xy, 1.0);
  gl_PointSize = POINT_SIZE * (1.0 + 0.25 * clamp(q.z / uRadius, -1.0, 1.0));
#else
#if defined(MORPH)
  vec3 p = uView * vec3(mix(aXY, aXY2, uMix), 1.0);
#else
  vec3 p = uView * vec3(aXY, 1.0);
#endif
  gl_PointSize = POINT_SIZE;
#endif
  vPx = gl_PointSize;
  gl_Position = hidden ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(p.xy, 0.0, 1.0);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec4 vColor;
in float vPx;
uniform float uOpacity;
// the width of the grey ring around a point in pixels; 0 draws none
uniform float uBorder;
// the colour of a ring round each point (alpha 0: none) and its width as a share of the radius
uniform vec4 uRim;
uniform float uRimFrac;
out vec4 outColor;

void main() {
  float r = length(gl_PointCoord - vec2(0.5)) * 2.0;
  if (r > 1.0) discard;
  float a = vColor.a * uOpacity * (1.0 - smoothstep(0.85, 1.0, r));
  vec3 rgb = vColor.rgb;
  if (uBorder > 0.0) {
    float inner = 1.0 - 2.0 * uBorder / max(vPx, 1.0);
    rgb = mix(rgb, vec3(0.353), 0.42 * smoothstep(inner - 0.05, inner, r));
  }
  if (uRim.a > 0.0) {
    float t = smoothstep(1.0 - uRimFrac - 0.1, 1.0 - uRimFrac, r);
    rgb = mix(rgb, uRim.rgb, t * uRim.a);
  }
  outColor = vec4(rgb * a, a);
}
`;

const IMAGE_VERTEX = `#version 300 es
precision highp float;
uniform mat3 uView;
uniform mat3 uModel;
uniform vec2 uPixels;
out vec2 vUv;
void main() {
  vec2 c = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1));
  vUv = c;
  vec3 data = uModel * vec3(c * uPixels, 1.0);
  vec3 p = uView * vec3(data.xy, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
}
`;

const IMAGE_FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform float uAlpha;
in vec2 vUv;
out vec4 outColor;
void main() {
  outColor = texture(uImage, vUv) * uAlpha;
}
`;

export const imageVertex = (): string => IMAGE_VERTEX;
export const imageFragment = (): string => IMAGE_FRAGMENT;

export function vertexSource(mode: Mode, space3d = false, sized = false, morph = false): string {
  const define = (mode === "none" ? "" : `#define MODE_${mode.toUpperCase()}\n`) + (space3d ? "#define SPACE3D\n" : "") + (sized ? "#define SIZED\n" : "") + (morph ? "#define MORPH\n" : "");
  return VERTEX.replace("#version 300 es\n", `#version 300 es\n${define}`);
}

export function fragmentSource(): string {
  return FRAGMENT;
}

// Lines and points laid over the points of a panel (cell outlines, molecules): one colour, in the space's coordinates.
const OVERLAY_VERTEX = `#version 300 es
precision highp float;
in vec2 aXY;
uniform mat3 uView;
uniform float uSize;
void main() {
  vec3 p = uView * vec3(aXY, 1.0);
  gl_Position = vec4(p.xy, 0.0, 1.0);
  gl_PointSize = uSize;
}
`;

const OVERLAY_FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 uColor;
uniform float uRound;
out vec4 outColor;
void main() {
  float a = uColor.a;
  if (uRound > 0.5) {
    float r = length(gl_PointCoord - vec2(0.5)) * 2.0;
    if (r > 1.0) discard;
    a *= 1.0 - smoothstep(0.85, 1.0, r);
  }
  outColor = vec4(uColor.rgb * a, a);
}
`;

export const overlayVertex = (): string => OVERLAY_VERTEX;
export const overlayFragment = (): string => OVERLAY_FRAGMENT;

// Lines wider than a GL line can be: one instance for each segment, four vertices a strip, drawn as a quad. The ends of
// the segment are looked up by their numbers in a texture of the line's vertices (two floats to a texel, uTexW to a
// row), and the quad is widened in device pixels, so the width is the same on any screen.
const THICK_VERTEX = `#version 300 es
precision highp float;
precision highp int;
in uvec2 aSeg;
uniform highp sampler2D uXY;
uniform int uTexW;
uniform mat3 uView;
uniform vec2 uViewport;
uniform float uWidth;
vec2 vertexAt(uint i) {
  int k = int(i);
  return texelFetch(uXY, ivec2(k % uTexW, k / uTexW), 0).rg;
}
void main() {
  vec2 a = (uView * vec3(vertexAt(aSeg.x), 1.0)).xy;
  vec2 b = (uView * vec3(vertexAt(aSeg.y), 1.0)).xy;
  // in device pixels, y up
  vec2 d = (b - a) * uViewport * 0.5;
  float len = length(d);
  vec2 dir = len > 0.0 ? d / len : vec2(1.0, 0.0);
  vec2 nrm = vec2(-dir.y, dir.x);
  bool far = gl_VertexID >= 2;
  float side = (gl_VertexID & 1) == 0 ? -1.0 : 1.0;
  // the ends are squared off past the vertices by half the width, so that the corners of an outline have no gap
  float cap = uWidth > 2.5 ? 0.5 * uWidth : 0.0;
  vec2 off = nrm * side * 0.5 * uWidth + dir * (far ? cap : -cap);
  gl_Position = vec4((far ? b : a) + off * 2.0 / uViewport, 0.0, 1.0);
}
`;

const THICK_FRAGMENT = `#version 300 es
precision highp float;
uniform vec4 uColor;
out vec4 outColor;
void main() {
  outColor = vec4(uColor.rgb * uColor.a, uColor.a);
}
`;

export const thickVertex = (): string => THICK_VERTEX;
export const thickFragment = (): string => THICK_FRAGMENT;
