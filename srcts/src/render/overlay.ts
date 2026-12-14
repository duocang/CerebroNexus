// What a panel draws over (or under) its points: line segments, filled convex polygons and single-colour points, in
// the coordinates of the space. Lines are drawn as one thin GL line each when they are about one device pixel wide
// (all a GL line can be), and as thin quads, one instance for each segment, when they are wider: a line of a CSS pixel
// is then a CSS pixel on a screen of any density (FP-01). The vertices of a quad line are read in the shader from a
// texture that holds the line's `xy`, so the arrays that the page keeps are the ones the GPU draws from.
import { compileProgram, makeTexture } from "./gl";
import type { BufferCache } from "./gl";
import type { UploadStats } from "./gl";
import { parseColor, RenderError } from "./palette";
import { overlayFragment, overlayVertex, thickFragment, thickVertex } from "./shaders";
import { viewMatrix } from "./view";
import type { Bounds, Rect } from "./view";
import type { Camera } from "@cnx/state";
import type { CellPass, OverlayLayer } from "./renderer";

/** Vertices to a row of the texture of a thick line's vertices. */
const TEXTURE_WIDTH = 4096;

/** A line this many device pixels wide or less is drawn as a GL line. */
const THIN = 1.5;

type Loc = Record<string, WebGLUniformLocation | null>;

interface Program {
  program: WebGLProgram;
  loc: Loc;
}

/** The overlays a panel is drawn with, in the coordinates of one space. */
export interface OverlayTarget {
  camera: Camera;
  rect: Rect;
  overlay?: OverlayLayer | undefined;
}

export class OverlayDrawer {
  private thin: (Program & { aXY: number }) | null = null;
  private thick: (Program & { aSeg: number }) | null = null;
  private readonly textures = new Map<Float32Array, { texture: WebGLTexture; rows: number }>();
  private readonly maxTexture: number;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly buffers: BufferCache,
    private readonly stats: UploadStats,
    private readonly maxPoint: number,
    private readonly dpr: () => number,
  ) {
    this.maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
  }

  /** The arrays a layer reads. */
  arrays(layer: OverlayLayer | undefined): ArrayBufferView[] {
    if (layer === undefined) return [];
    const out: ArrayBufferView[] = [];
    if (layer.lines !== undefined) out.push(layer.lines.xy, layer.lines.segments);
    if (layer.points !== undefined) out.push(layer.points.xy);
    for (const p of layer.polygons ?? []) out.push(p.xy, p.ring);
    if (layer.cells !== undefined) {
      out.push(layer.cells.xy);
      for (const pass of [...layer.cells.under, ...(layer.cells.over ?? [])]) {
        if (pass.segments !== undefined) out.push(pass.segments);
        if (pass.triangles !== undefined) out.push(pass.triangles);
      }
    }
    return out;
  }

  /** Gives the GPU copy of an array back. */
  release(a: ArrayBufferView): void {
    this.buffers.release(a);
    const t = this.textures.get(a as Float32Array);
    if (t !== undefined) {
      this.gl.deleteTexture(t.texture);
      this.textures.delete(a as Float32Array);
    }
  }

  dispose(): void {
    for (const t of this.textures.values()) this.gl.deleteTexture(t.texture);
    this.textures.clear();
    if (this.thin !== null) this.gl.deleteProgram(this.thin.program);
    if (this.thick !== null) this.gl.deleteProgram(this.thick.program);
    this.thin = null;
    this.thick = null;
  }

  private thinProgram(): Program & { aXY: number } {
    if (this.thin === null) {
      const g = this.gl;
      const program = compileProgram(g, overlayVertex(), overlayFragment());
      const loc: Loc = {};
      for (const u of ["uView", "uSize", "uColor", "uRound"]) loc[u] = g.getUniformLocation(program, u);
      this.thin = { program, loc, aXY: g.getAttribLocation(program, "aXY") };
    }
    return this.thin;
  }

  private thickProgram(): Program & { aSeg: number } {
    if (this.thick === null) {
      const g = this.gl;
      const program = compileProgram(g, thickVertex(), thickFragment());
      const loc: Loc = {};
      for (const u of ["uView", "uColor", "uXY", "uTexW", "uViewport", "uWidth"]) loc[u] = g.getUniformLocation(program, u);
      this.thick = { program, loc, aSeg: g.getAttribLocation(program, "aSeg") };
    }
    return this.thick;
  }

  /** The vertices of a line as a texture, two floats to a texel, made once for as long as the array lives. */
  private vertexTexture(xy: Float32Array): { texture: WebGLTexture; rows: number } {
    const have = this.textures.get(xy);
    if (have !== undefined) return have;
    const g = this.gl;
    const n = xy.length / 2;
    const rows = Math.ceil(n / TEXTURE_WIDTH);
    if (rows > this.maxTexture) throw new RenderError(`a line of ${n} vertices does not fit in a texture of this device`);
    const texture = makeTexture(g, false);
    g.bindTexture(g.TEXTURE_2D, texture);
    g.texStorage2D(g.TEXTURE_2D, 1, g.RG32F, TEXTURE_WIDTH, rows);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    const full = Math.floor(n / TEXTURE_WIDTH);
    if (full > 0) g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, TEXTURE_WIDTH, full, g.RG, g.FLOAT, xy.subarray(0, full * TEXTURE_WIDTH * 2));
    const rest = n - full * TEXTURE_WIDTH;
    if (rest > 0) g.texSubImage2D(g.TEXTURE_2D, 0, 0, full, rest, 1, g.RG, g.FLOAT, xy.subarray(full * TEXTURE_WIDTH * 2));
    this.stats.textureUploads += 1;
    this.stats.bufferBytes += xy.byteLength;
    const made = { texture, rows };
    this.textures.set(xy, made);
    return made;
  }

  private color(loc: Loc, c: string, opacity: number): void {
    const rgba = parseColor(c);
    this.gl.uniform4f(loc.uColor ?? null, rgba[0] / 255, rgba[1] / 255, rgba[2] / 255, (rgba[3] / 255) * opacity);
  }

  private attrib(loc: number, buffer: WebGLBuffer, size: number, type: number, integer: boolean): void {
    if (loc < 0) return;
    const g = this.gl;
    g.bindBuffer(g.ARRAY_BUFFER, buffer);
    g.enableVertexAttribArray(loc);
    if (integer) g.vertexAttribIPointer(loc, size, type, 0, 0);
    else g.vertexAttribPointer(loc, size, type, false, 0, 0);
  }

  /** Segments `segments` of the vertices `xy`, `width` CSS pixels wide. */
  private lines(view: Float32Array, rect: Rect, xy: Float32Array, segments: Uint32Array, color: string, opacity: number, width: number): void {
    if (segments.length === 0) return;
    const g = this.gl;
    const ratio = this.dpr();
    if (width * ratio <= THIN) {
      const { program, loc, aXY } = this.thinProgram();
      g.useProgram(program);
      g.uniformMatrix3fv(loc.uView ?? null, false, view);
      this.color(loc, color, opacity);
      g.uniform1f(loc.uRound ?? null, 0);
      g.uniform1f(loc.uSize ?? null, 1);
      for (let k = 0; k < 12; k++) g.disableVertexAttribArray(k);
      this.attrib(aXY, this.buffers.get(xy), 2, g.FLOAT, false);
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.buffers.get(segments, g.ELEMENT_ARRAY_BUFFER));
      g.drawElements(g.LINES, segments.length, g.UNSIGNED_INT, 0);
      return;
    }
    const { program, loc, aSeg } = this.thickProgram();
    const tex = this.vertexTexture(xy);
    g.useProgram(program);
    for (let k = 0; k < 12; k++) g.disableVertexAttribArray(k);
    g.uniformMatrix3fv(loc.uView ?? null, false, view);
    this.color(loc, color, opacity);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, tex.texture);
    g.uniform1i(loc.uXY ?? null, 0);
    g.uniform1i(loc.uTexW ?? null, TEXTURE_WIDTH);
    g.uniform2f(loc.uViewport ?? null, rect.width * ratio, rect.height * ratio);
    g.uniform1f(loc.uWidth ?? null, width * ratio);
    this.attrib(aSeg, this.buffers.get(segments), 2, g.UNSIGNED_INT, true);
    g.vertexAttribDivisor(aSeg, 1);
    g.drawArraysInstanced(g.TRIANGLE_STRIP, 0, 4, segments.length / 2);
    g.vertexAttribDivisor(aSeg, 0);
    g.disableVertexAttribArray(aSeg);
  }

  private polygons(view: Float32Array, rect: Rect, layer: OverlayLayer): void {
    const g = this.gl;
    for (const p of layer.polygons ?? []) {
      if (p.xy.length < 6) continue;
      const { program, loc, aXY } = this.thinProgram();
      g.useProgram(program);
      for (let k = 0; k < 12; k++) g.disableVertexAttribArray(k);
      g.uniformMatrix3fv(loc.uView ?? null, false, view);
      this.color(loc, p.fill, p.fillOpacity);
      g.uniform1f(loc.uRound ?? null, 0);
      g.uniform1f(loc.uSize ?? null, 1);
      this.attrib(aXY, this.buffers.get(p.xy), 2, g.FLOAT, false);
      // a convex polygon is a fan about its first vertex
      g.drawArrays(g.TRIANGLE_FAN, 0, p.xy.length / 2);
      this.lines(view, rect, p.xy, p.ring, p.line, p.lineOpacity, p.lineWidth);
    }
  }

  /** The passes of the cells' polygons: fills as triangles, outlines as lines, in the order given. */
  private cells(view: Float32Array, rect: Rect, xy: Float32Array, passes: readonly CellPass[]): void {
    const g = this.gl;
    for (const pass of passes) {
      if (pass.triangles !== undefined && pass.triangles.length > 0) {
        const { program, loc, aXY } = this.thinProgram();
        g.useProgram(program);
        for (let k = 0; k < 12; k++) g.disableVertexAttribArray(k);
        g.uniformMatrix3fv(loc.uView ?? null, false, view);
        this.color(loc, pass.color, pass.opacity);
        g.uniform1f(loc.uRound ?? null, 0);
        g.uniform1f(loc.uSize ?? null, 1);
        this.attrib(aXY, this.buffers.get(xy), 2, g.FLOAT, false);
        g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, this.buffers.get(pass.triangles, g.ELEMENT_ARRAY_BUFFER));
        g.drawElements(g.TRIANGLES, pass.triangles.length, g.UNSIGNED_INT, 0);
      }
      if (pass.segments !== undefined) this.lines(view, rect, xy, pass.segments, pass.color, pass.opacity, pass.width ?? 1);
    }
  }

  /** The lines and polygons meant to lie under the points (`below`), or the rest, over them. */
  draw(spec: OverlayTarget, bounds: Bounds, yDown: boolean, below: boolean): void {
    const layer = spec.overlay;
    const camera = spec.camera;
    if (layer === undefined || camera.kind !== "2d") return;
    const lines = layer.lines !== undefined && layer.lines.segments.length > 0 && (layer.lines.below === true) === below ? layer.lines : undefined;
    const points = !below && layer.points !== undefined && layer.points.xy.length > 0 ? layer.points : undefined;
    const polygons = below && (layer.polygons?.length ?? 0) > 0;
    const cells = layer.cells !== undefined && (below ? layer.cells.under : (layer.cells.over ?? [])).length > 0 ? layer.cells : undefined;
    if (lines === undefined && points === undefined && !polygons && cells === undefined) return;
    const g = this.gl;
    const view = viewMatrix(camera, bounds, spec.rect, yDown).matrix;
    if (cells !== undefined) this.cells(view, spec.rect, cells.xy, below ? cells.under : (cells.over ?? []));
    if (polygons) this.polygons(view, spec.rect, layer);
    if (lines !== undefined) this.lines(view, spec.rect, lines.xy, lines.segments, lines.color, lines.opacity, lines.width ?? 1);
    if (points !== undefined) {
      const { program, loc, aXY } = this.thinProgram();
      g.useProgram(program);
      for (let k = 0; k < 12; k++) g.disableVertexAttribArray(k);
      g.uniformMatrix3fv(loc.uView ?? null, false, view);
      this.color(loc, points.color, points.opacity);
      g.uniform1f(loc.uRound ?? null, 1);
      g.uniform1f(loc.uSize ?? null, Math.min(this.maxPoint, Math.max(1, points.size * this.dpr())));
      this.attrib(aXY, this.buffers.get(points.xy), 2, g.FLOAT, false);
      g.drawArrays(g.POINTS, 0, points.xy.length / 2);
    }
  }
}
