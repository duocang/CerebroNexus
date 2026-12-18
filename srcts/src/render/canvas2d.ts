// The renderer for a browser that cannot make a WebGL2 context (spec 8.7, FP-11). It has the same `Renderer`
// interface as the WebGL2 one and is chosen by `createRenderer` alone; nothing above the render module knows which one
// it is talking to. It asks for function, not speed: a frame is a loop over the points on a 2D canvas, and a panel
// draws at most `maxPoints` points (fewer while its camera is moving) so that a frame stays bearable on a big data set.
import { sphereOf } from "@cnx/state";
import type { Camera } from "@cnx/state";
import { drawOverlay, drawPicture } from "./canvas2dlayers";
import type { Picture } from "./canvas2dlayers";
import { check, drawPoints } from "./canvas2dpoints";
import type { Ctx, PointSpace } from "./canvas2dpoints";
import { TilePainter } from "./canvas2dtiles";
import { TileStore } from "./canvas2dtilestore";
import { tilesWaiting } from "./tilewaiting";
import { newStats } from "./gl";
import { parseColor, RenderError } from "./palette";
import type { PanelSpec, Renderer, RendererOptions } from "./renderer";
import type { Rect } from "./view";

/** Points a panel draws at most when its camera is still. */
export const CANVAS2D_MAX_POINTS = 100_000;
/** Points a panel draws at most while its camera is being moved. */
export const CANVAS2D_MOVING_POINTS = 20_000;
/** How long after its last move a camera counts as still, in milliseconds. */
export const CANVAS2D_SETTLE_MS = 200;

export interface Canvas2dOptions extends RendererOptions {
  maxPoints?: number;
  movingPoints?: number;
  settleMs?: number;
}

/** How many of the points a panel was to draw were drawn at its last frame, for each panel that had to leave some out. */
export type Capped = Record<string, { drawn: number; of: number }>;

/** The same for the channels of a tiled picture: the panels that showed more than `CANVAS2D_MAX_CHANNELS` and drew that many. */
export type ChannelsCapped = Record<string, { drawn: number; of: number }>;

export type Canvas2dRenderer = Renderer & { readonly stats: Renderer["stats"] & { capped: Capped; channelsCapped: ChannelsCapped; tileComposes: number } };

const sameCamera = (a: Camera, b: Camera): boolean => {
  if (a.kind === "2d" && b.kind === "2d") {
    return a.cx === b.cx && a.cy === b.cy && a.zoom === b.zoom && a.rotation_degrees === b.rotation_degrees && a.flip_x === b.flip_x && a.flip_y === b.flip_y;
  }
  if (a.kind === "3d" && b.kind === "3d") {
    return a.yaw === b.yaw && a.pitch === b.pitch && a.zoom === b.zoom && a.target[0] === b.target[0] && a.target[1] === b.target[1] && a.target[2] === b.target[2];
  }
  return false;
};

const sameRect = (a: Rect, b: Rect): boolean => a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;

export function createCanvas2dRenderer(canvas: HTMLCanvasElement | OffscreenCanvas, options: Canvas2dOptions = {}): Canvas2dRenderer {
  const context = canvas.getContext("2d") as Ctx | null;
  if (context === null) throw new RenderError("this browser can neither make a WebGL2 context nor draw on a 2D canvas");
  const g: Ctx = context;
  const maxPoints = options.maxPoints ?? CANVAS2D_MAX_POINTS;
  const movingPoints = options.movingPoints ?? CANVAS2D_MOVING_POINTS;
  const settleMs = options.settleMs ?? CANVAS2D_SETTLE_MS;

  const capped: Capped = {};
  const channelsCapped: ChannelsCapped = {};
  const stats = Object.assign(newStats(), { frames: 0, panelDraws: 0, capped, channelsCapped, tileComposes: 0 });
  const device = { name: "Canvas 2D", software: true, backend: "canvas2d" as const };
  const spaces = new Map<string, PointSpace>();
  const panels = new Map<string, PanelSpec>();
  const pictures = new Map<string, Picture>();
  // the samples of tiled pictures are composed here on the CPU (VIV-13h)
  const tileStore = new TileStore({
    ...(options.tileBudgetBytes === undefined ? {} : { budgetBytes: options.tileBudgetBytes }),
    layerOf: (image) => [...panels.values()].find((p) => p.tiles?.id === image)?.tiles,
  });
  const painter = new TilePainter(tileStore);
  const dirty = new Set<string>();
  // when the camera of a panel last moved, and the timer that draws it again with the points of a still camera
  const moved = new Map<string, number>();
  const settling = new Map<string, ReturnType<typeof setTimeout>>();
  let dpr = 1;
  let handle: number | null = null;
  const raf = options.raf ?? ((cb: () => void) => globalThis.requestAnimationFrame(cb));
  const cancelRaf = options.cancelRaf ?? ((h: number) => globalThis.cancelAnimationFrame(h));

  function drawPanel(id: string, spec: PanelSpec): void {
    const space = spaces.get(spec.space);
    if (space === undefined) throw new RenderError(`panel ${id} shows space ${spec.space}, which is not added`);
    const camera = spec.camera;
    if ((camera.kind === "3d") !== (space.sphere !== null)) {
      throw new RenderError(`panel ${id}: a ${camera.kind} camera on a space ${space.sphere === null ? "without" : "with"} z`);
    }
    const rect = spec.rect;
    const x = Math.round(rect.x * dpr);
    const y = Math.round(rect.y * dpr);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    g.save();
    try {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.beginPath();
      g.rect(x, y, w, h);
      g.clip();
      g.clearRect(x, y, w, h);
      const [r, gr, b, a] = parseColor(spec.background ?? "#00000000");
      if (a > 0) {
        g.fillStyle = `rgba(${r},${gr},${b},${a / 255})`;
        g.fillRect(x, y, w, h);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const moving = performance.now() - (moved.get(id) ?? -Infinity) < settleMs;
      const picture = spec.image === undefined ? undefined : pictures.get(spec.image.id);
      if (spec.image !== undefined && picture !== undefined) drawPicture(g, spec, space.bounds, space.yDown, spec.image, picture, dpr);
      const tiles = painter.paint(g, id, spec, space, dpr, moving);
      stats.tileComposes = painter.composes;
      if (tiles.channels === null) delete channelsCapped[id];
      else {
        channelsCapped[id] = tiles.channels;
        notice(spec.rect, `Showing ${tiles.channels.drawn} of ${tiles.channels.of} channels (no WebGL2)`, "left");
      }
      drawOverlay(g, spec, space.bounds, space.yDown, true, dpr);
      const result = drawPoints(g, spec, space, dpr, moving ? movingPoints : maxPoints);
      drawOverlay(g, spec, space.bounds, space.yDown, false, dpr);
      if (result.drawn < result.of) {
        capped[id] = result;
        notice(spec.rect, `Showing ${result.drawn.toLocaleString("en-US")} of ${result.of.toLocaleString("en-US")} cells (no WebGL2)`, "right");
      } else {
        delete capped[id];
      }
      // a panel that left points out, or kept an old composition of its tiles, only because its camera is moving is drawn again once it stops
      if (moving && (result.of > movingPoints || tiles.stale)) {
        const old = settling.get(id);
        if (old !== undefined) clearTimeout(old);
        settling.set(
          id,
          setTimeout(() => {
            settling.delete(id);
            moved.delete(id);
            invalidate(id);
          }, settleMs),
        );
      }
    } finally {
      g.restore();
    }
    stats.panelDraws += 1;
  }

  /** Says in the panel that something was left out (points at the right, channels at the left), so that a picture of it says so too. */
  function notice(rect: Rect, text: string, side: "left" | "right"): void {
    g.font = "11px sans-serif";
    g.textAlign = side;
    g.textBaseline = "bottom";
    if (g.measureText(text).width + 12 > rect.width) return;
    const right = side === "right" ? rect.x + rect.width - 6 : rect.x + 6;
    const bottom = rect.y + rect.height - 6;
    // a light edge keeps the words readable over points without a box that would hide them
    g.lineJoin = "round";
    g.lineWidth = 3;
    g.strokeStyle = "rgba(255,255,255,0.8)";
    g.strokeText(text, right, bottom);
    g.fillStyle = "rgba(60,60,60,0.9)";
    g.fillText(text, right, bottom);
  }

  /** Empties the part of the canvas a panel had, so that what it drew does not stay where no panel draws now. */
  function wipe(rect: Rect): void {
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(Math.round(rect.x * dpr), Math.round(rect.y * dpr), Math.round(rect.width * dpr), Math.round(rect.height * dpr));
    g.restore();
  }

  function flush(): number {
    if (handle !== null) {
      cancelRaf(handle);
      handle = null;
    }
    const ids = [...dirty].filter((id) => panels.has(id));
    dirty.clear();
    if (ids.length === 0) return 0;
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

  function forget(id: string): void {
    painter.forget(id);
    delete channelsCapped[id];
    const timer = settling.get(id);
    if (timer !== undefined) clearTimeout(timer);
    settling.delete(id);
    moved.delete(id);
    delete capped[id];
  }

  const space = (id: string): PointSpace => {
    const s = spaces.get(id);
    if (s === undefined) throw new RenderError(`space ${id} is not added`);
    return s;
  };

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
      if (input.z !== undefined) check("z", n, input.z.length);
      if (input.xy2 !== undefined) check("xy2", n * 2, input.xy2.length);
      const sphere = input.z === undefined ? null : sphereOf(input.xy, input.z);
      spaces.set(id, { ...input, n, sphere, flags: new Uint8Array(n), order: null });
      invalidateSpace(id);
    },
    removeSpace(id) {
      spaces.delete(id);
    },
    setFlags(spaceId, flags) {
      const s = space(spaceId);
      check("flags", s.n, flags.length);
      s.flags = flags;
      invalidateSpace(spaceId);
    },
    setOrder(spaceId, order) {
      space(spaceId).order = order;
      invalidateSpace(spaceId);
    },
    addImage(id, source, width, height) {
      let drawable = source as CanvasImageSource;
      // a block of pixels cannot be drawn as it is: it goes into a canvas first
      if (typeof ImageData !== "undefined" && source instanceof ImageData) {
        const c = typeof OffscreenCanvas === "undefined" ? document.createElement("canvas") : new OffscreenCanvas(source.width, source.height);
        c.width = source.width;
        c.height = source.height;
        (c.getContext("2d") as Ctx).putImageData(source, 0, 0);
        drawable = c;
      }
      pictures.set(id, { source: drawable, width, height });
      for (const [pid, p] of panels) if (p.image?.id === id) dirty.add(pid);
      if (dirty.size > 0) schedule();
    },
    removeImage(id) {
      pictures.delete(id);
    },
    hasImage(id) {
      return pictures.has(id);
    },
    // tiled pictures: the samples are kept here and composed on the CPU (VIV-13h, `canvas2dtiles.ts`)
    putTile(image, key, tile) {
      tileStore.put(image, key, tile);
      invalidateTiles(image);
    },
    hasTile: (image, key) => tileStore.has(image, key),
    dropTiles(image) {
      tileStore.drop(image);
      invalidateTiles(image);
    },
    tileStats: () => ({ ...tileStore.summary(), waiting: tilesWaiting(panels.values(), (id) => spaces.get(id), dpr, (image, key) => tileStore.has(image, key)) }),
    setPanel(id, spec) {
      if (spec.tiles !== undefined) tileStore.declare(spec.tiles);
      const old = panels.get(id);
      panels.set(id, spec);
      if (old !== undefined && !sameRect(old.rect, spec.rect)) wipe(old.rect);
      if (old !== undefined && old.space === spec.space && !sameCamera(old.camera, spec.camera)) moved.set(id, performance.now());
      dirty.add(id);
      schedule();
    },
    removePanel(id) {
      const old = panels.get(id);
      panels.delete(id);
      if (old !== undefined) wipe(old.rect);
      dirty.delete(id);
      forget(id);
    },
    invalidate,
    flush,
    release() {
      // nothing is kept for a column here: it is read as it is drawn
    },
    snapshot(rect) {
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      if (w <= 0 || h <= 0) return new Uint8Array(0);
      const raw = g.getImageData(Math.round(rect.x * dpr), Math.round(rect.y * dpr), w, h).data;
      // the canvas gives colours that are not multiplied by their alpha; the interface's bytes are
      const out = new Uint8Array(w * h * 4);
      for (let k = 0; k < out.length; k += 4) {
        const a = raw[k + 3] as number;
        out[k] = Math.round(((raw[k] as number) * a) / 255);
        out[k + 1] = Math.round(((raw[k + 1] as number) * a) / 255);
        out[k + 2] = Math.round(((raw[k + 2] as number) * a) / 255);
        out[k + 3] = a;
      }
      return out;
    },
    dispose() {
      if (handle !== null) cancelRaf(handle);
      handle = null;
      for (const id of [...settling.keys()]) forget(id);
      spaces.clear();
      panels.clear();
      pictures.clear();
      painter.clear();
      tileStore.dispose();
      dirty.clear();
    },
  };
}
