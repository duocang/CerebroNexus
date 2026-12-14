// Runs inside the browser page: panels with every layer a panel has (background, `image`, `tiles`, the overlay under the
// points, points, the overlay over them), drawn by the WebGL2 renderer, by the Canvas 2D renderer, or by both, and read
// back (VIV-13i). Everything a test of the order of the layers, of the opacity, of panels next to each other and of the
// picture saved for a file needs is here; the numbers a pixel must have are worked out in the test, not here.
import { visibleTiles } from "@cnx/derive";
import { composeImage, cropImage, createCanvas2dRenderer, createRenderer, pngOf } from "@cnx/render";
import type { OverlayLayer, PanelSpec, Renderer, TileKey, TileLayer } from "@cnx/render";
import type { Camera2D } from "@cnx/state";
import { fourChannelU16 } from "../helpers/tile-fixture";

export type Backend = "webgl2" | "canvas2d";
type Rect = { x: number; y: number; width: number; height: number };
type Matrix = [number, number, number, number, number, number];

/** What goes in a panel; plain data, so that a test hands it to the page. */
export interface OrderPanel {
  id: string;
  rect: Rect;
  camera: Camera2D;
  /** `#rrggbb[aa]`; none is transparent. */
  background?: string;
  /** A solid-colour picture (2 x 2 pixels) stretched by `matrix`. */
  image?: { color: [number, number, number]; opacity: number; matrix: Matrix };
  /** The fixture's tiled picture with this opacity; none draws no tiles. */
  tiles?: { opacity: number; split?: number };
  /** Plain-array form of `OverlayLayer`. */
  overlay?: {
    lines?: { below: boolean; xy: number[]; segments: number[]; color: string; opacity: number; width: number };
    polygons?: Array<{ xy: number[]; ring: number[]; fill: string; fillOpacity: number; line: string; lineOpacity: number; lineWidth: number }>;
    points?: { xy: number[]; color: string; size: number; opacity: number };
  };
  /** Draw the space's points (all panels show the same ones) with this colour and diameter. */
  points?: { color: string; size: number };
}

export interface OrderInput {
  backend: Backend;
  dpr: number;
  canvas: { width: number; height: number };
  /** The points of the space, x, y interleaved. */
  space: number[];
  panels: OrderPanel[];
  /** Do not give the renderer any tile (a test then gives them one at a time). */
  withheld?: boolean;
}

export const ORDER_BOUNDS: [[number, number], [number, number]] = [[0, 600], [0, 400]];

interface Opened {
  renderer: Renderer;
  canvas: HTMLCanvasElement;
  input: OrderInput;
  specs: Map<string, PanelSpec>;
  fixture: ReturnType<typeof fourChannelU16>;
}

function overlayOf(o: NonNullable<OrderPanel["overlay"]>): OverlayLayer {
  return {
    ...(o.lines === undefined ? {} : { lines: { ...o.lines, xy: Float32Array.from(o.lines.xy), segments: Uint32Array.from(o.lines.segments) } }),
    ...(o.polygons === undefined ? {} : { polygons: o.polygons.map((p) => ({ ...p, xy: Float32Array.from(p.xy), ring: Uint32Array.from(p.ring) })) }),
    ...(o.points === undefined ? {} : { points: { ...o.points, xy: Float32Array.from(o.points.xy) } }),
  };
}

function specOf(p: OrderPanel, fixture: Opened["fixture"]): PanelSpec {
  const layer: TileLayer | undefined =
    p.tiles === undefined ? undefined : { ...fixture.layer, opacity: p.tiles.opacity, ...(p.tiles.split === undefined ? {} : { split: { x: p.tiles.split } }) };
  return {
    space: "s",
    rect: p.rect,
    camera: p.camera,
    coloring: { kind: "none", color: p.points?.color ?? "#000000" },
    size: p.points?.size ?? 1,
    opacity: 1,
    share: p.points === undefined ? 0 : 1,
    ...(p.background === undefined ? {} : { background: p.background }),
    ...(p.image === undefined ? {} : { image: { id: `img-${p.id}`, matrix: p.image.matrix, opacity: p.image.opacity } }),
    ...(layer === undefined ? {} : { tiles: layer }),
    ...(p.overlay === undefined ? {} : { overlay: overlayOf(p.overlay) }),
  };
}

/** A renderer on a canvas of its own, the panels set, the tiles of every level given; nothing drawn yet. */
export function openOrder(input: OrderInput): Opened {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${input.canvas.width}px;height:${input.canvas.height}px`;
  document.body.append(canvas);
  const renderer = input.backend === "webgl2" ? createRenderer(canvas) : createCanvas2dRenderer(canvas, { settleMs: 0 });
  if (renderer.device.backend !== input.backend) throw new Error(`asked for ${input.backend}, got ${renderer.device.backend}`);
  renderer.resize(input.canvas.width, input.canvas.height, input.dpr);
  renderer.addSpace("s", { xy: Float32Array.from(input.space), rank: Uint32Array.from({ length: input.space.length / 2 }, (_, i) => i), bounds: ORDER_BOUNDS, yDown: true });
  const fixture = fourChannelU16();
  const specs = new Map<string, PanelSpec>();
  for (const p of input.panels) {
    if (p.image !== undefined) {
      const [r, g, b] = p.image.color;
      const data = new ImageData(2, 2);
      for (let i = 0; i < 4; i++) data.data.set([r, g, b, 255], i * 4);
      renderer.addImage(`img-${p.id}`, data, 2, 2);
    }
    const spec = specOf(p, fixture);
    specs.set(p.id, spec);
    renderer.setPanel(p.id, spec);
  }
  if (input.withheld !== true && input.panels.some((p) => p.tiles !== undefined)) {
    for (let level = 0; level < fixture.layer.levels.length; level++) for (const key of fixture.keys(level)) renderer.putTile(fixture.layer.id, key, fixture.tile(key));
  }
  return { renderer, canvas, input, specs, fixture };
}

/** The pixel (RGBA, premultiplied) of a panel at a place in its own CSS pixels. */
function pixelAt(pixels: Uint8Array, panel: Rect, dpr: number, x: number, y: number): number[] {
  const w = Math.round(panel.width * dpr);
  const at = Math.floor(y * dpr + dpr / 2) * w + Math.floor(x * dpr + dpr / 2);
  return [pixels[at * 4] as number, pixels[at * 4 + 1] as number, pixels[at * 4 + 2] as number, pixels[at * 4 + 3] as number];
}

export interface ProbeAt {
  panel: string;
  x: number;
  y: number;
}

/** Draws the panels and returns the pixels at the probes, in the order given. */
export function drawProbes(input: OrderInput, probes: readonly ProbeAt[]): number[][] {
  const o = openOrder(input);
  o.renderer.flush();
  const read = new Map<string, Uint8Array>();
  const out = probes.map((p) => {
    const rect = (o.specs.get(p.panel) as PanelSpec).rect;
    let pixels = read.get(p.panel);
    if (pixels === undefined) {
      pixels = o.renderer.snapshot(rect);
      read.set(p.panel, pixels);
    }
    return pixelAt(pixels, rect, input.dpr, p.x, p.y);
  });
  o.renderer.dispose();
  o.canvas.remove();
  return out;
}

export interface Compared {
  /** Pixels with a byte more than 2 apart, as a share of the panel; and the largest difference of any byte. */
  over2: number;
  max: number;
}

function compareBytes(a: ArrayLike<number>, b: ArrayLike<number>): Compared {
  let n = 0;
  let max = 0;
  const total = a.length / 4;
  for (let i = 0; i < total; i++) {
    let worst = 0;
    for (let k = 0; k < 4; k++) worst = Math.max(worst, Math.abs((a[i * 4 + k] as number) - (b[i * 4 + k] as number)));
    max = Math.max(max, worst);
    if (worst > 2) n += 1;
  }
  return { over2: n / total, max };
}

/** The same panels drawn by both renderers: the pixels at the probes of each, and how far apart each whole panel is. */
export function drawBoth(input: Omit<OrderInput, "backend">, probes: readonly ProbeAt[]): { webgl2: number[][]; canvas2d: number[][]; panels: Record<string, Compared> } {
  const a = openOrder({ ...input, backend: "webgl2" });
  const b = openOrder({ ...input, backend: "canvas2d" });
  a.renderer.flush();
  b.renderer.flush();
  const panels: Record<string, Compared> = {};
  for (const p of input.panels) panels[p.id] = compareBytes(a.renderer.snapshot(p.rect), b.renderer.snapshot(p.rect));
  const take = (o: Opened): number[][] =>
    probes.map((q) => {
      const rect = (o.specs.get(q.panel) as PanelSpec).rect;
      return pixelAt(o.renderer.snapshot(rect), rect, input.dpr, q.x, q.y);
    });
  const out = { webgl2: take(a), canvas2d: take(b), panels };
  for (const o of [a, b]) {
    o.renderer.dispose();
    o.canvas.remove();
  }
  return out;
}

/**
 * Each panel drawn on the shared canvas, and the same panel drawn alone on a canvas of the same size: the largest byte
 * difference between the two, over the panel (what the neighbours must not change), and over the whole canvas outside
 * every panel (what a panel must not draw past its edge).
 */
export function isolation(input: OrderInput): { perPanel: Record<string, number>; outside: number } {
  const all = openOrder(input);
  all.renderer.flush();
  const full = all.renderer.snapshot({ x: 0, y: 0, width: input.canvas.width, height: input.canvas.height });
  const perPanel: Record<string, number> = {};
  const inside = new Uint8Array(full.length);
  const w = Math.round(input.canvas.width * input.dpr);
  for (const p of input.panels) {
    const alone = openOrder({ ...input, panels: input.panels.filter((q) => q.id === p.id) });
    alone.renderer.flush();
    const mine = all.renderer.snapshot(p.rect);
    perPanel[p.id] = compareBytes(mine, alone.renderer.snapshot(p.rect)).max;
    // the panel's pixels on the shared canvas are marked so that what is left is the canvas outside the panels
    const x0 = Math.round(p.rect.x * input.dpr);
    const y0 = Math.round(p.rect.y * input.dpr);
    const pw = Math.round(p.rect.width * input.dpr);
    const ph = Math.round(p.rect.height * input.dpr);
    for (let y = 0; y < ph; y++) for (let x = 0; x < pw; x++) inside.fill(1, ((y0 + y) * w + x0 + x) * 4, ((y0 + y) * w + x0 + x) * 4 + 4);
    alone.renderer.dispose();
    alone.canvas.remove();
  }
  let outside = 0;
  for (let i = 0; i < full.length; i++) if (inside[i] === 0) outside = Math.max(outside, full[i] as number);
  all.renderer.dispose();
  all.canvas.remove();
  return { perPanel, outside };
}

/** What a draw call saw of the GL state, for the calls that are not a tile or a picture (those are strips). */
export interface DrawState {
  mode: number;
  framebuffer: boolean;
  blend: boolean;
  blendFunc: number[];
  depthTest: boolean;
  scissorTest: boolean;
  colorMask: boolean[];
  depthMask: boolean;
  viewport: number[];
  scissor: number[];
}

/** The state of the context at every point, line and polygon draw of a frame of WebGL2 (the order of the draws is the order of the layers). */
export function stateAtDraws(input: Omit<OrderInput, "backend">): DrawState[] {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${input.canvas.width}px;height:${input.canvas.height}px`;
  document.body.append(canvas);
  const renderer = createRenderer(canvas);
  const gl = canvas.getContext("webgl2") as WebGL2RenderingContext;
  const seen: DrawState[] = [];
  const watch = (name: "drawArrays" | "drawElements" | "drawArraysInstanced"): void => {
    const real = (gl[name] as (...a: number[]) => void).bind(gl);
    (gl as unknown as Record<string, unknown>)[name] = (mode: number, ...rest: number[]): void => {
      if (mode !== gl.TRIANGLE_STRIP) {
        seen.push({
          mode,
          framebuffer: gl.getParameter(gl.FRAMEBUFFER_BINDING) !== null,
          blend: gl.isEnabled(gl.BLEND),
          blendFunc: [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map((p) => gl.getParameter(p) as number),
          depthTest: gl.isEnabled(gl.DEPTH_TEST),
          scissorTest: gl.isEnabled(gl.SCISSOR_TEST),
          colorMask: Array.from(gl.getParameter(gl.COLOR_WRITEMASK) as boolean[]),
          depthMask: gl.getParameter(gl.DEPTH_WRITEMASK) as boolean,
          viewport: Array.from(gl.getParameter(gl.VIEWPORT) as Int32Array),
          scissor: Array.from(gl.getParameter(gl.SCISSOR_BOX) as Int32Array),
        });
      }
      real(mode, ...rest);
    };
  };
  watch("drawArrays");
  watch("drawElements");
  watch("drawArraysInstanced");
  renderer.resize(input.canvas.width, input.canvas.height, input.dpr);
  renderer.addSpace("s", { xy: Float32Array.from(input.space), rank: Uint32Array.from({ length: input.space.length / 2 }, (_, i) => i), bounds: ORDER_BOUNDS, yDown: true });
  const fixture = fourChannelU16();
  for (const p of input.panels) {
    if (p.image !== undefined) {
      const [r, g, b] = p.image.color;
      const data = new ImageData(2, 2);
      for (let i = 0; i < 4; i++) data.data.set([r, g, b, 255], i * 4);
      renderer.addImage(`img-${p.id}`, data, 2, 2);
    }
    renderer.setPanel(p.id, specOf(p, fixture));
  }
  for (let level = 0; level < fixture.layer.levels.length; level++) for (const key of fixture.keys(level)) renderer.putTile(fixture.layer.id, key, fixture.tile(key));
  renderer.flush();
  renderer.dispose();
  canvas.remove();
  return seen;
}

export interface Exported {
  /** The largest byte difference between `snapshot(rect)` and the same rectangle read off the canvas the way the file is made (premultiplied). */
  cropped: number;
  /** The same between the saved PNG and `snapshot` laid over the file's background colour. */
  png: number;
  width: number;
  height: number;
  /** Pixels of the saved picture that are not the background colour. */
  inked: number;
}

/** What the page's "PNG" does for a panel (`cropImage`, `composeImage`, `pngOf`), read back out of the bytes of the file. */
export async function exportPanel(input: OrderInput, id: string, background: [number, number, number]): Promise<Exported> {
  const o = openOrder(input);
  o.renderer.flush();
  const rect = (o.specs.get(id) as PanelSpec).rect;
  const dpr = input.dpr;
  const snap = o.renderer.snapshot(rect);
  const part = cropImage(o.canvas, rect.x * dpr, rect.y * dpr, rect.width * dpr, rect.height * dpr);
  const w = part.width;
  const h = part.height;
  const raw = ((part as HTMLCanvasElement).getContext("2d") as CanvasRenderingContext2D).getImageData(0, 0, w, h).data;
  // a canvas gives colours without their alpha multiplied in; the renderer's bytes have it
  let cropped = 0;
  for (let i = 0; i < w * h; i++) {
    const a = raw[i * 4 + 3] as number;
    for (let k = 0; k < 3; k++) cropped = Math.max(cropped, Math.abs(Math.round(((raw[i * 4 + k] as number) * a) / 255) - (snap[i * 4 + k] as number)));
    cropped = Math.max(cropped, Math.abs(a - (snap[i * 4 + 3] as number)));
  }
  const bg = `rgb(${background.join(",")})`;
  const style = { background: bg, text: "#000000", muted: "#666666", float: "#ffffff", border: "#cccccc", font: "sans-serif" };
  const picture = composeImage(part, { legend: null, note: null, style, scale: dpr });
  const blob = await pngOf(picture);
  const bitmap = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bitmap.width;
  c.height = bitmap.height;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  g.drawImage(bitmap, 0, 0);
  const file = g.getImageData(0, 0, c.width, c.height).data;
  let png = 0;
  let inked = 0;
  for (let i = 0; i < w * h; i++) {
    const a = snap[i * 4 + 3] as number;
    let differs = false;
    for (let k = 0; k < 3; k++) {
      // the panel's premultiplied colour over an opaque background
      const want = (snap[i * 4 + k] as number) + (background[k] as number) * (1 - a / 255);
      png = Math.max(png, Math.abs(want - (file[i * 4 + k] as number)));
      if (Math.abs((file[i * 4 + k] as number) - (background[k] as number)) > 1) differs = true;
    }
    png = Math.max(png, Math.abs(255 - (file[i * 4 + 3] as number)));
    if (differs) inked += 1;
  }
  o.renderer.dispose();
  o.canvas.remove();
  return { cropped, png, width: bitmap.width, height: bitmap.height, inked };
}

/** How many tiles the views of `tileStats()` wait for, at the start, as tiles are given, and with the channels or panels changed. */
export function waitingSeries(input: OrderInput): Record<string, number> {
  const o = openOrder({ ...input, withheld: true });
  const r = o.renderer;
  const id = (o.specs.get(input.panels[0]?.id as string) as PanelSpec).tiles?.id as string;
  const spec = o.specs.get(input.panels[0]?.id as string) as PanelSpec;
  const layer = spec.tiles as TileLayer;
  const shown = visibleTiles({ matrix: layer.matrix, levels: layer.levels, camera: spec.camera as Camera2D, bounds: ORDER_BOUNDS, rect: spec.rect, yDown: true, dpr: input.dpr, maxTiles: 256 });
  const keys: TileKey[] = shown.tiles.flatMap((t) => layer.channels.map((c) => ({ ...t, z: 0, t: 0, channel: c.index })));
  const out: Record<string, number> = { keys: keys.length, shown: shown.tiles.length, levels: layer.levels.length, level: shown.level };
  out.initial = r.tileStats().waiting;
  // a second panel of the same view waits for the same tiles
  r.setPanel("second", { ...spec, rect: { ...spec.rect, x: spec.rect.x + 1 } });
  out.twoPanels = r.tileStats().waiting;
  r.removePanel("second");
  r.setPanel(input.panels[0]?.id as string, { ...spec, tiles: { ...layer, channels: layer.channels.map((c, i) => ({ ...c, visible: i === 0 })) } });
  out.oneChannel = r.tileStats().waiting;
  r.setPanel(input.panels[0]?.id as string, { ...spec, tiles: { ...layer, channels: layer.channels.map((c) => ({ ...c, visible: false })) } });
  out.noChannel = r.tileStats().waiting;
  r.setPanel(input.panels[0]?.id as string, spec);
  // a tile of a level the view does not need does not count, and a tile the file has not does
  const unneeded = o.fixture.keys(layer.levels.length - 1).find((k) => !keys.some((q) => q.level === k.level && q.x === k.x && q.y === k.y && q.channel === k.channel));
  if (unneeded !== undefined && shown.level !== layer.levels.length - 1) r.putTile(id, unneeded, o.fixture.tile(unneeded));
  out.afterOtherLevel = r.tileStats().waiting;
  r.putTile(id, keys[0] as TileKey, null);
  out.afterOneAbsent = r.tileStats().waiting;
  let k = 1;
  out.afterHalf = 0;
  for (; k < keys.length; k++) {
    r.putTile(id, keys[k] as TileKey, o.fixture.tile(keys[k] as TileKey));
    if (k === Math.floor(keys.length / 2)) out.afterHalf = r.tileStats().waiting;
  }
  out.final = r.tileStats().waiting;
  r.dropTiles(id);
  out.afterDrop = r.tileStats().waiting;
  r.dispose();
  o.canvas.remove();
  return out;
}
