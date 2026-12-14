// Runs inside the browser page: reads the samples of a tile texture back, whatever its format. Integer and float
// textures cannot be attached to a framebuffer (R16I, RGB16UI, R32F without an extension), so a small program fetches
// each texel and writes its bits to an RGBA32UI target, which every WebGL2 context can read.
import type { TileTexture } from "@cnx/render";

const VERTEX = `#version 300 es
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

function fragment(tile: TileTexture): string {
  const sampler = tile.sampler === "uint" ? "usampler2D" : tile.sampler === "int" ? "isampler2D" : "sampler2D";
  const read =
    tile.sampler === "uint"
      ? "texelFetch(uTex, p, 0)"
      : tile.sampler === "int"
        ? "uvec4(texelFetch(uTex, p, 0))"
        : tile.dtype === "f32"
          ? "floatBitsToUint(texelFetch(uTex, p, 0))"
          : "uvec4(floor(texelFetch(uTex, p, 0) * 255.0 + 0.5))";
  return `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;
precision highp isampler2D;
uniform ${sampler} uTex;
out uvec4 o;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  o = ${read};
}`;
}

/**
 * The samples of a tile as the device holds them, `width * height * samples` numbers, rows from the top: integers as
 * they are (negative ones too) and floats as numbers; an 8-bit colour tile as 0 to 255.
 */
export function readTile(gl: WebGL2RenderingContext, tile: TileTexture): number[] {
  const make = (type: number, source: string): WebGLShader => {
    const sh = gl.createShader(type) as WebGLShader;
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    if (gl.getShaderParameter(sh, gl.COMPILE_STATUS) !== true) throw new Error(`readTile: ${gl.getShaderInfoLog(sh) ?? ""}`);
    return sh;
  };
  const program = gl.createProgram() as WebGLProgram;
  gl.attachShader(program, make(gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(program, make(gl.FRAGMENT_SHADER, fragment(tile)));
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true) throw new Error(`readTile: ${gl.getProgramInfoLog(program) ?? ""}`);

  const { width, height } = tile;
  const target = gl.createTexture() as WebGLTexture;
  gl.bindTexture(gl.TEXTURE_2D, target);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, width, height);
  const fb = gl.createFramebuffer() as WebGLFramebuffer;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("readTile: the RGBA32UI target is not complete");
  gl.viewport(0, 0, width, height);
  gl.disable(gl.SCISSOR_TEST);
  gl.disable(gl.BLEND);
  gl.useProgram(program);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tile.texture);
  gl.uniform1i(gl.getUniformLocation(program, "uTex"), 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const words = new Uint32Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA_INTEGER, gl.UNSIGNED_INT, words);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteFramebuffer(fb);
  gl.deleteTexture(target);
  gl.deleteProgram(program);

  const out: number[] = [];
  const signed = new Int32Array(words.buffer);
  const floats = new Float32Array(words.buffer);
  // row 0 of the target is row 0 of the tile
  for (let i = 0; i < width * height; i++) {
    for (let s = 0; s < tile.samples; s++) {
      const at = i * 4 + s;
      out.push(tile.sampler === "int" ? (signed[at] as number) : tile.dtype === "f32" ? (floats[at] as number) : (words[at] as number));
    }
  }
  return out;
}

/** A canvas with a WebGL2 context of its own, for tests of the cache without a renderer. */
export function makeContext(): WebGL2RenderingContext {
  const canvas = document.createElement("canvas");
  canvas.width = 16;
  canvas.height = 16;
  const gl = canvas.getContext("webgl2");
  if (gl === null) throw new Error("no WebGL2 context");
  return gl;
}
