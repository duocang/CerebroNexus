// The tile scheduler of one tiled picture (VIV-13e, spec 8.3 and 8.5, docs/rebuild/tile-service.md): from what the
// panels show to the tiles that are needed, to requests, to samples handed to the renderer.
//
//   update({ matrix, panels, channels, plane })
//     -> `derive`'s `visibleTiles` for each panel (the coarsest level first, then the tiles of the chosen level from
//        the middle outwards)
//     -> for each visible channel of each tile that the renderer does not hold: a request to the store
//     -> `renderer.putTile` for each channel of the answer
//
// Nothing is asked for twice: a tile the renderer holds, one that is on its way, one the file does not have (`null`)
// and one that failed are skipped. A tile that is no longer wanted is cancelled, whether it waits or is on its way
// (the store tells its worker). A response that arrives late is harmless, it is only a tile under its own name: there
// is no number to compare. The channels a tile is missing go in one request (`c=0,2,3`); with `batch: false` each
// channel asks alone. Changing a channel's window, colour or colour scale never reaches this file: `update` only looks
// at which channels are shown.
//
// The renderer keeps no copy of the samples (VIV-13 open question 9): `decoded(key)` asks the store for the answer
// again, which is its cached one while it is kept.
import { visibleTiles } from "@cnx/derive";
import type { TileLevel, TileRef } from "@cnx/derive";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import { MAX_TILES_PER_DRAW } from "@cnx/render";
import type { DecodedTile, Renderer, TileChannel, TileKey, TileLayer } from "@cnx/render";
import type { Bounds, Camera2D, Size } from "@cnx/state";
import type { Store, TileSpec } from "@cnx/store";
import { TileGate } from "./tilegate";
import type { GateJob } from "./tilegate";

type SectionImage = NonNullable<Manifest["spatial"]>["sections"][number]["images"][number];
/** A `tiled` picture of a section, as the manifest lists it. */
export type TiledPicture = Extract<SectionImage, { kind: "tiled" }>;
export const isTiledImage = (i: SectionImage): i is TiledPicture => i.kind === "tiled";

/** The most channels one tile request may name (docs/rebuild/tile-service.md, section 1). */
export const MAX_CHANNELS_PER_REQUEST = 64;
/** Answers the source remembers the address of, for `decoded`. */
const SERVED_MAX = 16384;
/** Where the tiles of the chosen level begin in the priority; the coarsest level's tiles all come before. */
const FINE = 1e6;

export class TileSourceError extends Error {
  override name = "TileSourceError";
}

export interface TileSourceOptions {
  dataset: Pick<Dataset, "tileUrl" | "signal"> & Partial<Pick<Dataset, "staticTiles">>;
  store: Pick<Store, "get">;
  /** The id of the section the picture is in (the tile address names it). */
  section: string;
  image: TiledPicture;
  /** The name the renderer knows the picture by: the `TileLayer.id`. */
  id: string;
  renderer: Pick<Renderer, "putTile" | "hasTile" | "dropTiles">;
  /** Called when tiles arrived or a request failed, so that the page draws again. */
  changed: () => void;
  /** The limit of requests in flight, shared by the whole page; one of its own when not given. */
  gate?: TileGate;
  /** One request for the channels a tile is missing (the default), or one request for each channel. */
  batch?: boolean;
}

/** What one panel shows of the picture. */
export interface TilePanelView {
  /** Only the size counts. */
  rect: Size;
  camera: Camera2D;
  bounds: Bounds;
  yDown: boolean;
  dpr: number;
}

export interface TileUpdate {
  /** Pixel of level 0 to the section's coordinates, the user's alignment included (`TileLayer.matrix`). */
  matrix: TileLayer["matrix"];
  panels: readonly TilePanelView[];
  /** The picture's channels: those with `visible` are the ones asked for. */
  channels: readonly Pick<TileChannel, "index" | "visible">[];
  plane: { z: number; t: number };
}

export interface TileSourceStats {
  /** Requests sent to the store. */
  requests: number;
  /** Requests taken back, those that had not been sent and those that had. */
  cancelled: number;
  /** The most of this source's requests that were on their way at once. */
  inflightMax: number;
  /** Tiles the renderer was given, and of them those the file does not have. */
  delivered: number;
  missing: number;
  /** Tile and channel pairs that failed and have not been retried. */
  errors: number;
}

/** A request: one tile, one or more of its channels. It is the job of the gate. */
interface Job extends GateJob {
  ref: TileRef;
  z: number;
  t: number;
  channels: number[];
  url: string;
  spec: TileSpec;
  ctl: AbortController;
  /** Whether the last `update` still wants one of its channels. */
  live: boolean;
  /** It was taken back, or it ended: nobody looks it up any more. */
  released: boolean;
  /** It was counted out of `pending`. */
  settled: boolean;
}

const planeOf = (n: number): number => (n > 1 ? 1 : 0);

export class TileSource {
  readonly gate: TileGate;
  private readonly levels: TileLevel[];
  private readonly batch: boolean;
  /** Tile and channel pairs that are on their way or wait in the gate, and the request that has them. */
  private readonly covered = new Map<string, Job>();
  private readonly jobs = new Set<Job>();
  /** Pairs the file has no tile for. */
  private readonly absent = new Set<string>();
  private readonly failed = new Map<string, string>();
  private readonly served = new Map<string, { url: string; spec: TileSpec; at: number }>();
  private readonly idlers: (() => void)[] = [];
  private pending = 0;
  private running = 0;
  private closed = false;
  private last: TileUpdate | undefined;
  /** The refill after idle was done for the last `update`: one is enough, a renderer that cannot hold the view must not make this loop. */
  private refilled = false;
  private readonly count: TileSourceStats = { requests: 0, cancelled: 0, inflightMax: 0, delivered: 0, missing: 0, errors: 0 };

  constructor(private readonly opt: TileSourceOptions) {
    this.gate = opt.gate ?? new TileGate();
    this.batch = !opt.dataset.staticTiles?.(opt.section, opt.image.id) && (opt.batch ?? true);
    this.levels = opt.image.levels.map((l) => ({ width: l.width, height: l.height, tileW: l.tile_w, tileH: l.tile_h }));
    // an aborted data set takes every request back; what the store holds stays there
    opt.dataset.signal.addEventListener("abort", () => this.cancelAll(), { once: true });
  }

  get stats(): Readonly<TileSourceStats> {
    return { ...this.count, errors: this.failed.size };
  }

  /** The failures not yet retried, by tile and channel (`level|x|y|z|t|channel`), with the reason. */
  get errors(): ReadonlyMap<string, string> {
    return this.failed;
  }

  /**
   * Says what is shown now: the requests that are still wanted stay, the others are cancelled, the missing tiles of
   * the shown channels are asked for. Cheap when nothing changed. Call it when the view changes (a camera, a panel's
   * size, the placement, the plane, which channels are shown), not when a tile arrives.
   */
  update(input: TileUpdate): void {
    this.refilled = false;
    this.fill(input);
  }

  /** What `update` does; also what the one refill after idle does (see `settle`). */
  private fill(input: TileUpdate): void {
    if (this.closed || this.opt.dataset.signal.aborted) return;
    this.last = input;
    const { z, t } = this.checkPlane(input.plane);
    const shown = this.shownChannels(input.channels);
    const wanted = this.wantedTiles(input);
    for (const j of this.jobs) {
      j.live = false;
      j.priority = Infinity;
    }
    const need = new Map<string, { ref: TileRef; priority: number; channels: number[] }>();
    for (const [name, w] of wanted) {
      for (const c of shown) {
        const k = pairKey(w.ref, z, t, c);
        const job = this.covered.get(k);
        if (job !== undefined) {
          job.live = true;
          job.priority = Math.min(job.priority, w.priority);
          continue;
        }
        if (this.absent.has(k) || this.failed.has(k) || this.opt.renderer.hasTile(this.opt.id, { ...w.ref, z, t, channel: c })) continue;
        const entry = need.get(name) ?? { ref: w.ref, priority: w.priority, channels: [] };
        entry.channels.push(c);
        need.set(name, entry);
      }
    }
    for (const j of [...this.jobs]) if (!j.live) this.cancel(j);
    for (const n of need.values()) this.launch(n.ref, z, t, n.channels, n.priority);
  }

  /** Forgets the failures and asks again for what they were about, if it is still shown. Returns how many pairs were forgotten. */
  retry(): number {
    const n = this.failed.size;
    this.failed.clear();
    if (n > 0 && this.last !== undefined) this.update(this.last);
    return n;
  }

  /** Resolves when no request of this source waits or is on its way. */
  idle(): Promise<void> {
    if (this.pending === 0) return Promise.resolve();
    return new Promise((resolve) => this.idlers.push(resolve));
  }

  /**
   * The samples of one channel of one tile this source has asked for, from the store's kept answer (the same task,
   * so the store hands back what it holds; if it has dropped it, the tile is read again). `null` when the file has no
   * tile there. For the automatic contrast, the histogram and the pixel read-out (VIV-14).
   */
  async decoded(key: TileKey): Promise<DecodedTile | null> {
    const k = pairKey(key, key.z, key.t, key.channel);
    if (this.absent.has(k)) return null;
    const seen = this.served.get(k);
    if (seen === undefined) throw new TileSourceError(`${this.opt.id}: tile ${k} has not been loaded by this source`);
    const answer = await this.opt.store.get({ kind: "tile", url: seen.url, spec: seen.spec }, { signal: this.opt.dataset.signal });
    const tile = answer[seen.at];
    if (tile === undefined) throw new TileSourceError(`${this.opt.id}: the answer for tile ${k} has no entry ${seen.at}`);
    return tile;
  }

  /** Cancels everything and takes the picture's tiles out of the renderer. */
  dispose(): void {
    this.closed = true;
    this.cancelAll();
    this.opt.renderer.dropTiles(this.opt.id);
  }

  // ---- what is wanted ------------------------------------------------------------------------------------------------

  private checkPlane(plane: { z: number; t: number }): { z: number; t: number } {
    const { size_z, size_t } = this.opt.image;
    const { z, t } = plane;
    if (!Number.isInteger(z) || z < 0 || z >= size_z) throw new TileSourceError(`${this.opt.id}: plane z ${z} is outside the picture's ${size_z}`);
    if (!Number.isInteger(t) || t < 0 || t >= size_t) throw new TileSourceError(`${this.opt.id}: plane t ${t} is outside the picture's ${size_t}`);
    return { z, t };
  }

  private shownChannels(channels: TileUpdate["channels"]): number[] {
    const n = this.opt.image.channels.length;
    const out = new Set<number>();
    for (const c of channels) {
      if (!Number.isInteger(c.index) || c.index < 0 || c.index >= n) throw new TileSourceError(`${this.opt.id}: channel ${c.index} is outside the picture's ${n}`);
      if (c.visible) out.add(c.index);
    }
    return [...out].sort((a, b) => a - b);
  }

  /** The tiles of every panel, the nearest priority (smaller is sooner) when a panel names a tile twice. */
  private wantedTiles(input: TileUpdate): Map<string, { ref: TileRef; priority: number }> {
    const out = new Map<string, { ref: TileRef; priority: number }>();
    const note = (ref: TileRef, priority: number): void => {
      const name = `${ref.level}|${ref.x}|${ref.y}`;
      const old = out.get(name);
      if (old === undefined) out.set(name, { ref, priority });
      else old.priority = Math.min(old.priority, priority);
    };
    for (const p of input.panels) {
      const v = visibleTiles({ matrix: input.matrix, levels: this.levels, camera: p.camera, bounds: p.bounds, rect: p.rect, yDown: p.yDown, dpr: p.dpr, maxTiles: MAX_TILES_PER_DRAW });
      v.coarse.forEach((ref, i) => note(ref, i));
      v.tiles.forEach((ref, i) => note(ref, FINE + i));
    }
    return out;
  }

  // ---- requests ------------------------------------------------------------------------------------------------------

  private launch(ref: TileRef, z: number, t: number, channels: number[], priority: number): void {
    const { image, section } = this.opt;
    const level = image.levels[ref.level];
    if (level === undefined) throw new TileSourceError(`${this.opt.id}: the picture has no level ${ref.level}`);
    const groups: number[][] = [];
    if (this.batch) for (let i = 0; i < channels.length; i += MAX_CHANNELS_PER_REQUEST) groups.push(channels.slice(i, i + MAX_CHANNELS_PER_REQUEST));
    else for (const c of channels) groups.push([c]);
    const spec: TileSpec = {
      dtype: image.dtype,
      samples: image.samples,
      byteOrder: image.byte_order,
      compression: level.compression,
      predictor: level.predictor,
      strips: level.strips,
      stripHeight: level.strip_h,
      tileWidth: level.tile_w,
      tileHeight: level.tile_h,
      levelWidth: level.width,
      levelHeight: level.height,
      row: ref.y,
    };
    for (const cs of groups) {
      // a picture without a Z or T axis has no z or t in the address
      const url = this.opt.dataset.tileUrl(section, image.id, { level: ref.level, x: ref.x, y: ref.y, channels: cs, ...(planeOf(image.size_z) === 1 ? { z } : {}), ...(planeOf(image.size_t) === 1 ? { t } : {}) });
      const job: Job = {
        priority,
        ref,
        z,
        t,
        channels: cs,
        url,
        spec,
        ctl: new AbortController(),
        live: true,
        released: false,
        settled: false,
        start: () => this.run(job),
      };
      for (const c of cs) this.covered.set(pairKey(ref, z, t, c), job);
      this.jobs.add(job);
      this.pending++;
      this.gate.add(job);
    }
  }

  /** The work of a request that the gate started. Never rejects. */
  private async run(job: Job): Promise<void> {
    this.count.requests++;
    this.running++;
    this.count.inflightMax = Math.max(this.count.inflightMax, this.running);
    try {
      const answer = await this.opt.store.get({ kind: "tile", url: job.url, spec: job.spec }, { signal: job.ctl.signal });
      if (!this.closed) this.deliver(job, answer);
    } catch (e) {
      if (!job.ctl.signal.aborted && !this.closed) this.fail(job, e);
    } finally {
      this.running--;
      this.release(job);
      this.settle(job);
    }
  }

  private deliver(job: Job, answer: readonly (DecodedTile | null)[]): void {
    if (answer.length !== job.channels.length) {
      throw new TileSourceError(`${this.opt.id}: asked for ${job.channels.length} channels of a tile and got ${answer.length}`);
    }
    job.channels.forEach((channel, at) => {
      const tile = answer[at] as DecodedTile | null;
      const key: TileKey = { ...job.ref, z: job.z, t: job.t, channel };
      const k = pairKey(job.ref, job.z, job.t, channel);
      this.served.delete(k);
      this.served.set(k, { url: job.url, spec: job.spec, at });
      if (this.served.size > SERVED_MAX) this.served.delete(this.served.keys().next().value as string);
      if (tile === null) {
        this.absent.add(k);
        this.count.missing++;
      }
      this.opt.renderer.putTile(this.opt.id, key, tile);
      this.count.delivered++;
    });
    this.opt.changed();
  }

  private fail(job: Job, e: unknown): void {
    const message = e instanceof Error ? `${e.name}: ${e.message}` : String(e);
    for (const c of job.channels) this.failed.set(pairKey(job.ref, job.z, job.t, c), message);
    this.opt.changed();
  }

  /** Takes a request back. One that waits never starts; one on its way is told to stop (its promise then rejects). */
  private cancel(job: Job): void {
    this.count.cancelled++;
    job.ctl.abort();
    this.release(job);
    if (this.gate.remove(job)) this.settle(job);
  }

  private cancelAll(): void {
    for (const j of [...this.jobs]) this.cancel(j);
  }

  /** Nobody finds the request in `covered` or `jobs` any more, so a later `update` may ask again. */
  private release(job: Job): void {
    if (job.released) return;
    job.released = true;
    this.jobs.delete(job);
    for (const c of job.channels) {
      const k = pairKey(job.ref, job.z, job.t, c);
      if (this.covered.get(k) === job) this.covered.delete(k);
    }
  }

  private settle(job: Job): void {
    if (job.settled) return;
    job.settled = true;
    this.pending--;
    if (this.pending > 0) return;
    for (const done of this.idlers.splice(0)) done();
    // A tile that arrived may have pushed out one the view still wants (a jump far off with room for less than two views):
    // nothing calls `update` for that, so once all is quiet the view is looked at again, once.
    if (!this.refilled && this.last !== undefined) {
      this.refilled = true;
      queueMicrotask(() => {
        if (this.pending === 0 && this.last !== undefined) this.fill(this.last);
      });
    }
  }
}

/** The name of one channel of one tile. */
function pairKey(ref: TileRef, z: number, t: number, channel: number): string {
  return `${ref.level}|${ref.x}|${ref.y}|${z}|${t}|${channel}`;
}
