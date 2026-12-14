// The pictures a panel draws behind its points (`PanelSpec.image`): one texture each, kept until removed, drawn as one
// quad placed by the picture's matrix (spec 8.4). Moved out of `renderer.ts` in VIV-13d; the behaviour is unchanged.
import { compileProgram, makeTexture } from "./gl";
import type { UploadStats } from "./gl";
import { imageFragment, imageVertex } from "./shaders";
import { viewMatrix } from "./view";
import type { Bounds } from "./view";
import type { PanelSpec } from "./renderer";

interface Picture {
  texture: WebGLTexture;
  width: number;
  height: number;
}

export class ImageDrawer {
  private readonly images = new Map<string, Picture>();
  private program: { program: WebGLProgram; loc: Record<string, WebGLUniformLocation | null> } | null = null;

  /** `attributes`: how many vertex attributes the other programs may have left enabled (this draw has none). */
  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly stats: UploadStats,
    private readonly attributes: number,
  ) {}

  add(id: string, source: TexImageSource, width: number, height: number): void {
    const g = this.gl;
    const old = this.images.get(id);
    if (old !== undefined) g.deleteTexture(old.texture);
    const texture = makeTexture(g, true);
    g.bindTexture(g.TEXTURE_2D, texture);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 1);
    g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, 0);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, source);
    g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, 0);
    this.stats.textureUploads += 1;
    this.images.set(id, { texture, width, height });
  }

  remove(id: string): void {
    const old = this.images.get(id);
    if (old === undefined) return;
    this.gl.deleteTexture(old.texture);
    this.images.delete(id);
  }

  has(id: string): boolean {
    return this.images.has(id);
  }

  draw(spec: PanelSpec, bounds: Bounds, yDown: boolean): void {
    const layer = spec.image;
    const camera = spec.camera;
    if (layer === undefined || camera.kind !== "2d") return;
    const img = this.images.get(layer.id);
    if (img === undefined) return;
    const g = this.gl;
    if (this.program === null) {
      const program = compileProgram(g, imageVertex(), imageFragment());
      const loc: Record<string, WebGLUniformLocation | null> = {};
      for (const u of ["uView", "uModel", "uPixels", "uImage", "uAlpha"]) loc[u] = g.getUniformLocation(program, u);
      this.program = { program, loc };
    }
    const { program, loc } = this.program;
    g.useProgram(program);
    // the points of an earlier panel left their attributes enabled; this draw has none
    for (let k = 0; k < this.attributes; k++) g.disableVertexAttribArray(k);
    g.uniformMatrix3fv(loc.uView ?? null, false, viewMatrix(camera, bounds, spec.rect, yDown).matrix);
    const [a, b, c, d, e, f] = layer.matrix;
    g.uniformMatrix3fv(loc.uModel ?? null, false, new Float32Array([a, b, 0, c, d, 0, e, f, 1]));
    g.uniform2f(loc.uPixels ?? null, img.width, img.height);
    g.uniform1f(loc.uAlpha ?? null, layer.opacity);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, img.texture);
    g.uniform1i(loc.uImage ?? null, 0);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }

  dispose(): void {
    for (const i of this.images.values()) this.gl.deleteTexture(i.texture);
    this.images.clear();
    if (this.program !== null) this.gl.deleteProgram(this.program.program);
    this.program = null;
  }
}
