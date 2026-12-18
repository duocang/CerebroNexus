// The small parts under the renderer: programs, buffers and textures. Every
// upload is counted, so a test can say "this change uploaded nothing".
import { RenderError } from "./palette";

export interface UploadStats {
  /** `bufferData` calls: coordinates, flags, columns, draw order. */
  bufferUploads: number;
  bufferBytes: number;
  /** `texImage2D` calls: palettes and colour ramps. */
  textureUploads: number;
  /** Tiles of a tiled picture (VIV-13c): textures held, bytes they take, tiles sent, tiles taken out to stay in the budget. */
  tileTextures: number;
  tileBytes: number;
  tileUploads: number;
  tileEvictions: number;
  /** Tile draws (one tile of one channel is one) since the renderer was made (VIV-13d). */
  tilesDrawn: number;
}

export function newStats(): UploadStats {
  return { bufferUploads: 0, bufferBytes: 0, textureUploads: 0, tileTextures: 0, tileBytes: 0, tileUploads: 0, tileEvictions: 0, tilesDrawn: 0 };
}

export interface PendingProgram {
  finish(): WebGLProgram;
  dispose(): void;
}

/** Submit both shaders and the link without making the main thread wait for a status. */
export function queueProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): PendingProgram {
  const make = (type: number, source: string): WebGLShader => {
    const sh = gl.createShader(type);
    if (sh === null) throw new RenderError("could not create a shader");
    gl.shaderSource(sh, source);
    gl.compileShader(sh);
    return sh;
  };
  const prog = gl.createProgram();
  if (prog === null) throw new RenderError("could not create a program");
  const shaders: WebGLShader[] = [];
  const dispose = (): void => {
    for (const sh of shaders) gl.deleteShader(sh);
    gl.deleteProgram(prog);
  };
  try {
    shaders.push(make(gl.VERTEX_SHADER, vertex));
    shaders.push(make(gl.FRAGMENT_SHADER, fragment));
    for (const sh of shaders) gl.attachShader(prog, sh);
    gl.linkProgram(prog);
  } catch (error) {
    dispose();
    throw error;
  }
  return {
    finish() {
      if (gl.getProgramParameter(prog, gl.LINK_STATUS) !== true) {
        const failed = shaders.find((sh) => gl.getShaderParameter(sh, gl.COMPILE_STATUS) !== true);
        const error = failed === undefined
          ? `program does not link: ${gl.getProgramInfoLog(prog) ?? ""}`
          : `shader does not compile: ${gl.getShaderInfoLog(failed) ?? ""}`;
        dispose();
        throw new RenderError(error);
      }
      for (const sh of shaders) gl.deleteShader(sh);
      return prog;
    },
    dispose,
  };
}

export function compileProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string): WebGLProgram {
  return queueProgram(gl, vertex, fragment).finish();
}

/** A GPU copy of a typed array, made once for as long as the array lives. */
export class BufferCache {
  private readonly buffers = new Map<ArrayBufferView, WebGLBuffer>();

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly stats: UploadStats,
  ) {}

  /** The buffer holding `data`, uploaded on the first ask. */
  get(data: ArrayBufferView, target: number = this.gl.ARRAY_BUFFER): WebGLBuffer {
    const have = this.buffers.get(data);
    if (have !== undefined) return have;
    const buf = this.gl.createBuffer();
    if (buf === null) throw new RenderError("could not create a buffer");
    this.gl.bindBuffer(target, buf);
    this.gl.bufferData(target, data as unknown as ArrayBufferView<ArrayBuffer>, this.gl.STATIC_DRAW);
    this.stats.bufferUploads += 1;
    this.stats.bufferBytes += data.byteLength;
    this.buffers.set(data, buf);
    return buf;
  }

  /** Replace the contents of a buffer made by `get` with new bytes of the same length. */
  update(data: ArrayBufferView, target: number = this.gl.ARRAY_BUFFER): void {
    const buf = this.get(data, target);
    this.gl.bindBuffer(target, buf);
    this.gl.bufferSubData(target, 0, data as unknown as ArrayBufferView<ArrayBuffer>);
    this.stats.bufferUploads += 1;
    this.stats.bufferBytes += data.byteLength;
  }

  has(data: ArrayBufferView): boolean {
    return this.buffers.has(data);
  }

  release(data: ArrayBufferView): void {
    const buf = this.buffers.get(data);
    if (buf === undefined) return;
    this.gl.deleteBuffer(buf);
    this.buffers.delete(data);
  }

  dispose(): void {
    for (const buf of this.buffers.values()) this.gl.deleteBuffer(buf);
    this.buffers.clear();
  }
}

export function makeTexture(gl: WebGL2RenderingContext, linear: boolean): WebGLTexture {
  const tex = gl.createTexture();
  if (tex === null) throw new RenderError("could not create a texture");
  gl.bindTexture(gl.TEXTURE_2D, tex);
  const filter = linear ? gl.LINEAR : gl.NEAREST;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return tex;
}

export function uploadRgba(
  gl: WebGL2RenderingContext,
  tex: WebGLTexture,
  data: Uint8Array,
  width: number,
  height: number,
  stats: UploadStats,
): void {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, data as Uint8Array<ArrayBuffer>);
  stats.textureUploads += 1;
}

/** Renderer names of software rasterisers (spec 8.7). */
export const SOFTWARE_RENDERER = /SwiftShader|Basic Render Driver|llvmpipe|softpipe|Software|WARP/i;

export function rendererName(gl: WebGL2RenderingContext): string {
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const raw = ext === null ? gl.getParameter(gl.RENDERER) : gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
  return typeof raw === "string" ? raw : "";
}
