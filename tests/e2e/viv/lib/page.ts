// The page of the tile tests (VIV-13j): one canvas, the real renderer, the real store with its workers, a `Dataset`, and a
// `TileSource` per picture, wired the way the Spatial page will wire them (VIV-19). The tile service it asks is a fake one
// that answers by docs/rebuild/tile-service.md (`harness.mjs`), or the R one behind a proxy. The page is driven from
// outside through `window.viv`; every method returns plain data.
import { Dataset } from "@cnx/dataset";
import { CANVAS2D_SETTLE_MS, createRenderer, gpuReport } from "@cnx/render";
import type { PanelSpec, Renderer, TileLayer } from "@cnx/render";
import { fitScale } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { createStore } from "@cnx/store";
import type { Store, StoreRequest, WorkerLike } from "@cnx/store";
import { TileGate } from "../../../../srcts/src/pages/spatial/tilegate";
import { TileSource } from "../../../../srcts/src/pages/spatial/tilesource";
import type { TilePanelView, TiledPicture } from "../../../../srcts/src/pages/spatial/tilesource";
import { settleTiles } from "../../../../srcts/src/pages/spatial/tilesettle";
import { applyEdit, IDENTITY, layerOf } from "./layer";
import type { Affine, LayerEdit } from "./layer";
import { tourAt } from "./tour";

export interface ViewSpec {
  scale: number;
  center: [number, number];
  rotation?: number;
  flipX?: boolean;
}

export interface OpenInput {
  fingerprint: string;
  /** The id of the section the picture is in (the tile address names it); `s001` by default. */
  section?: string;
  picture: TiledPicture;
  matrix?: Affine;
  canvas: { width: number; height: number };
  panels: Array<{ id: string; rect: { x: number; y: number; width: number; height: number }; view: ViewSpec }>;
  batch?: boolean;
  tileBudgetBytes?: number;
  maxInflight?: number;
  background?: string;
  /** The first state of the layer (default: the manifest's). */
  edit?: LayerEdit;
  /** Do not ask for the first view's tiles yet (`firstView` does, with the clock running). */
  deferred?: boolean;
}

interface Session {
  store: Store;
  dataset: Dataset;
  renderer: Renderer;
  source: TileSource;
  canvas: HTMLCanvasElement;
  layer: TileLayer;
  picture: TiledPicture;
  matrix: Affine;
  bounds: [[number, number], [number, number]];
  panels: Map<string, { rect: { x: number; y: number; width: number; height: number }; view: ViewSpec }>;
  background: string | undefined;
  requests: StoreRequest[];
  /** Milliseconds each `putTile` took, and how many tiles. */
  putMs: number[];
  closed: boolean;
  onChange: (() => void) | null;
}

let sess: Session | null = null;
const live = (): Session => {
  if (sess === null) throw new Error("no session: open one first");
  return sess;
};

const cameraOf = (s: Session, id: string): Camera2D => {
  const p = s.panels.get(id);
  if (p === undefined) throw new Error(`no panel ${id}`);
  const v = p.view;
  return { kind: "2d", cx: v.center[0], cy: v.center[1], zoom: v.scale / fitScale(s.bounds, p.rect), rotation_degrees: v.rotation ?? 0, flip_x: v.flipX ?? false, flip_y: false };
};

/** The panels go to the renderer, then the source is told what they show. Cheap when nothing changed. */
function refresh(s: Session): void {
  const dpr = window.devicePixelRatio;
  const views: TilePanelView[] = [];
  for (const [id, p] of s.panels) {
    const camera = cameraOf(s, id);
    const spec: PanelSpec = { space: "s", rect: p.rect, camera, coloring: { kind: "none" }, size: 1, opacity: 1, share: 0, tiles: s.layer, ...(s.background === undefined ? {} : { background: s.background }) };
    s.renderer.setPanel(id, spec);
    views.push({ rect: { width: p.rect.width, height: p.rect.height }, camera, bounds: s.bounds, yDown: true, dpr });
  }
  s.source.update({ matrix: s.layer.matrix, panels: views, channels: s.layer.channels, plane: s.layer.plane });
}

const b64 = (bytes: Uint8Array): string => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 30000) s += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(bytes.length, i + 30000)) as unknown as number[]);
  return btoa(s);
};

function close(): void {
  if (sess === null) return;
  const s = sess;
  s.closed = true;
  s.dataset.close();
  s.source.dispose();
  s.renderer.dispose();
  s.store.close();
  s.canvas.remove();
  sess = null;
}

function open(input: OpenInput): { backend: string; software: boolean; name: string; dpr: number } {
  close();
  const dpr = window.devicePixelRatio;
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${input.canvas.width}px;height:${input.canvas.height}px`;
  document.body.append(canvas);
  const requests: StoreRequest[] = [];
  const store = createStore({
    createWorker: () => new Worker("/store-worker.js", { type: "module" }) as unknown as WorkerLike,
    maxBytes: 256 * 1024 * 1024,
    onRequest: (r) => requests.push(r),
  });
  const dataset = new Dataset({ key: "d", label: "d", fingerprint: input.fingerprint, base_url: `${location.origin}/cnx-data/${input.fingerprint}` }, store);
  const renderer = createRenderer(canvas, input.tileBudgetBytes === undefined ? {} : { tileBudgetBytes: input.tileBudgetBytes });
  renderer.resize(input.canvas.width, input.canvas.height, dpr);
  const matrix = input.matrix ?? IDENTITY;
  const bounds: [[number, number], [number, number]] = [[0, input.picture.width], [0, input.picture.height]];
  renderer.addSpace("s", { xy: new Float32Array([0, 0, input.picture.width, input.picture.height]), rank: new Uint32Array([0, 1]), bounds, yDown: true });
  const putMs: number[] = [];
  const timed = {
    putTile: (...a: Parameters<Renderer["putTile"]>): void => {
      const t0 = performance.now();
      renderer.putTile(...a);
      putMs.push(performance.now() - t0);
    },
    hasTile: renderer.hasTile.bind(renderer),
    dropTiles: renderer.dropTiles.bind(renderer),
  };
  const layer = applyEdit(layerOf(input.picture, matrix), input.edit ?? {});
  const gate = new TileGate(input.maxInflight);
  const source = new TileSource({ dataset, store, section: input.section ?? "s001", image: input.picture, id: layer.id, renderer: timed, changed: () => {
      renderer.invalidate();
      sess?.onChange?.();
    }, gate, ...(input.batch === undefined ? {} : { batch: input.batch }) });
  const s: Session = { store, dataset, renderer, source, canvas, layer, picture: input.picture, matrix, bounds, panels: new Map(input.panels.map((p) => [p.id, { rect: p.rect, view: p.view }])), background: input.background, requests, putMs, closed: false, onChange: null };
  sess = s;
  if (input.deferred !== true) refresh(s);
  return { backend: renderer.device.backend, software: renderer.device.software, name: renderer.device.name, dpr };
}

const counters = () => {
  const s = live();
  const st = s.renderer.stats as unknown as Record<string, number>;
  const t = s.renderer.tileStats();
  return {
    storeRequests: s.requests.length,
    storeFailed: s.requests.filter((r) => !r.ok).length,
    source: { ...s.source.stats },
    frames: st.frames as number,
    panelDraws: st.panelDraws as number,
    tileUploads: st.tileUploads ?? 0,
    textureUploads: st.textureUploads ?? 0,
    tilesDrawn: st.tilesDrawn ?? 0,
    tileStats: t,
    gate: { inflight: s.source.gate.inflight, peak: s.source.gate.peak },
    store: s.store.stats(),
    putTiles: s.putMs.length,
    putMsTotal: s.putMs.reduce((a, b) => a + b, 0),
    gpu: gpuReport(s.renderer),
  };
};

/** Draws, and reads a CSS rectangle of the canvas back (the renderer's `snapshot`, device pixels). */
function snapshot(rect: { x: number; y: number; width: number; height: number }): { width: number; height: number; b64: string } {
  const s = live();
  s.renderer.flush();
  const d = s.renderer.snapshot(rect);
  const dpr = window.devicePixelRatio;
  return { width: Math.round(rect.width * dpr), height: Math.round(rect.height * dpr), b64: b64(d) };
}

/** The canvas as a page shows it: copied onto a 2D canvas right after the draw (the canvas keeps its buffer), the way a picture of the page is made. */
function domPixels(): { width: number; height: number; b64: string } {
  const s = live();
  s.renderer.flush();
  const copy = document.createElement("canvas");
  copy.width = s.canvas.width;
  copy.height = s.canvas.height;
  const g = copy.getContext("2d") as CanvasRenderingContext2D;
  g.drawImage(s.canvas, 0, 0);
  const d = g.getImageData(0, 0, copy.width, copy.height).data;
  return { width: copy.width, height: copy.height, b64: b64(new Uint8Array(d.buffer, d.byteOffset, d.byteLength)) };
}

async function settle(limitMs = 20000): Promise<{ complete: boolean; waiting: number; timedOut: boolean }> {
  const s = live();
  const done = await settleTiles({ idle: () => s.source.idle(), waiting: () => s.renderer.tileStats().waiting, flush: () => void s.renderer.flush(), limitMs });
  // the Canvas 2D renderer draws the old composition while the camera moves and composes the new view when it has been
  // still for a moment (a timer of its own): wait for that, as a page that shows the panel does
  if (s.renderer.device.backend === "canvas2d") {
    await new Promise((resolve) => setTimeout(resolve, CANVAS2D_SETTLE_MS + 80));
    s.renderer.flush();
  }
  return done;
}

/**
 * What the PNG export does (VIV-13i) with and without the settle step: the panel is cut out of the canvas after the
 * wait (`settle`), or at once. Gives the panel's pixels and what the wait said.
 */
async function exportPanel(id: string, wait: boolean): Promise<{ settled: { complete: boolean; waiting: number; timedOut: boolean } | null; waitingAfter: number; width: number; height: number; b64: string }> {
  const s = live();
  const p = s.panels.get(id);
  if (p === undefined) throw new Error(`no panel ${id}`);
  const settled = wait ? await settle() : null;
  const shot = snapshot(p.rect);
  return { settled, waitingAfter: s.renderer.tileStats().waiting, ...shot };
}

interface Frame {
  dt: number;
  cpu: number;
  waiting: number;
  bytes: number;
}

export interface TourResult {
  seconds: number;
  frames: number;
  fps: number;
  /** rAF interval, ms. */
  dt: { median: number; p95: number; p99: number; max: number };
  /** CPU time of the page's work in a frame (`update` and `flush`, plus the 1-pixel read of `sync`), ms. */
  cpu: { median: number; p95: number; max: number };
  /** Frames in which the view was not complete (a tile still on its way). */
  incomplete: number;
  peakBytes: number;
  requests: number;
  uploads: number;
  completeAfterMs: number;
}

const pct = (a: number[], p: number): number => {
  if (a.length === 0) return 0;
  const sorted = [...a].sort((x, y) => x - y);
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] as number;
};

/**
 * A scripted tour of the first panel (`tour.ts`): the camera is set from the clock on every animation frame, the source
 * is told, the panels are drawn. With `sync`, each frame reads one pixel back, so that the time includes the GPU's.
 */
async function tour(seconds: number, sync: boolean, panelId: string): Promise<TourResult> {
  const s = live();
  const panel = s.panels.get(panelId);
  if (panel === undefined) throw new Error(`no panel ${panelId}`);
  const before = counters();
  const frames: Frame[] = [];
  const t0 = performance.now();
  let last = t0;
  let peakBytes = 0;
  await new Promise<void>((resolve) => {
    const step = (now: number): void => {
      const elapsed = (now - t0) / 1000;
      if (elapsed >= seconds) {
        resolve();
        return;
      }
      const c0 = performance.now();
      panel.view = tourAt(elapsed / seconds, s.picture, panel.rect);
      refresh(s);
      s.renderer.flush();
      if (sync) s.renderer.snapshot({ x: panel.rect.x, y: panel.rect.y, width: 1, height: 1 });
      const cpu = performance.now() - c0;
      const t = s.renderer.tileStats();
      peakBytes = Math.max(peakBytes, t.bytes);
      frames.push({ dt: now - last, cpu, waiting: t.waiting, bytes: t.bytes });
      last = now;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  const stopped = performance.now();
  await s.source.idle();
  s.renderer.flush();
  const after = counters();
  const dts = frames.slice(1).map((f) => f.dt);
  const cpus = frames.map((f) => f.cpu);
  return {
    seconds,
    frames: frames.length,
    fps: frames.length / ((stopped - t0) / 1000),
    dt: { median: pct(dts, 0.5), p95: pct(dts, 0.95), p99: pct(dts, 0.99), max: Math.max(0, ...dts) },
    cpu: { median: pct(cpus, 0.5), p95: pct(cpus, 0.95), max: Math.max(0, ...cpus) },
    incomplete: frames.filter((f) => f.waiting > 0).length,
    peakBytes,
    requests: after.source.requests - before.source.requests,
    uploads: after.tileUploads - before.tileUploads,
    completeAfterMs: performance.now() - stopped,
  };
}

/** Which of the tiles (by `level/x/y/channel` in the current plane) the renderer holds. */
function held(keys: Array<{ level: number; x: number; y: number; channel: number }>): boolean[] {
  const s = live();
  return keys.map((k) => s.renderer.hasTile(s.layer.id, { ...k, z: s.layer.plane.z, t: s.layer.plane.t }));
}

/** Shows `view` and says how long the first tile and the whole view took (cold store: this is for a freshly opened page). */
async function firstView(panelId: string, view: ViewSpec): Promise<{ firstMs: number; completeMs: number; requests: number; delivered: number; bytes: number }> {
  const s = live();
  const p = s.panels.get(panelId);
  if (p === undefined) throw new Error(`no panel ${panelId}`);
  const t0 = performance.now();
  let first = -1;
  s.onChange = () => {
    if (first < 0 && s.source.stats.delivered > 0) first = performance.now() - t0;
  };
  p.view = view;
  refresh(s);
  await s.source.idle();
  s.renderer.flush();
  s.renderer.snapshot({ x: p.rect.x, y: p.rect.y, width: 1, height: 1 });
  const complete = performance.now() - t0;
  s.onChange = null;
  const st = s.source.stats;
  return { firstMs: first, completeMs: complete, requests: st.requests, delivered: st.delivered, bytes: s.renderer.tileStats().bytes };
}

/** Milliseconds each of `edits` takes to show: the edit, the draw, and a 1-pixel read that waits for the device. */
function editBench(edits: LayerEdit[], panelId: string): { ms: number[]; requests: number; uploads: number } {
  const s = live();
  const p = s.panels.get(panelId);
  if (p === undefined) throw new Error(`no panel ${panelId}`);
  const r0 = s.source.stats.requests;
  const u0 = (s.renderer.stats as unknown as Record<string, number>).tileUploads ?? 0;
  const ms: number[] = [];
  for (const e of edits) {
    const t0 = performance.now();
    s.layer = applyEdit(s.layer, e);
    refresh(s);
    s.renderer.flush();
    s.renderer.snapshot({ x: p.rect.x, y: p.rect.y, width: 1, height: 1 });
    ms.push(performance.now() - t0);
  }
  return { ms, requests: s.source.stats.requests - r0, uploads: ((s.renderer.stats as unknown as Record<string, number>).tileUploads ?? 0) - u0 };
}

/** The cost of drawing the panel: `frames` draws with the camera moved a hair each time, each ending with a 1-pixel read. */
function drawBench(frames: number, panelId: string): number[] {
  const s = live();
  const p = s.panels.get(panelId);
  if (p === undefined) throw new Error(`no panel ${panelId}`);
  const base = p.view;
  const out: number[] = [];
  for (let i = 0; i < frames; i++) {
    p.view = { ...base, center: [base.center[0] + 0.01 * (i % 7), base.center[1]] };
    const t0 = performance.now();
    refresh(s);
    s.renderer.flush();
    s.renderer.snapshot({ x: p.rect.x, y: p.rect.y, width: 1, height: 1 });
    out.push(performance.now() - t0);
  }
  p.view = base;
  return out;
}

const api = {
  open,
  firstView,
  editBench,
  drawBench,
  close,
  counters,
  snapshot,
  domPixels,
  settle,
  exportPanel,
  tour,
  held,
  /** Sets the view of panels (by id) and tells the source. */
  view(views: Record<string, ViewSpec>): void {
    const s = live();
    for (const [id, v] of Object.entries(views)) {
      const p = s.panels.get(id);
      if (p === undefined) throw new Error(`no panel ${id}`);
      p.view = v;
    }
    refresh(s);
  },
  /** Changes the layer (a channel's colour, window, colour scale or visibility, the split line, the plane); the source is told. */
  edit(e: LayerEdit): void {
    const s = live();
    s.layer = applyEdit(s.layer, e);
    refresh(s);
  },
  /** The frame the renderer draws (what its scheduler would do on the next animation frame). */
  flush: (): number => live().renderer.flush(),
  /** Everything the store was asked, in order. */
  requests: (): StoreRequest[] => live().requests,
  /** Takes the data set away the way a page does on a switch: the data set closes (its requests are cancelled), the source lets go of its tiles. */
  switchAway(): void {
    const s = live();
    s.dataset.close();
    s.source.dispose();
  },
  /** The failures of the source, not retried. */
  errors: (): Array<[string, string]> => [...live().source.errors],
  retry: (): number => live().source.retry(),
  /** Samples of one tile channel as the source can give them back (VIV-14's read-out). */
  async decoded(key: { level: number; x: number; y: number; channel: number }): Promise<{ width: number; height: number; first: number } | null> {
    const s = live();
    const d = await s.source.decoded({ ...key, z: s.layer.plane.z, t: s.layer.plane.t });
    return d === null ? null : { width: d.width, height: d.height, first: d.data[0] as number };
  },
  layer: (): TileLayer => live().layer,
};

declare global {
  interface Window {
    viv: typeof api;
  }
}
window.viv = api;
