// Runs inside the browser page, and in Node for the reference side: a panel that shows a tiled picture, and what a test
// does to it (VIV-13d). A scene is opened once (a renderer, one space, one panel, the tiles `puts` names), drawn, then
// changed (the layer, the camera, more tiles) and drawn again; each draw gives back the pixels and the counters.
import { fourChannelU16, floatPicture, rgbPicture, rgbStripPicture, signedPicture, stripPicture } from "../helpers/tile-fixture";
import type { TileFixture } from "../helpers/tile-fixture";
import { createRenderer } from "@cnx/render";
import type { DecodedTile, PanelSpec, Renderer, RendererOptions, TileDtype, TileKey, TileLayer, TileSamples, TileStats } from "@cnx/render";
import type { Camera2D } from "@cnx/state";

export interface Ramp {
  dtype: TileDtype;
  width: number;
  height: number;
  lo: number;
  hi: number;
  /** Rows of a tile (default: all of them). */
  tileH?: number;
  /** Channels, all with the same samples (default 1). */
  channels?: number;
}

export type Source = { fixture: "u16x4" | "i16" | "f32" | "strips" | "rgb-u8-3" | "rgb-u8-4" | "rgb-u16-3" | "rgb-u16-4" | "rgb-strips" } | { ramp: Ramp };

/** A picture whose samples are `lo` at the left edge and `hi` at the right edge, tiles 64 wide. */
function rampSource(r: Ramp): TileFixture {
  const tileW = Math.min(64, r.width);
  const tileH = r.tileH ?? r.height;
  const layer: TileLayer = {
    id: `ramp-${r.dtype}`,
    matrix: [1, 0, 0, 1, 0, 0],
    opacity: 1,
    width: r.width,
    height: r.height,
    dtype: r.dtype,
    rgb: false,
    levels: [{ width: r.width, height: r.height, tileW, tileH }],
    channels: Array.from({ length: r.channels ?? 1 }, (_, index) => ({ index, visible: true, color: "#ffffff", min: r.lo, max: r.hi, colormap: null, side: "both" as const })),
    plane: { z: 0, t: 0 },
  };
  const make = (n: number): TileSamples => {
    switch (r.dtype) {
      case "u8": return new Uint8Array(n);
      case "u16": return new Uint16Array(n);
      case "u32": return new Uint32Array(n);
      case "i8": return new Int8Array(n);
      case "i16": return new Int16Array(n);
      case "i32": return new Int32Array(n);
      case "f32": return new Float32Array(n);
    }
  };
  const value = (x: number): number => {
    const v = r.lo + ((r.hi - r.lo) * x) / (r.width - 1);
    return r.dtype === "f32" ? Math.fround(v) : Math.round(v);
  };
  return {
    layer,
    samples: 1,
    stripped: false,
    pixel: (_key, x) => [value(x)],
    pad: () => 0,
    tile(key) {
      const data = make(tileW * tileH);
      for (let row = 0; row < tileH; row++) for (let c = 0; c < tileW; c++) data[row * tileW + c] = value(key.x * tileW + c);
      return { width: tileW, height: tileH, samples: 1, data };
    },
    keys: (_level, channels = [0]) => {
      const out: TileKey[] = [];
      for (const channel of channels) for (let y = 0; y < Math.ceil(r.height / tileH); y++) for (let x = 0; x < Math.ceil(r.width / tileW); x++) out.push({ level: 0, x, y, z: 0, t: 0, channel });
      return out;
    },
  };
}

export function sourceOf(source: Source): TileFixture {
  if ("ramp" in source) return rampSource(source.ramp);
  switch (source.fixture) {
    case "u16x4": return fourChannelU16();
    case "i16": return signedPicture();
    case "f32": return floatPicture();
    case "strips": return stripPicture();
    case "rgb-u8-3": return rgbPicture("u8", 3);
    case "rgb-u8-4": return rgbPicture("u8", 4);
    case "rgb-u16-3": return rgbPicture("u16", 3);
    case "rgb-u16-4": return rgbPicture("u16", 4);
    case "rgb-strips": return rgbStripPicture();
  }
}

export interface SceneInput {
  source: Source;
  /** Fields of the source's layer to replace. */
  layer?: Partial<TileLayer>;
  /** The panel in CSS pixels; it sits at (8, 6) on a canvas a little larger. */
  panel: { width: number; height: number };
  dpr: number;
  camera: Camera2D;
  /** The bounds of the space the camera is fitted to. */
  bounds: [[number, number], [number, number]];
  background?: string;
  options?: RendererOptions;
  /** Tiles to give the renderer: `absent` is a tile the file does not have. */
  puts?: Array<{ key: TileKey; absent?: boolean }>;
}

export interface SceneResult {
  /** RGBA bytes of the panel, premultiplied, top row first, in device pixels. */
  pixels: number[];
  /** `flush()`: how many panels it drew. */
  flushed: number;
  frames: number;
  tileUploads: number;
  textureUploads: number;
  tilesDrawn: number;
  tileStats: TileStats;
  /** Milliseconds `flush()` took on the CPU (the calls, not the device). */
  flushMs: number;
}

interface Scene {
  renderer: Renderer;
  layer: TileLayer;
  spec: PanelSpec;
  source: TileFixture;
  panel: { x: number; y: number; width: number; height: number };
}

const scenes = new Map<string, Scene>();
export const PANEL_AT = { x: 8, y: 6 };

export function openScene(name: string, input: SceneInput): void {
  closeScene(name);
  const canvas = document.createElement("canvas");
  const width = input.panel.width + 2 * PANEL_AT.x;
  const height = input.panel.height + 2 * PANEL_AT.y;
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(canvas);
  const renderer = createRenderer(canvas, input.options);
  renderer.resize(width, height, input.dpr);
  const [[x0, x1], [y0, y1]] = input.bounds;
  renderer.addSpace("s", { xy: new Float32Array([x0, y0, x1, y1]), rank: new Uint32Array([0, 1]), bounds: input.bounds, yDown: true });
  const source = sourceOf(input.source);
  const layer: TileLayer = { ...source.layer, ...input.layer };
  const panel = { ...PANEL_AT, ...input.panel };
  const spec: PanelSpec = {
    space: "s",
    rect: panel,
    camera: input.camera,
    coloring: { kind: "none" },
    size: 1,
    opacity: 1,
    share: 0,
    tiles: layer,
    ...(input.background === undefined ? {} : { background: input.background }),
  };
  scenes.set(name, { renderer, layer, spec, source, panel });
  renderer.setPanel("p", spec);
  if (input.puts !== undefined) putScene(name, input.puts);
}

function sceneOf(name: string): Scene {
  const s = scenes.get(name);
  if (s === undefined) throw new Error(`no scene ${name}`);
  return s;
}

export function putScene(name: string, puts: Array<{ key: TileKey; absent?: boolean }>): void {
  const s = sceneOf(name);
  for (const { key, absent } of puts) s.renderer.putTile(s.layer.id, key, absent === true ? null : (s.source.tile(key) as DecodedTile));
}

export function sceneRenderer(name: string): Renderer {
  return sceneOf(name).renderer;
}

/** Which of these tiles the renderer holds (the reference draws from the same set). */
export function heldTiles(name: string, keys: readonly TileKey[]): boolean[] {
  const s = sceneOf(name);
  return keys.map((k) => s.renderer.hasTile(s.layer.id, k));
}

/** Gives the panel a changed layer and/or camera, draws it, and reads it back. */
export function drawScene(name: string, change: { layer?: Partial<TileLayer>; camera?: Camera2D; image?: PanelSpec["image"] } = {}): SceneResult {
  const s = sceneOf(name);
  if (change.layer !== undefined) s.layer = { ...s.layer, ...change.layer };
  s.spec = { ...s.spec, tiles: s.layer, ...(change.camera === undefined ? {} : { camera: change.camera }) };
  if (change.image !== undefined) s.spec = { ...s.spec, image: change.image };
  s.renderer.setPanel("p", s.spec);
  const frames = s.renderer.stats.frames;
  const t0 = performance.now();
  const flushed = s.renderer.flush();
  const flushMs = performance.now() - t0;
  const pixels = Array.from(s.renderer.snapshot(s.panel));
  const st = s.renderer.stats;
  return { pixels, flushed, frames: st.frames - frames, tileUploads: st.tileUploads, textureUploads: st.textureUploads, tilesDrawn: st.tilesDrawn, tileStats: s.renderer.tileStats(), flushMs };
}

export function closeScene(name: string): void {
  const s = scenes.get(name);
  if (s === undefined) return;
  s.renderer.dispose();
  scenes.delete(name);
}
