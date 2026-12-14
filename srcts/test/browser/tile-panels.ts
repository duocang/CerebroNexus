// Runs inside the browser page: one tiled picture shown in several panels of one renderer, side by side (VIV-13g: the
// small whole-picture panel next to the main one shares the textures). `tile-scene.ts` has one panel; this has as many as
// are given, and tells the counters of each draw.
import { sourceOf } from "./tile-scene";
import type { Source } from "./tile-scene";
import { createRenderer } from "@cnx/render";
import type { DecodedTile, PanelSpec, Renderer, RendererOptions, TileKey, TileLayer } from "@cnx/render";
import type { Camera2D } from "@cnx/state";

export interface PanelsInput {
  source: Source;
  /** The canvas in CSS pixels. */
  canvas: { width: number; height: number };
  dpr: number;
  bounds: [[number, number], [number, number]];
  options?: RendererOptions;
  panels: Array<{ id: string; rect: { x: number; y: number; width: number; height: number }; camera: Camera2D; layer?: Partial<TileLayer> }>;
}

interface Group {
  renderer: Renderer;
  source: ReturnType<typeof sourceOf>;
  layer: TileLayer;
  specs: Map<string, PanelSpec>;
}

const groups = new Map<string, Group>();

export function openPanels(name: string, input: PanelsInput): void {
  closePanels(name);
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${input.canvas.width}px;height:${input.canvas.height}px`;
  document.body.append(canvas);
  const renderer = createRenderer(canvas, input.options);
  renderer.resize(input.canvas.width, input.canvas.height, input.dpr);
  const [[x0, x1], [y0, y1]] = input.bounds;
  renderer.addSpace("s", { xy: new Float32Array([x0, y0, x1, y1]), rank: new Uint32Array([0, 1]), bounds: input.bounds, yDown: true });
  const source = sourceOf(input.source);
  const group: Group = { renderer, source, layer: source.layer, specs: new Map() };
  groups.set(name, group);
  for (const p of input.panels) {
    const spec: PanelSpec = { space: "s", rect: p.rect, camera: p.camera, coloring: { kind: "none" }, size: 1, opacity: 1, share: 0, tiles: { ...source.layer, ...p.layer } };
    group.specs.set(p.id, spec);
    renderer.setPanel(p.id, spec);
  }
}

function groupOf(name: string): Group {
  const g = groups.get(name);
  if (g === undefined) throw new Error(`no panels ${name}`);
  return g;
}

export function putPanels(name: string, keys: readonly TileKey[]): void {
  const g = groupOf(name);
  for (const key of keys) g.renderer.putTile(g.layer.id, key, g.source.tile(key) as DecodedTile);
}

export interface PanelsDraw {
  /** The panel's pixels (RGBA, premultiplied, top row first, device pixels), for each panel drawn. */
  pixels: Record<string, number[]>;
  /** `flush()`: how many panels it drew. */
  flushed: number;
  tileUploads: number;
  textureUploads: number;
  /** Tile draws of this flush (a tile of a channel counts once). */
  tilesDrawn: number;
  tiles: number;
  images: number;
}

/** Gives the panels named in `change` a new camera or layer, draws what is dirty, and reads those panels back (all of them when `read` is not given). */
export function drawPanels(name: string, change: Record<string, { camera?: Camera2D; layer?: Partial<TileLayer> }> = {}, read?: readonly string[]): PanelsDraw {
  const g = groupOf(name);
  for (const [id, c] of Object.entries(change)) {
    const old = g.specs.get(id) as PanelSpec;
    const spec: PanelSpec = { ...old, ...(c.camera === undefined ? {} : { camera: c.camera }), ...(c.layer === undefined ? {} : { tiles: { ...(old.tiles as TileLayer), ...c.layer } }) };
    g.specs.set(id, spec);
    g.renderer.setPanel(id, spec);
  }
  const before = g.renderer.stats.tilesDrawn;
  const flushed = g.renderer.flush();
  const pixels: Record<string, number[]> = {};
  for (const id of read ?? [...g.specs.keys()]) pixels[id] = Array.from(g.renderer.snapshot((g.specs.get(id) as PanelSpec).rect));
  const st = g.renderer.stats;
  const ts = g.renderer.tileStats();
  return { pixels, flushed, tileUploads: st.tileUploads, textureUploads: st.textureUploads, tilesDrawn: st.tilesDrawn - before, tiles: ts.tiles, images: ts.images };
}

export function heldInPanels(name: string, keys: readonly TileKey[]): boolean[] {
  const g = groupOf(name);
  return keys.map((k) => g.renderer.hasTile(g.layer.id, k));
}

export function panelsRenderer(name: string): Renderer {
  return groupOf(name).renderer;
}

export function closePanels(name: string): void {
  const g = groups.get(name);
  if (g === undefined) return;
  g.renderer.dispose();
  groups.delete(name);
}
