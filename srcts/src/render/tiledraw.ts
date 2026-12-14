// Draws the tiled, multi-channel picture of a panel with WebGL2 (VIV-13d, spec 8.4, docs/rebuild/contracts.md "Tile
// layer"). Each visible channel is a pass of its own: the tiles that show, then the tiles of the coarsest level (so
// that something is under a fine tile that has not arrived), each a quad whose fragments fetch their texel and look
// the colour up in a 256-entry table. The channels are added (`blendFunc(ONE, ONE)`), so the colour, the window and
// the colour scale are uniforms and a table: changing them draws again and uploads no tile.
//
// Inside one channel a finer tile must hide the coarser one under it, not add to it. The finer tiles are drawn first
// and write a depth; the coarser tiles fail the depth test where a finer tile was drawn. A tile the file does not have
// writes depth too (and no colour): the coarser level is not used to fill it in. The depth is cleared between channels.
// With a split line (`tilesplit.ts`) a channel of the `left` or `right` side is cut at the line by the fragment shader.
//
// A picture is opaque where a visible channel has a tile (black under the colours) and the panel is not where it is
// not. With a panel background or a picture under it, or with an opacity below 1, the channels are added into a
// panel-sized texture first and that is laid over the panel; otherwise they are added straight into the cleared panel.
import { tileBox, visibleTiles } from "@cnx/derive";
import type { TileRef } from "@cnx/derive";
import { compileProgram, makeTexture, uploadRgba } from "./gl";
import type { UploadStats } from "./gl";
import { parseColor, RenderError } from "./palette";
import { colormapBytes, fadeBytes } from "./colormaps";
import type { PanelSpec } from "./renderer";
import type { TileCache, TileSampler, TileTexture } from "./tilecache";
import { composeFragment, composeVertex, tileDepthFragment, tileFragment, tileVertex } from "./tileshaders";
import { rgbFragment, rgbSamplerOf } from "./tilergb";
import type { RgbSampler } from "./tilergb";
import { sideCode, SPLIT_UNIFORMS, splitEdge } from "./tilesplit";
import { MAX_TILES_PER_DRAW } from "./tiletypes";
import type { TileChannel, TileKey, TileLayer } from "./tiletypes";
import { viewMatrix } from "./view";
import type { Bounds } from "./view";

/** Colour tables kept at once; the ones the last draw did not use are dropped past this. */
const LUT_LIMIT = 48;
/** Clip depths: a finer tile is nearer than a coarser one. */
const DEPTH_FINE = -0.5;
const DEPTH_COARSE = 0.5;

interface Program {
  program: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
}

interface Target {
  width: number;
  height: number;
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  depth: WebGLRenderbuffer;
}

/** The panel's rectangle on the canvas in device pixels, `y` from the bottom as GL wants it. */
export interface DeviceRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const TILE_UNIFORMS = ["uView", "uModel", "uOrigin", "uSize", "uScale", "uDepth", "uTile", "uLut", "uWindow", ...SPLIT_UNIFORMS];

/** The fragment program of a tile program kind. */
const fragmentOf = (kind: TileSampler | `rgb:${RgbSampler}` | "depth"): string =>
  kind === "depth" ? tileDepthFragment() : kind.startsWith("rgb:") ? rgbFragment(kind.slice(4) as RgbSampler) : tileFragment(kind as TileSampler);

const hex = (color: string): [number, number, number] => {
  const c = parseColor(color);
  return [c[0], c[1], c[2]];
};

export class TileDrawer {
  private readonly programs = new Map<string, Program>();
  private readonly luts = new Map<string, WebGLTexture>();
  private target: Target | null = null;

  /** `attributes`: how many vertex attributes the other programs may have left enabled (these draws have none). */
  constructor(
    private readonly gl: WebGL2RenderingContext,
    private readonly cache: TileCache,
    private readonly stats: UploadStats,
    private readonly attributes: number,
  ) {}

  /** Draws the panel's tiled picture over what the panel holds; the viewport and the scissor box are the panel's. */
  draw(id: string, spec: PanelSpec, bounds: Bounds, yDown: boolean, dpr: number, device: DeviceRect): void {
    const layer = spec.tiles;
    const camera = spec.camera;
    if (layer === undefined || camera.kind !== "2d") return;
    // a colour picture is one picture: its channel settings (visible, window, colour, scale) are not read
    const channels = layer.rgb ? layer.channels.slice(0, 1) : layer.channels.filter((c) => c.visible);
    const shown = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera, bounds, rect: spec.rect, yDown, dpr, maxTiles: MAX_TILES_PER_DRAW });
    if (shown.truncated) {
      throw new RenderError(`tile layer "${layer.id}": more than ${MAX_TILES_PER_DRAW} tiles show even at the coarsest of its ${layer.levels.length} level(s)`);
    }
    const keyOf = (ref: TileRef, channel: number): TileKey => ({ ...ref, z: layer.plane.z, t: layer.plane.t, channel });
    const wanted = [...shown.tiles, ...shown.coarse];
    this.cache.pin(id, layer.id, channels.flatMap((ch) => wanted.map((ref) => keyOf(ref, ch.index))));
    this.cache.drawn = 0;
    if (channels.length === 0 || wanted.length === 0) return;

    const g = this.gl;
    const direct = layer.opacity === 1 && spec.image === undefined && (spec.background === undefined || parseColor(spec.background)[3] === 0);
    const target = direct ? null : this.targetOf(device.width, device.height);
    if (target !== null) {
      g.bindFramebuffer(g.FRAMEBUFFER, target.framebuffer);
      g.viewport(0, 0, device.width, device.height);
      g.scissor(0, 0, device.width, device.height);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT);
    }
    for (let k = 0; k < this.attributes; k++) g.disableVertexAttribArray(k);
    const used = new Set<string>();
    let drawn = 0;
    try {
      g.blendFunc(g.ONE, g.ONE);
      g.enable(g.DEPTH_TEST);
      g.depthFunc(g.LESS);
      g.depthMask(true);
      const view = viewMatrix(camera, bounds, spec.rect, yDown).matrix;
      const edge = splitEdge(layer, view, device.x, device.width, target !== null);
      for (const ch of channels) {
        g.clear(g.DEPTH_BUFFER_BIT);
        const lutKey = layer.rgb ? null : this.lutOf(ch);
        if (lutKey !== null) used.add(lutKey);
        const groups: Array<{ refs: readonly TileRef[]; depth: number }> = [
          { refs: shown.tiles, depth: DEPTH_FINE },
          { refs: shown.coarse, depth: DEPTH_COARSE },
        ];
        for (const group of groups) {
          const real: Array<{ ref: TileRef; tex: TileTexture }> = [];
          const absent: TileRef[] = [];
          for (const ref of group.refs) {
            const tex = this.cache.get(layer.id, keyOf(ref, ch.index));
            if (tex === undefined) continue;
            if (tex === null) absent.push(ref);
            else real.push({ ref, tex });
          }
          if (real.length > 0) {
            const first = real[0] as { tex: TileTexture };
            const p = this.program(layer.rgb ? `rgb:${rgbSamplerOf(first.tex.sampler)}` : first.tex.sampler);
            this.begin(p, layer, view, layer.rgb ? null : ch, lutKey, edge);
            for (const { ref, tex } of real) {
              this.quad(p, layer, ref, group.depth, tex.width, tex.height);
              g.activeTexture(g.TEXTURE0);
              g.bindTexture(g.TEXTURE_2D, tex.texture);
              g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
              drawn += 1;
            }
          }
          if (absent.length > 0) {
            const p = this.program("depth");
            this.begin(p, layer, view, null, null, null);
            g.colorMask(false, false, false, false);
            for (const ref of absent) {
              this.quad(p, layer, ref, group.depth, Infinity, Infinity);
              g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
            }
            g.colorMask(true, true, true, true);
          }
        }
      }
    } finally {
      g.colorMask(true, true, true, true);
      g.disable(g.DEPTH_TEST);
      g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
      if (target !== null) {
        g.bindFramebuffer(g.FRAMEBUFFER, null);
        g.viewport(device.x, device.y, device.width, device.height);
        g.scissor(device.x, device.y, device.width, device.height);
      }
    }
    if (target !== null) this.laySource(target, layer.opacity, device);
    this.cache.drawn = drawn;
    this.stats.tilesDrawn += drawn;
    this.trimLuts(used);
  }

  dispose(): void {
    const g = this.gl;
    for (const p of this.programs.values()) g.deleteProgram(p.program);
    this.programs.clear();
    for (const t of this.luts.values()) g.deleteTexture(t);
    this.luts.clear();
    this.dropTarget();
  }

  /** The program for a sampler type; `"rgb:..."` draws a colour picture, `"depth"` writes depth only, `"compose"` lays the off-screen picture on the panel. */
  private program(kind: TileSampler | `rgb:${RgbSampler}` | "depth" | "compose"): Program {
    const have = this.programs.get(kind);
    if (have !== undefined) return have;
    const g = this.gl;
    const program = kind === "compose" ? compileProgram(g, composeVertex(), composeFragment()) : compileProgram(g, tileVertex(), fragmentOf(kind));
    const loc: Program["loc"] = {};
    for (const u of kind === "compose" ? ["uSource", "uOrigin", "uOpacity"] : TILE_UNIFORMS) loc[u] = g.getUniformLocation(program, u);
    const made = { program, loc };
    this.programs.set(kind, made);
    return made;
  }

  /** Makes `p` current and sets what every tile of the pass shares. */
  private begin(p: Program, layer: TileLayer, view: Float32Array, ch: TileChannel | null, lutKey: string | null, edge: number | null): void {
    const g = this.gl;
    g.useProgram(p.program);
    g.uniformMatrix3fv(p.loc.uView ?? null, false, view);
    const [a, b, c, d, e, f] = layer.matrix;
    g.uniformMatrix3fv(p.loc.uModel ?? null, false, new Float32Array([a, b, 0, c, d, 0, e, f, 1]));
    g.uniform1i(p.loc.uTile ?? null, 0);
    if (ch === null || lutKey === null) return;
    g.uniform2f(p.loc.uWindow ?? null, ch.min, ch.max);
    g.uniform1f(p.loc.uSplitX ?? null, edge ?? 0);
    g.uniform1i(p.loc.uSide ?? null, sideCode(edge, ch));
    g.uniform1i(p.loc.uLut ?? null, 1);
    g.activeTexture(g.TEXTURE1);
    g.bindTexture(g.TEXTURE_2D, this.luts.get(lutKey) as WebGLTexture);
    g.activeTexture(g.TEXTURE0);
  }

  /** Places the quad of one tile: its first pixel, the pixels of it that exist, and the scale of its level. */
  private quad(p: Program, layer: TileLayer, ref: TileRef, depth: number, storedWidth: number, storedHeight: number): void {
    const g = this.gl;
    const lv = layer.levels[ref.level] as TileLayer["levels"][number];
    const box = tileBox(lv, ref.x, ref.y);
    g.uniform2f(p.loc.uOrigin ?? null, box.x0, box.y0);
    g.uniform2f(p.loc.uSize ?? null, Math.min(box.x1 - box.x0, storedWidth), Math.min(box.y1 - box.y0, storedHeight));
    g.uniform2f(p.loc.uScale ?? null, layer.width / lv.width, layer.height / lv.height);
    g.uniform1f(p.loc.uDepth ?? null, depth);
  }

  /** The table of a channel: made on first use, then kept. Returns its name. */
  private lutOf(ch: TileChannel): string {
    const name = ch.colormap !== null ? `map:${ch.colormap}` : `fade:${ch.color.toLowerCase()}`;
    if (this.luts.has(name)) return name;
    const texture = makeTexture(this.gl, false);
    uploadRgba(this.gl, texture, ch.colormap !== null ? colormapBytes(ch.colormap) : fadeBytes(hex(ch.color)), 256, 1, this.stats);
    this.luts.set(name, texture);
    return name;
  }

  private trimLuts(used: ReadonlySet<string>): void {
    if (this.luts.size <= LUT_LIMIT) return;
    for (const [name, texture] of this.luts) {
      if (this.luts.size <= LUT_LIMIT) return;
      if (used.has(name)) continue;
      this.gl.deleteTexture(texture);
      this.luts.delete(name);
    }
  }

  /** The off-screen picture, the size of the panel; made again when the panel's size changes. */
  private targetOf(width: number, height: number): Target {
    if (this.target !== null && this.target.width === width && this.target.height === height) return this.target;
    this.dropTarget();
    const g = this.gl;
    const texture = makeTexture(g, false);
    g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, width, height, 0, g.RGBA, g.UNSIGNED_BYTE, null);
    const depth = g.createRenderbuffer();
    const framebuffer = g.createFramebuffer();
    g.bindRenderbuffer(g.RENDERBUFFER, depth);
    g.renderbufferStorage(g.RENDERBUFFER, g.DEPTH_COMPONENT16, width, height);
    g.bindFramebuffer(g.FRAMEBUFFER, framebuffer);
    g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, texture, 0);
    g.framebufferRenderbuffer(g.FRAMEBUFFER, g.DEPTH_ATTACHMENT, g.RENDERBUFFER, depth);
    const status = g.checkFramebufferStatus(g.FRAMEBUFFER);
    g.bindFramebuffer(g.FRAMEBUFFER, null);
    this.target = { width, height, framebuffer, texture, depth };
    if (status !== g.FRAMEBUFFER_COMPLETE) {
      this.dropTarget();
      throw new RenderError(`the off-screen target for a ${width} x ${height} panel is not complete (status ${status})`);
    }
    return this.target;
  }

  private dropTarget(): void {
    const t = this.target;
    if (t === null) return;
    this.gl.deleteFramebuffer(t.framebuffer);
    this.gl.deleteTexture(t.texture);
    this.gl.deleteRenderbuffer(t.depth);
    this.target = null;
  }

  /** Lays the off-screen picture on the panel, scaled by the opacity, over what the panel holds. */
  private laySource(target: Target, opacity: number, device: DeviceRect): void {
    const g = this.gl;
    const p = this.program("compose");
    g.useProgram(p.program);
    g.activeTexture(g.TEXTURE0);
    g.bindTexture(g.TEXTURE_2D, target.texture);
    g.uniform1i(p.loc.uSource ?? null, 0);
    g.uniform2i(p.loc.uOrigin ?? null, device.x, device.y);
    g.uniform1f(p.loc.uOpacity ?? null, opacity);
    g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
  }
}
