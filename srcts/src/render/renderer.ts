// The one WebGL2 context of a page (spec 8.4). Panels are viewports of it.
// Coordinates go to the GPU once per space; colouring only changes small
// textures and uniforms; a frame draws the panels that changed. A browser that
// cannot make the context gets the Canvas 2D renderer instead (spec 8.7).
import { rotation3, sphereOf } from "@cnx/state";
import type { Camera, Sphere } from "@cnx/state";
import { canvas2dOnly, recordGpuCapability } from "./backend";
import { createCanvas2dRenderer } from "./canvas2d";
import { FLAG_HIDDEN, FLAG_SELECTED } from "./flags";
import { BufferCache, makeTexture, newStats, rendererName, queueProgram, SOFTWARE_RENDERER, uploadRgba } from "./gl";
import type { PendingProgram, UploadStats } from "./gl";
import { paletteBytes, parseColor, RAMPS, rampBytes, RenderError } from "./palette";
import type { RampName } from "./palette";
import { OverlayDrawer } from "./overlay";
import { ImageDrawer } from "./imagelayer";
import { TileCache } from "./tilecache";
import { TileDrawer } from "./tiledraw";
import { tilesWaiting } from "./tilewaiting";
import { fragmentSource, vertexSource } from "./shaders";
import type { Mode } from "./shaders";
import type { DecodedTile, TileKey, TileLayer, TileStats } from "./tiletypes";
import { viewMatrix, viewMatrix3 } from "./view";
import type { Bounds, Rect } from "./view";

export type Coloring =
  | { kind: "none"; color?: string }
  | {
      kind: "cat";
      /** One level code per point. */
      codes: Uint8Array | Uint16Array;
      /** One colour per level. */
      colors: readonly string[];
      /** Codes of levels not drawn. */
      hidden?: readonly number[];
    }
  | { kind: "num"; values: Float32Array; ramp: RampName | readonly string[]; min: number; max: number }
  | {
      kind: "rgb";
      values: readonly [Float32Array, Float32Array, Float32Array];
      /** The value that is full intensity, per channel. */
      max: readonly [number, number, number];
    };

export interface SpaceInput {
  /** x, y of every point, y down for a spatial section. */
  xy: Float32Array;
  /** The place of each point in a fixed random order of all its cells (a permutation of 0..n-1). */
  rank: Uint32Array | (() => Uint32Array);
  bounds: Bounds;
  yDown: boolean;
  /** The third coordinate; a space that has it is drawn with a 3D camera. */
  z?: Float32Array;
  /** The size of every point relative to the panel's `size` (a node standing for many cells is larger); one for each point. */
  sizes?: Float32Array;
  /** Where each point is when a panel's `mix` is 1; `xy` is where it is when `mix` is 0. Both stay on the GPU: moving the mix changes a number, not a buffer. */
  xy2?: Float32Array;
}

export interface PanelSpec {
  space: string;
  /** CSS pixels from the top left of the canvas. */
  rect: Rect;
  camera: Camera;
  coloring: Coloring;
  /** Point diameter in CSS pixels. */
  size: number;
  /** 0 to 1. */
  opacity: number;
  /** Share of the points drawn, 0 to 1. */
  share: number;
  /** How far the points of a space with `xy2` are from `xy` to `xy2`, 0 to 1 (default 0). */
  mix?: number;
  /** Draw the points not selected faint. */
  dimUnselected?: boolean;
  /** A thin grey ring around every point (the old Viewer's "Draw border around cells"). */
  border?: boolean;
  /** `#rrggbb[aa]`; default transparent. */
  background?: string;
  /** A picture drawn behind the points. */
  image?: ImageLayer;
  /** A large tiled, multi-channel picture drawn behind the points, over `image` (VIV-13); its samples come through `putTile`. */
  tiles?: TileLayer;
  /** Lines and points drawn over the points, with the same camera. */
  overlay?: OverlayLayer;
  /** A ring round each point: a colour (`#rrggbb[aa]`, its alpha says how strong) and a width in CSS pixels. */
  rim?: { color: string; width: number };
}

/** One pass over the polygons of cells (VIV-16): the triangles of their fill or the sides of their outline, one colour. */
export interface CellPass {
  /** Two vertex numbers of the layer's `xy` for each side to stroke. */
  segments?: Uint32Array;
  /** Three vertex numbers for each triangle to fill. */
  triangles?: Uint32Array;
  /** `#rrggbb[aa]`. */
  color: string;
  /** 0 to 1. */
  opacity: number;
  /** CSS pixels of a stroke; default 1. */
  width?: number;
}

/** What a panel draws over (or under) its points, in the coordinates of its space (a 2D camera only). */
export interface OverlayLayer {
  /**
   * The polygons of cells (VIV-16): `xy` holds every vertex of a section once and the passes pick vertices from it, so
   * the vertices go to the GPU once while the passes change with the view. `under` is drawn under the points, in order
   * (the fills and outlines of the cells); `over` over them (the ring of the cell the pointer is on, the picked cell).
   */
  cells?: { xy: Float32Array; under: CellPass[]; over?: CellPass[] };
  lines?: {
    /** Draw the lines under the points instead of over them (the edges of a network). */
    below?: boolean;
    /** x, y of the vertices, interleaved. */
    xy: Float32Array;
    /** Two vertex numbers for each line segment. */
    segments: Uint32Array;
    /** `#rrggbb[aa]`. */
    color: string;
    /** 0 to 1. */
    opacity: number;
    /** CSS pixels; default 1. A width of about one device pixel or less is a GL line, a wider one is drawn as quads (FP-01). */
    width?: number;
  };
  /** Closed convex polygons (the hull of a group): filled, and outlined by `ring`. They lie under the points. */
  polygons?: Array<{
    /** x, y of the vertices, interleaved, not repeating the first at the end. */
    xy: Float32Array;
    /** Two vertex numbers for each side of the outline. */
    ring: Uint32Array;
    fill: string;
    fillOpacity: number;
    line: string;
    lineOpacity: number;
    /** CSS pixels. */
    lineWidth: number;
  }>;
  points?: {
    xy: Float32Array;
    color: string;
    /** Diameter in CSS pixels. */
    size: number;
    opacity: number;
  };
}

/** A picture added with `addImage`, placed in the coordinates of the space. */
export interface ImageLayer {
  id: string;
  /** `[a, b, c, d, e, f]`: a pixel `(x, y)` of the picture lands at `(a x + c y + e, b x + d y + f)` of the space. */
  matrix: readonly [number, number, number, number, number, number];
  /** 0 to 1. */
  opacity: number;
}

export { FLAG_HIDDEN, FLAG_SELECTED };

export interface RendererOptions {
  /** Ask for a context only if it is not a software one (spec 8.7). */
  failIfMajorPerformanceCaveat?: boolean;
  /** Frame scheduler; default `requestAnimationFrame`. */
  raf?: (callback: () => void) => number;
  cancelRaf?: (handle: number) => void;
  /** Bytes of tiles the renderer keeps (default `TILE_BUDGET_BYTES`); a test sets a small one. */
  tileBudgetBytes?: number;
  /** Draw on a 2D canvas even where a WebGL2 context could be made; omitted, the Preferences' GPU acceleration switch decides (`backend.ts`). */
  forceCanvas2d?: boolean;
}

interface Space extends SpaceInput {
  n: number;
  sphere: Sphere | null;
  rankF: Float32Array | null;
  flags: Uint8Array;
  order: Uint32Array | null;
}

interface PanelGpu {
  palette: WebGLTexture | null;
  paletteKey: string;
}

interface ProgramInfo {
  program: WebGLProgram;
  loc: Record<string, WebGLUniformLocation | null>;
  attr: Record<string, number>;
}

/** The width of the ring of a point with a border, in CSS pixels (the old Viewer's 0.7). */
const BORDER_PX = 0.7;

const UNIFORMS = ["uMix", "uRot", "uTarget", "uRadius", "uView", "uSize", "uShare", "uBase", "uDim", "uOpacity", "uBorder", "uPalette", "uRamp", "uRange", "uMax", "uMaxPoint", "uRim", "uRimFrac"];
const ATTRIBUTES = ["aXY", "aRank", "aFlag", "aZ", "aCode", "aVal", "aV0", "aV1", "aV2", "aSize", "aXY2"];

export interface Renderer {
  readonly stats: UploadStats & { frames: number; panelDraws: number };
  /**
   * The name the driver gives its renderer, whether it is a software one, and which drawing code is in use.
   * The Canvas 2D renderer counts as software: the pages treat it as a browser without a GPU.
   */
  readonly device: { name: string; software: boolean; backend: "webgl2" | "canvas2d" };
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  addSpace(id: string, input: SpaceInput): void;
  removeSpace(id: string): void;
  /** Bytes per point: bit 0 hides the point, bit 1 marks it selected. */
  setFlags(spaceId: string, flags: Uint8Array): void;
  /** The order the points are drawn in (the last are on top); `null` for the stored order. */
  setOrder(spaceId: string, order: Uint32Array | null): void;
  /** Keeps a picture as a texture until it is removed. */
  addImage(id: string, source: TexImageSource, width: number, height: number): void;
  removeImage(id: string): void;
  hasImage(id: string): boolean;
  /**
   * Gives the renderer the samples of one channel's tile of the picture `image` (a `TileLayer.id`), or `null` when the
   * file has no tile there (the tile then counts as held and draws nothing). A tile that is already held is replaced.
   * The WebGL2 renderer keeps no CPU copy (the Canvas 2D one keeps the samples by reference: it composes from them). Throws `RenderError` for a key outside the picture's levels, a sample type that is
   * not the picture's, or a fifth picture (`TILE_IMAGE_LIMIT`).
   */
  putTile(image: string, key: TileKey, tile: DecodedTile | null): void;
  /** Whether `putTile` was given this tile and it has not been taken out since (to stay in the budget, or by `dropTiles`). */
  hasTile(image: string, key: TileKey): boolean;
  /** Frees every tile of the picture `image`. */
  dropTiles(image: string): void;
  /** The tile cache's counts, and `waiting`: tiles the panels' views need that `putTile` has not been given (0: a picture saved now is complete). */
  tileStats(): TileStats;
  setPanel(id: string, spec: PanelSpec): void;
  removePanel(id: string): void;
  /** Redraw `id`, or every panel. Frames are merged: this only marks. */
  /** Queue the ordinary point shaders while the first projection data are being read. */
  preparePoints?(mode: "none" | "cat", threeD: boolean): void;
  invalidate(id?: string): void;
  /** Draw the marked panels now; returns how many were drawn. */
  flush(): number;
  /** Give the GPU copy of a column back once no panel colours by it. */
  release(column: ArrayBufferView): void;
  /** RGBA bytes (premultiplied), top row first, of a CSS-pixel rectangle. */
  snapshot(rect: Rect): Uint8Array;
  dispose(): void;
}

export function createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas, options: RendererOptions = {}): Renderer {
  if (options.forceCanvas2d ?? canvas2dOnly()) return createCanvas2dRenderer(canvas, options);
  let gl: WebGL2RenderingContext | null = null;
  try {
    gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: true,
      premultipliedAlpha: true,
      preserveDrawingBuffer: true,
      failIfMajorPerformanceCaveat: options.failIfMajorPerformanceCaveat === true,
    }) as WebGL2RenderingContext | null;
  } catch {
    gl = null;
  }
  // a canvas that was refused a WebGL2 context can still be given a 2D one
  if (gl === null) {
    // A caller asking specifically for hardware has not tested software WebGL.
    if (options.failIfMajorPerformanceCaveat !== true) recordGpuCapability(false);
    return createCanvas2dRenderer(canvas, options);
  }

  const stats = Object.assign(newStats(), { frames: 0, panelDraws: 0 });
  const buffers = new BufferCache(gl, stats);
  const name = rendererName(gl);
  const device = { name, software: SOFTWARE_RENDERER.test(name), backend: "webgl2" as const };
  recordGpuCapability(!device.software);
  const maxPoint = (gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as Float32Array)[1] ?? 1;

  const tiles = new TileCache(gl, stats, {
    ...(options.tileBudgetBytes === undefined ? {} : { budgetBytes: options.tileBudgetBytes }),
    layerOf: (id) => [...panels.values()].find((p) => p.tiles?.id === id)?.tiles,
  });
  const overlay = new OverlayDrawer(gl, buffers, stats, maxPoint, () => dpr);
  const programs = new Map<string, ProgramInfo>();
  const pendingPrograms = new Map<string, PendingProgram>();
  const spaces = new Map<string, Space>();
  const panels = new Map<string, PanelSpec>();
  const gpu = new Map<string, PanelGpu>();
  const ramps = new Map<string, WebGLTexture>();
  const pictures = new ImageDrawer(gl, stats, ATTRIBUTES.length);
  const tileDrawer = new TileDrawer(gl, tiles, stats, ATTRIBUTES.length);
  const dirty = new Set<string>();
  let dpr = 1;
  let handle: number | null = null;
  const raf = options.raf ?? ((cb: () => void) => globalThis.requestAnimationFrame(cb));
  const cancelRaf = options.cancelRaf ?? ((h: number) => globalThis.cancelAnimationFrame(h));

  function programKey(mode: Mode, space3d: boolean, sized: boolean, morph: boolean): string {
    return `${mode}${space3d ? "3" : "2"}${sized ? "s" : ""}${morph ? "m" : ""}`;
  }

  function program(mode: Mode, space3d: boolean, sized: boolean, morph: boolean): ProgramInfo {
    const key = programKey(mode, space3d, sized, morph);
    const have = programs.get(key);
    if (have !== undefined) return have;
    const pending = pendingPrograms.get(key);
    pendingPrograms.delete(key);
    const prog = (pending ?? queueProgram(gl as WebGL2RenderingContext, vertexSource(mode, space3d, sized, morph), fragmentSource())).finish();
    const loc: ProgramInfo["loc"] = {};
    for (const u of UNIFORMS) loc[u] = (gl as WebGL2RenderingContext).getUniformLocation(prog, u);
    const attr: ProgramInfo["attr"] = {};
    for (const a of ATTRIBUTES) attr[a] = (gl as WebGL2RenderingContext).getAttribLocation(prog, a);
    const info = { program: prog, loc, attr };
    programs.set(key, info);
    return info;
  }

  function rampTexture(ramp: RampName | readonly string[]): WebGLTexture {
    const stops = typeof ramp === "string" ? RAMPS[ramp] : ramp;
    const key = stops.join(",");
    const have = ramps.get(key);
    if (have !== undefined) return have;
    const tex = makeTexture(gl as WebGL2RenderingContext, true);
    uploadRgba(gl as WebGL2RenderingContext, tex, rampBytes(stops), 256, 1, stats);
    ramps.set(key, tex);
    return tex;
  }

  function attrib(loc: number, buffer: WebGLBuffer, size: number, type: number, integer: boolean): void {
    if (loc < 0) return;
    const g = gl as WebGL2RenderingContext;
    g.bindBuffer(g.ARRAY_BUFFER, buffer);
    g.enableVertexAttribArray(loc);
    if (integer) g.vertexAttribIPointer(loc, size, type, 0, 0);
    else g.vertexAttribPointer(loc, size, type, false, 0, 0);
  }

  function check(what: string, n: number, have: number): void {
    if (have !== n) throw new RenderError(`${what} has ${have} values for ${n} points`);
  }

  function modeOf(c: Coloring): Mode {
    return c.kind;
  }

  /** Gives the GPU copies back of the arrays `gone` used that no panel draws any more. */
  function releaseOverlay(gone: OverlayLayer | undefined): void {
    const held = new Set<ArrayBufferView>();
    for (const p of panels.values()) for (const a of overlay.arrays(p.overlay)) held.add(a);
    for (const a of overlay.arrays(gone)) if (!held.has(a)) overlay.release(a);
  }

  function drawPanel(id: string, spec: PanelSpec): void {
    const g = gl as WebGL2RenderingContext;
    const space = spaces.get(spec.space);
    if (space === undefined) throw new RenderError(`panel ${id} shows space ${spec.space}, which is not added`);
    const rect = spec.rect;
    const x = Math.round(rect.x * dpr);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    const y = canvas.height - Math.round((rect.y + rect.height) * dpr);
    g.viewport(x, y, w, h);
    g.scissor(x, y, w, h);
    const bg = parseColor(spec.background ?? "#00000000");
    g.clearColor((bg[0] * bg[3]) / 65025, (bg[1] * bg[3]) / 65025, (bg[2] * bg[3]) / 65025, bg[3] / 255);
    g.clear(g.COLOR_BUFFER_BIT);

    pictures.draw(spec, space.bounds, space.yDown);
    tileDrawer.draw(id, spec, space.bounds, space.yDown, dpr, { x, y, width: w, height: h });
    const c = spec.coloring;
    const camera = spec.camera;
    if ((camera.kind === "3d") !== (space.sphere !== null)) {
      throw new RenderError(`panel ${id}: a ${camera.kind} camera on a space ${space.sphere === null ? "without" : "with"} z`);
    }
    const sized = space.sizes !== undefined;
    const morph = space.xy2 !== undefined && space.sphere === null;
    const info = program(modeOf(c), space.sphere !== null, sized, morph);
    overlay.draw(spec, space.bounds, space.yDown, true);
    g.useProgram(info.program);
    for (let k = 0; k < ATTRIBUTES.length; k++) g.disableVertexAttribArray(k);
    if (camera.kind === "3d" && space.sphere !== null && space.z !== undefined) {
      const view = viewMatrix3(camera, space.sphere, rect);
      g.uniformMatrix3fv(info.loc.uView ?? null, false, view.matrix);
      g.uniformMatrix3fv(info.loc.uRot ?? null, true, rotation3(camera.yaw, camera.pitch));
      g.uniform3f(info.loc.uTarget ?? null, camera.target[0], camera.target[1], camera.target[2]);
      g.uniform1f(info.loc.uRadius ?? null, space.sphere.radius);
      attrib(info.attr.aZ ?? -1, buffers.get(space.z), 1, g.FLOAT, false);
    } else if (camera.kind === "2d") {
      g.uniformMatrix3fv(info.loc.uView ?? null, false, viewMatrix(camera, space.bounds, rect, space.yDown).matrix);
    }
    g.uniform1f(info.loc.uSize ?? null, sized ? spec.size * dpr : Math.min(maxPoint, Math.max(1, spec.size * dpr)));
    if (space.sizes !== undefined) {
      check("sizes", space.n, space.sizes.length);
      g.uniform1f(info.loc.uMaxPoint ?? null, maxPoint);
      attrib(info.attr.aSize ?? -1, buffers.get(space.sizes), 1, g.FLOAT, false);
    }
    if (spec.rim !== undefined) {
      const rim = parseColor(spec.rim.color);
      const diameter = sized ? spec.size * dpr : Math.min(maxPoint, Math.max(1, spec.size * dpr));
      g.uniform4f(info.loc.uRim ?? null, rim[0] / 255, rim[1] / 255, rim[2] / 255, rim[3] / 255);
      g.uniform1f(info.loc.uRimFrac ?? null, Math.min(0.5, (spec.rim.width * dpr) / Math.max(1, diameter / 2)));
    } else {
      g.uniform4f(info.loc.uRim ?? null, 0, 0, 0, 0);
    }
    g.uniform1f(info.loc.uShare ?? null, spec.share);
    g.uniform1f(info.loc.uOpacity ?? null, spec.opacity);
    g.uniform1f(info.loc.uDim ?? null, spec.dimUnselected === true ? 0.2 : 1);
    g.uniform1f(info.loc.uBorder ?? null, spec.border === true ? BORDER_PX * dpr : 0);
    const base = parseColor(c.kind === "none" && c.color !== undefined ? c.color : "#b3b3b3");
    g.uniform4f(info.loc.uBase ?? null, base[0] / 255, base[1] / 255, base[2] / 255, 1);

    attrib(info.attr.aXY ?? -1, buffers.get(space.xy), 2, g.FLOAT, false);
    if (morph && space.xy2 !== undefined) {
      check("xy2", space.n * 2, space.xy2.length);
      g.uniform1f(info.loc.uMix ?? null, Math.min(1, Math.max(0, spec.mix ?? 0)));
      attrib(info.attr.aXY2 ?? -1, buffers.get(space.xy2), 2, g.FLOAT, false);
    }
    // Every rank in a permutation passes at full share. Above 2^24
    // preserve the original float rounding near 1.0 even for a full draw.
    const rank = info.attr.aRank ?? -1;
    if (spec.share === 1 && space.n <= 0x1000000) {
      if (rank >= 0) g.vertexAttrib1f(rank, 0);
    } else {
      if (space.rankF === null) {
        const order = typeof space.rank === "function" ? space.rank() : space.rank;
        check("rank", space.n, order.length);
        const values = new Float32Array(space.n);
        for (let i = 0; i < space.n; i++) values[i] = (order[i] as number) / space.n;
        space.rankF = values;
      }
      attrib(rank, buffers.get(space.rankF), 1, g.FLOAT, false);
    }
    attrib(info.attr.aFlag ?? -1, buffers.get(space.flags), 1, g.UNSIGNED_BYTE, true);

    if (c.kind === "cat") {
      check("codes", space.n, c.codes.length);
      const type = c.codes instanceof Uint8Array ? g.UNSIGNED_BYTE : g.UNSIGNED_SHORT;
      attrib(info.attr.aCode ?? -1, buffers.get(c.codes), 1, type, true);
      let slot = gpu.get(id);
      if (slot === undefined) {
        slot = { palette: null, paletteKey: "" };
        gpu.set(id, slot);
      }
      const hidden = [...(c.hidden ?? [])].sort((a, b) => a - b);
      const key = `${c.colors.join(",")}|${hidden.join(",")}`;
      if (slot.palette === null) slot.palette = makeTexture(g, false);
      if (slot.paletteKey !== key) {
        const pal = paletteBytes(c.colors);
        for (const k of hidden) if (k * 4 + 3 < pal.data.length) pal.data[k * 4 + 3] = 0;
        uploadRgba(g, slot.palette, pal.data, pal.width, pal.height, stats);
        slot.paletteKey = key;
      }
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, slot.palette);
      g.uniform1i(info.loc.uPalette ?? null, 0);
    } else if (c.kind === "num") {
      check("values", space.n, c.values.length);
      attrib(info.attr.aVal ?? -1, buffers.get(c.values), 1, g.FLOAT, false);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_2D, rampTexture(c.ramp));
      g.uniform1i(info.loc.uRamp ?? null, 0);
      g.uniform2f(info.loc.uRange ?? null, c.min, c.max);
    } else if (c.kind === "rgb") {
      (["aV0", "aV1", "aV2"] as const).forEach((a, i) => {
        const v = c.values[i] as Float32Array;
        check("values", space.n, v.length);
        attrib(info.attr[a] ?? -1, buffers.get(v), 1, g.FLOAT, false);
      });
      g.uniform3f(info.loc.uMax ?? null, c.max[0], c.max[1], c.max[2]);
    }

    if (space.order === null) {
      g.drawArrays(g.POINTS, 0, space.n);
    } else {
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, buffers.get(space.order, g.ELEMENT_ARRAY_BUFFER));
      g.drawElements(g.POINTS, space.order.length, g.UNSIGNED_INT, 0);
    }
    overlay.draw(spec, space.bounds, space.yDown, false);
    stats.panelDraws += 1;
  }

  /** Empties the part of the canvas a panel had, so that what it drew does not stay where no panel draws now. */
  function wipe(rect: Rect): void {
    const g = gl as WebGL2RenderingContext;
    if (g.isContextLost()) return;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    g.enable(g.SCISSOR_TEST);
    g.scissor(Math.round(rect.x * dpr), canvas.height - Math.round((rect.y + rect.height) * dpr), w, h);
    g.clearColor(0, 0, 0, 0);
    g.clear(g.COLOR_BUFFER_BIT);
  }

  function flush(): number {
    if (handle !== null) {
      cancelRaf(handle);
      handle = null;
    }
    const g = gl as WebGL2RenderingContext;
    const ids = [...dirty].filter((id) => panels.has(id));
    dirty.clear();
    if (ids.length === 0) return 0;
    g.enable(g.SCISSOR_TEST);
    g.enable(g.BLEND);
    g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
    g.disable(g.DEPTH_TEST);
    for (const id of ids) drawPanel(id, panels.get(id) as PanelSpec);
    stats.frames += 1;
    return ids.length;
  }

  function schedule(): void {
    if (handle !== null) return;
    handle = raf(() => {
      handle = null;
      flush();
    });
  }

  function invalidate(id?: string): void {
    if (id === undefined) for (const k of panels.keys()) dirty.add(k);
    else if (panels.has(id)) dirty.add(id);
    if (dirty.size > 0) schedule();
  }

  function invalidateSpace(spaceId: string): void {
    for (const [id, p] of panels) if (p.space === spaceId) dirty.add(id);
    if (dirty.size > 0) schedule();
  }

  function invalidateTiles(image: string): void {
    for (const [id, p] of panels) if (p.tiles?.id === image) dirty.add(id);
    if (dirty.size > 0) schedule();
  }

  function dropSpace(space: Space): void {
    buffers.release(space.xy);
    if (space.z !== undefined) buffers.release(space.z);
    if (space.sizes !== undefined) buffers.release(space.sizes);
    if (space.xy2 !== undefined) buffers.release(space.xy2);
    if (space.rankF !== null) buffers.release(space.rankF);
    buffers.release(space.flags);
    if (space.order !== null) buffers.release(space.order);
  }

  return {
    stats,
    device,
    resize(cssWidth, cssHeight, ratio) {
      dpr = ratio;
      canvas.width = Math.round(cssWidth * ratio);
      canvas.height = Math.round(cssHeight * ratio);
      invalidate();
    },
    addSpace(id, input) {
      const n = input.xy.length / 2;
      if (!Number.isInteger(n)) throw new RenderError("xy needs two values per point");
      if (typeof input.rank !== "function") check("rank", n, input.rank.length);
      const old = spaces.get(id);
      if (old !== undefined) dropSpace(old);
      if (input.z !== undefined) check("z", n, input.z.length);
      if (input.xy2 !== undefined) check("xy2", n * 2, input.xy2.length);
      const sphere = input.z === undefined ? null : sphereOf(input.xy, input.z);
      spaces.set(id, { ...input, n, sphere, rankF: null, flags: new Uint8Array(n), order: null });
      invalidateSpace(id);
    },
    removeSpace(id) {
      const s = spaces.get(id);
      if (s === undefined) return;
      dropSpace(s);
      spaces.delete(id);
    },
    setFlags(spaceId, flags) {
      const s = spaces.get(spaceId);
      if (s === undefined) throw new RenderError(`space ${spaceId} is not added`);
      check("flags", s.n, flags.length);
      buffers.release(s.flags);
      s.flags = flags;
      invalidateSpace(spaceId);
    },
    setOrder(spaceId, order) {
      const s = spaces.get(spaceId);
      if (s === undefined) throw new RenderError(`space ${spaceId} is not added`);
      if (s.order !== null) buffers.release(s.order);
      s.order = order;
      invalidateSpace(spaceId);
    },
    addImage(id, source, width, height) {
      pictures.add(id, source, width, height);
      for (const [pid, p] of panels) if (p.image?.id === id) dirty.add(pid);
      if (dirty.size > 0) schedule();
    },
    removeImage(id) {
      pictures.remove(id);
    },
    hasImage(id) {
      return pictures.has(id);
    },
    putTile(image, key, tile) {
      tiles.put(image, key, tile);
      invalidateTiles(image);
    },
    hasTile: (image, key) => tiles.has(image, key),
    dropTiles(image) {
      tiles.drop(image);
      invalidateTiles(image);
    },
    tileStats: () => ({ ...tiles.summary(), waiting: tilesWaiting(panels.values(), (id) => spaces.get(id), dpr, (image, key) => tiles.has(image, key)) }),
    setPanel(id, spec) {
      if (spec.tiles !== undefined) tiles.declare(spec.tiles);
      const old = panels.get(id);
      panels.set(id, spec);
      if (old !== undefined && (old.rect.x !== spec.rect.x || old.rect.y !== spec.rect.y || old.rect.width !== spec.rect.width || old.rect.height !== spec.rect.height)) wipe(old.rect);
      if (old?.overlay !== undefined && old.overlay !== spec.overlay) releaseOverlay(old.overlay);
      dirty.add(id);
      schedule();
    },
    removePanel(id) {
      const old = panels.get(id);
      panels.delete(id);
      if (old !== undefined) wipe(old.rect);
      if (old?.overlay !== undefined) releaseOverlay(old.overlay);
      dirty.delete(id);
      tiles.unpin(id);
      const slot = gpu.get(id);
      if (slot?.palette) (gl as WebGL2RenderingContext).deleteTexture(slot.palette);
      gpu.delete(id);
    },
    preparePoints(mode, threeD) {
      const key = programKey(mode, threeD, false, false);
      if (programs.has(key) || pendingPrograms.has(key)) return;
      pendingPrograms.set(key, queueProgram(gl, vertexSource(mode, threeD, false, false), fragmentSource()));
    },
    invalidate,
    flush,
    release(column) {
      buffers.release(column);
    },
    snapshot(rect) {
      const g = gl as WebGL2RenderingContext;
      const x = Math.round(rect.x * dpr);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      const y = canvas.height - Math.round((rect.y + rect.height) * dpr);
      const raw = new Uint8Array(w * h * 4);
      g.readPixels(x, y, w, h, g.RGBA, g.UNSIGNED_BYTE, raw);
      const out = new Uint8Array(w * h * 4);
      for (let row = 0; row < h; row++) out.set(raw.subarray((h - 1 - row) * w * 4, (h - row) * w * 4), row * w * 4);
      return out;
    },
    dispose() {
      if (handle !== null) cancelRaf(handle);
      handle = null;
      buffers.dispose();
      for (const info of programs.values()) (gl as WebGL2RenderingContext).deleteProgram(info.program);
      for (const t of ramps.values()) (gl as WebGL2RenderingContext).deleteTexture(t);
      pictures.dispose();
      tileDrawer.dispose();
      tiles.dispose();
      overlay.dispose();
      for (const slot of gpu.values()) if (slot.palette) (gl as WebGL2RenderingContext).deleteTexture(slot.palette);
      for (const pending of pendingPrograms.values()) pending.dispose();
      pendingPrograms.clear();
      programs.clear();
      spaces.clear();
      panels.clear();
      gpu.clear();
      ramps.clear();
      dirty.clear();
    },
  };
}
