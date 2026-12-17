// VIV-13e: the tile scheduler. A fake store (every request waits until the test answers it) and a fake renderer stand
// in for the real ones; one test at the end puts the real store, with its workers, in front of a small HTTP server.
import { readFileSync } from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { visibleTiles } from "@cnx/derive";
import { Dataset } from "@cnx/dataset";
import { ProtocolError } from "@cnx/protocol";
import { MAX_INFLIGHT, MAX_TILES_PER_DRAW } from "@cnx/render";
import type { DecodedTile, TileKey } from "@cnx/render";
import { createStore } from "@cnx/store";
import type { Store, StoreRequest, TileSpec } from "@cnx/store";
import { TileGate } from "../src/pages/spatial/tilegate";
import { TileSource, TileSourceError } from "../src/pages/spatial/tilesource";
import type { TilePanelView, TileUpdate, TiledPicture } from "../src/pages/spatial/tilesource";
import { nodeWorkerFactory } from "./helpers/store-harness";
import { responseBody } from "./helpers/tile-encoders";

const FP = `cnx1-${"a".repeat(32)}`;
const PREFIX = "http://host/cnx-data";
const IDENTITY = [1, 0, 0, 1, 0, 0] as const;

// ---- fixtures ----------------------------------------------------------------------------------------------------------

const level = (w: number, h: number, tile: number) => ({ width: w, height: h, tile_w: tile, tile_h: tile, compression: 1 as const, predictor: 1 as const, photometric: 1, strips: 1, strip_h: tile });

/** 1,024 x 1,024 in three levels of 64-pixel tiles: 16 x 16, 8 x 8 and 4 x 4 tiles. */
function picture(over: Partial<TiledPicture> = {}, channels = 4, size = 1024): TiledPicture {
  return {
    id: "i001",
    label: "picture",
    kind: "tiled",
    affine: [1, 0, 0, 1, 0, 0],
    source: { format: "ome-tiff", res: null, url: null, link: null },
    width: size,
    height: size,
    dtype: "u16",
    samples: 1,
    rgb: false,
    byte_order: "little",
    size_z: 1,
    size_t: 1,
    physical_size: null,
    channels: Array.from({ length: channels }, (_, i) => ({ name: `c${i}`, color: "#ffffff", visible: true, min: 0, max: 65535, colormap: null })) as TiledPicture["channels"],
    levels: [level(size, size, 64), level(size / 2, size / 2, 64), level(size / 4, size / 4, 64)] as TiledPicture["levels"],
    region: null,
    index: null,
    roi: null,
    ...over,
  };
}

const camera = (over: Partial<TilePanelView["camera"]> = {}): TilePanelView["camera"] => ({ kind: "2d", cx: 512, cy: 512, zoom: 1.05, rotation_degrees: 0, flip_x: false, flip_y: false, ...over });
const view = (over: Partial<TilePanelView> = {}): TilePanelView => ({ rect: { width: 1024, height: 1024 }, camera: camera(), bounds: [[0, 1024], [0, 1024]], yDown: true, dpr: 1, ...over });
/** The corner of the picture, zoomed in: a few tiles of level 0. */
const corner = (): TilePanelView => view({ camera: camera({ cx: 100, cy: 100, zoom: 4.2 }) });

const channelsOf = (n: number, shown: readonly number[] = [...Array(n).keys()]) => Array.from({ length: n }, (_, index) => ({ index, visible: shown.includes(index) }));
const update = (over: Partial<TileUpdate> = {}): TileUpdate => ({ matrix: IDENTITY, panels: [view()], channels: channelsOf(4), plane: { z: 0, t: 0 }, ...over });

const tileOf = (c: number): DecodedTile => ({ width: 2, height: 2, samples: 1, data: new Uint16Array([c + 1, c + 1, c + 1, c + 1]) });
const nameOf = (k: TileKey): string => `${k.level}|${k.x}|${k.y}|${k.z}|${k.t}|${k.channel}`;
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

// ---- fakes -------------------------------------------------------------------------------------------------------------

interface Call {
  url: string;
  spec: TileSpec;
  signal: AbortSignal | undefined;
  settled: boolean;
  aborted: boolean;
  answer(tiles?: (DecodedTile | null)[]): void;
  fail(e: Error): void;
}

const query = (c: Call): URLSearchParams => new URLSearchParams(c.url.split("?")[1]);
const channelsAsked = (c: Call): number[] => (query(c).get("c") ?? "").split(",").map(Number);
const levelOf = (c: Call): number => Number(query(c).get("l"));

class FakeStore {
  readonly calls: Call[] = [];
  maxInflight = 0;
  /** Answers by address, as the real store's cache has them. */
  private readonly kept = new Map<string, unknown>();
  constructor(private readonly ignoreAbort = false) {}

  inflight(): Call[] {
    return this.calls.filter((c) => !c.settled);
  }

  get: Store["get"] = ((task: { kind: string; url: string; spec: TileSpec }, options?: { signal?: AbortSignal }) => {
    const cached = this.kept.get(task.url);
    if (cached !== undefined) return Promise.resolve(cached);
    return new Promise((resolve, reject) => {
      const call: Call = {
        url: task.url,
        spec: task.spec,
        signal: options?.signal,
        settled: false,
        aborted: false,
        answer: (tiles) => {
          if (call.settled) return;
          call.settled = true;
          const out = tiles ?? channelsAsked(call).map(tileOf);
          this.kept.set(task.url, out);
          resolve(out as never);
        },
        fail: (e) => {
          if (call.settled) return;
          call.settled = true;
          reject(e);
        },
      };
      options?.signal?.addEventListener("abort", () => {
        call.aborted = true;
        if (this.ignoreAbort || call.settled) return;
        call.settled = true;
        reject(new DOMException("cancelled", "AbortError"));
      });
      this.calls.push(call);
      this.maxInflight = Math.max(this.maxInflight, this.inflight().length);
    });
  }) as Store["get"];
}

class FakeRenderer {
  readonly held = new Set<string>();
  readonly puts: { key: TileKey; tile: DecodedTile | null }[] = [];
  readonly dropped: string[] = [];
  /** Tiles it lets go of right after it takes them, once each (a cache that has no room for them all). */
  readonly lose = new Set<string>();
  /** A renderer that has dropped everything it was given. */
  constructor(private readonly forgetful = false) {}
  putTile = (_image: string, key: TileKey, tile: DecodedTile | null): void => {
    this.puts.push({ key, tile });
    this.held.add(nameOf(key));
    if (this.lose.delete(nameOf(key))) this.held.delete(nameOf(key));
  };
  hasTile = (_image: string, key: TileKey): boolean => !this.forgetful && this.held.has(nameOf(key));
  dropTiles = (image: string): void => {
    this.dropped.push(image);
    this.held.clear();
  };
}

const datasets: Dataset[] = [];
afterEach(() => {
  for (const d of datasets.splice(0)) d.close();
});

function rig(opts: { image?: TiledPicture; batch?: boolean; gate?: TileGate; ignoreAbort?: boolean; forgetful?: boolean; store?: Pick<Store, "get"> } = {}) {
  const store = new FakeStore(opts.ignoreAbort ?? false);
  const renderer = new FakeRenderer(opts.forgetful ?? false);
  const ds = new Dataset({ key: "d", label: "d", fingerprint: FP, base_url: `${PREFIX}/${FP}` }, {} as Store);
  datasets.push(ds);
  let changed = 0;
  const source = new TileSource({
    dataset: ds,
    store: opts.store ?? store,
    section: "s001",
    image: opts.image ?? picture(),
    id: "pic",
    renderer,
    changed: () => changed++,
    ...(opts.gate === undefined ? {} : { gate: opts.gate }),
    ...(opts.batch === undefined ? {} : { batch: opts.batch }),
  });
  return { store, renderer, ds, source, changes: () => changed };
}

/** Answers every request in the order they were sent, until nothing waits or is on its way. */
async function drain(r: ReturnType<typeof rig>): Promise<void> {
  for (let guard = 0; guard < 5000; guard++) {
    const now = r.store.inflight();
    if (now.length === 0) {
      await tick();
      if (r.store.inflight().length === 0) return;
      continue;
    }
    for (const c of now) c.answer();
    await tick();
  }
  throw new Error("the requests did not end");
}

/** Answers the requests of the coarsest level (all 16 tiles); what is on its way afterwards is of level 0. */
async function answerCoarse(r: ReturnType<typeof rig>): Promise<void> {
  while (r.store.calls.filter((c) => levelOf(c) === 2 && c.settled).length < 16) {
    for (const c of r.store.inflight()) if (levelOf(c) === 2) c.answer();
    await tick();
  }
}

// ---- tests -------------------------------------------------------------------------------------------------------------

describe("the requests in flight", () => {
  it("never go over the limit with 272 tiles wanted at once", async () => {
    const r = rig();
    r.source.update(update({ channels: channelsOf(4, [0]) }));
    expect(r.store.calls.length).toBe(MAX_INFLIGHT);
    await drain(r);
    await r.source.idle();
    // 16 coarse tiles and 256 of level 0, one channel
    expect(r.renderer.puts.length).toBe(272);
    expect(r.store.maxInflight).toBeLessThanOrEqual(MAX_INFLIGHT);
    expect(r.source.gate.peak).toBe(MAX_INFLIGHT);
    expect(r.source.stats.inflightMax).toBe(MAX_INFLIGHT);
    expect(r.source.stats.requests).toBe(272);
    expect(r.source.gate.inflight).toBe(0);
  });

  it("are shared by every source that is given the same gate", async () => {
    const gate = new TileGate();
    const a = rig({ gate });
    const b = rig({ gate });
    a.source.update(update({ channels: channelsOf(4, [0]) }));
    b.source.update(update({ channels: channelsOf(4, [0]) }));
    expect(a.store.calls.length + b.store.calls.length).toBe(MAX_INFLIGHT);
    for (let i = 0; i < 40; i++) {
      for (const c of [...a.store.inflight(), ...b.store.inflight()]) c.answer();
      await tick();
      expect(a.store.inflight().length + b.store.inflight().length).toBeLessThanOrEqual(MAX_INFLIGHT);
    }
    expect(gate.peak).toBe(MAX_INFLIGHT);
  });

  it("go coarsest level first, then the middle of the view outwards", async () => {
    const r = rig();
    r.source.update(update({ channels: channelsOf(4, [0]) }));
    await drain(r);
    const levels = r.store.calls.map(levelOf);
    expect(levels.slice(0, 16)).toEqual(Array(16).fill(2));
    expect(levels.slice(16)).toEqual(Array(256).fill(0));
    const first = query(r.store.calls[16] as Call);
    expect([7, 8]).toContain(Number(first.get("x")));
    expect([7, 8]).toContain(Number(first.get("y")));
    // the last to be asked for is a corner
    const last = query(r.store.calls[271] as Call);
    expect([0, 15]).toContain(Number(last.get("x")));
    expect([0, 15]).toContain(Number(last.get("y")));
  });
});

describe("cancelling", () => {
  it("takes back what the view no longer needs: the waiting ones are never sent, the ones on their way are aborted", async () => {
    const r = rig();
    r.source.update(update({ channels: channelsOf(4, [0]) }));
    await answerCoarse(r);
    const onTheWay = r.store.inflight();
    expect(onTheWay.length).toBe(MAX_INFLIGHT);
    expect(onTheWay.every((c) => levelOf(c) === 0)).toBe(true);
    const sentBefore = r.store.calls.length;

    const now = visibleTiles({ matrix: IDENTITY, levels: [{ width: 1024, height: 1024, tileW: 64, tileH: 64 }, { width: 512, height: 512, tileW: 64, tileH: 64 }, { width: 256, height: 256, tileW: 64, tileH: 64 }], camera: corner().camera, bounds: corner().bounds, rect: corner().rect, yDown: true, dpr: 1, maxTiles: MAX_TILES_PER_DRAW });
    expect(now.level).toBe(0);
    const wanted = new Set(now.tiles.map((t) => `${t.x}|${t.y}`));
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));

    for (const c of onTheWay) {
      const q = query(c);
      expect(c.aborted).toBe(!wanted.has(`${q.get("x")}|${q.get("y")}`));
    }
    expect(onTheWay.some((c) => c.aborted)).toBe(true);
    // 256 fine tiles were wanted, the corner needs `wanted.size`; the rest were cancelled, sent or not
    expect(r.source.stats.cancelled).toBe(256 - wanted.size);
    expect(r.source.stats.cancelled).toBeGreaterThan(onTheWay.length);
    await drain(r);
    // nothing outside the corner was sent after the move
    for (const c of r.store.calls.slice(sentBefore)) expect(wanted.has(`${query(c).get("x")}|${query(c).get("y")}`)).toBe(true);
    for (const t of now.tiles) expect(r.renderer.held.has(`0|${t.x}|${t.y}|0|0|0`)).toBe(true);
    expect(r.store.maxInflight).toBeLessThanOrEqual(MAX_INFLIGHT);
  });

  it("ends with the data set: nothing waits, nothing is on its way, nothing is rejected unhandled", async () => {
    const lost: unknown[] = [];
    const on = (e: unknown): void => void lost.push(e);
    process.on("unhandledRejection", on);
    try {
      const r = rig();
      r.source.update(update());
      const sent = r.store.calls.length;
      expect(r.store.inflight().length).toBe(MAX_INFLIGHT);
      r.ds.close();
      expect(r.store.inflight().length).toBe(0);
      expect(r.store.calls.every((c) => c.aborted)).toBe(true);
      await r.source.idle();
      await tick();
      expect(r.source.gate.queued).toBe(0);
      expect(r.source.gate.inflight).toBe(0);
      r.source.update(update());
      await tick();
      expect(r.store.calls.length).toBe(sent);
      await tick();
      expect(lost).toEqual([]);
    } finally {
      process.off("unhandledRejection", on);
    }
  });

  it("is harmless when a response comes late: the tile is put under its own name", async () => {
    const r = rig({ ignoreAbort: true });
    r.source.update(update({ channels: channelsOf(4, [0]) }));
    await answerCoarse(r);
    const fine = r.store.inflight();
    expect(fine.length).toBe(MAX_INFLIGHT);
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    const stale = fine.find((c) => c.aborted);
    expect(stale).toBeDefined();
    const q = query(stale as Call);
    (stale as Call).answer();
    await tick();
    expect(r.renderer.held.has(`0|${q.get("x")}|${q.get("y")}|0|0|0`)).toBe(true);
  });

  it("puts nothing after dispose, and takes the picture's tiles out of the renderer", async () => {
    const r = rig({ ignoreAbort: true });
    r.source.update(update({ channels: channelsOf(4, [0]) }));
    const before = r.renderer.puts.length;
    r.source.dispose();
    for (const c of r.store.calls) c.answer();
    await tick();
    expect(r.renderer.puts.length).toBe(before);
    expect(r.renderer.dropped).toEqual(["pic"]);
    await r.source.idle();
  });
});

describe("what is asked for", () => {
  it("is asked for once however often the view is told", async () => {
    const r = rig();
    r.source.update(update());
    const sent = r.store.calls.map((c) => c.url);
    r.source.update(update());
    r.source.update(update());
    expect(r.store.calls.map((c) => c.url)).toEqual(sent);
    await drain(r);
    const total = r.store.calls.length;
    expect(new Set(r.store.calls.map((c) => c.url)).size).toBe(total);
    r.source.update(update());
    await tick();
    expect(r.store.calls.length).toBe(total);
  });

  it("asks only for the new channel when one is opened, and for nothing when it is closed and opened again", async () => {
    const r = rig();
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    await drain(r);
    const first = r.store.calls.length;
    expect(r.store.calls.every((c) => channelsAsked(c).join() === "0")).toBe(true);
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0, 2]) }));
    await drain(r);
    const added = r.store.calls.slice(first);
    expect(added.length).toBe(first);
    expect(added.every((c) => channelsAsked(c).join() === "2")).toBe(true);
    const total = r.store.calls.length;
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0, 2]) }));
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [2]) }));
    await tick();
    expect(r.store.calls.length).toBe(total);
  });

  it("does not ask when a window, a colour or a colour scale changes", async () => {
    const r = rig();
    const p = picture();
    const settings = (min: number, max: number, color: string, colormap: "jet" | null) => p.channels.map((c, index) => ({ ...c, index, min, max, color, colormap, side: "both" as const }));
    r.source.update(update({ panels: [corner()], channels: settings(0, 100, "#ff0000", null) }));
    await drain(r);
    const total = r.store.calls.length;
    for (const s of [settings(10, 200, "#ff0000", null), settings(10, 200, "#00ff00", null), settings(10, 200, "#00ff00", "jet")]) {
      r.source.update(update({ panels: [corner()], channels: s }));
      expect(r.store.inflight().length).toBe(0);
    }
    expect(r.store.calls.length).toBe(total);
  });

  it("puts the channels of a tile that were asked for in one request, each under its own channel", async () => {
    const r = rig();
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0, 1, 3]) }));
    await drain(r);
    expect(r.store.calls.every((c) => channelsAsked(c).join() === "0,1,3")).toBe(true);
    const one = r.renderer.puts.filter((p) => p.key.level === 0 && p.key.x === 0 && p.key.y === 0);
    expect(one.map((p) => p.key.channel)).toEqual([0, 1, 3]);
    expect(one.map((p) => p.tile?.data[0])).toEqual([1, 2, 4]);
  });

  it("asks channel by channel when told to", async () => {
    const batched = rig();
    batched.source.update(update({ panels: [corner()], channels: channelsOf(4) }));
    await drain(batched);
    const alone = rig({ batch: false });
    alone.source.update(update({ panels: [corner()], channels: channelsOf(4) }));
    await drain(alone);
    expect(alone.store.calls.length).toBe(batched.store.calls.length * 4);
    expect(alone.store.calls.every((c) => channelsAsked(c).length === 1)).toBe(true);
    expect(alone.renderer.puts.length).toBe(batched.renderer.puts.length);
  });

  it("splits 70 channels over two requests, 64 at most each", async () => {
    const r = rig({ image: picture({}, 70) });
    r.source.update(update({ panels: [view({ rect: { width: 64, height: 64 }, camera: camera({ cx: 32, cy: 32, zoom: 15 }) })], channels: channelsOf(70) }));
    await drain(r);
    const lists = r.store.calls.filter((c) => levelOf(c) === 0).map((c) => channelsAsked(c).length);
    expect(lists.length % 2).toBe(0);
    expect(new Set(lists)).toEqual(new Set([64, 6]));
    expect(r.renderer.held.has("0|0|0|0|0|69")).toBe(true);
  });

  it("does not ask again for a tile the file does not have, even when the renderer has let it go", async () => {
    const r = rig({ forgetful: true });
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    for (let i = 0; i < 40 && (r.store.inflight().length > 0 || r.source.gate.queued > 0); i++) {
      for (const c of r.store.inflight()) c.answer([null]);
      await tick();
    }
    await r.source.idle();
    const total = r.store.calls.length;
    expect(r.source.stats.missing).toBe(total);
    expect(r.renderer.puts.every((p) => p.tile === null)).toBe(true);
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    await tick();
    expect(r.store.calls.length).toBe(total);
  });

  it("puts a tile the renderer has let go again from the store's kept answer, with no new request", async () => {
    const r = rig({ forgetful: true });
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    await drain(r);
    const total = r.store.calls.length;
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    await tick();
    // the fake store keeps its answers as the real one does
    expect(r.store.calls.length).toBe(total);
    expect(r.renderer.puts.length).toBeGreaterThan(total);
  });

  it("looks at the view once more when all is quiet, and fills the hole a tile the renderer let go of left", async () => {
    const r = rig();
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    // the renderer lets go of one tile of the fine level as it arrives, as a cache with room for less than two views does
    r.renderer.lose.add("0|0|0|0|0|0");
    await drain(r);
    await r.source.idle();
    await tick();
    await drain(r);
    expect(r.renderer.puts.filter((p) => nameOf(p.key) === "0|0|0|0|0|0").length).toBe(2);
    expect(r.renderer.held.has("0|0|0|0|0|0")).toBe(true);
  });

  it("looks again only once for one update, so a renderer that holds nothing does not make it ask for ever", async () => {
    const r = rig({ forgetful: true });
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    await drain(r);
    await r.source.idle();
    for (let i = 0; i < 5; i++) await tick();
    const after = r.renderer.puts.length;
    for (let i = 0; i < 20; i++) await tick();
    expect(r.renderer.puts.length).toBe(after);
    // the first pass and the one refill put each tile, no more
    const first = new Set(r.renderer.puts.map((p) => nameOf(p.key))).size;
    expect(after).toBeLessThanOrEqual(first * 2);
  });

  it("leaves a failure in `errors`, does not try again by itself, and `retry()` tries again for the failed ones only", async () => {
    const r = rig();
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    let n = 0;
    for (let i = 0; i < 100 && (r.store.inflight().length > 0 || r.source.gate.queued > 0); i++) {
      for (const c of r.store.inflight()) {
        if (levelOf(c) === 0 && n++ === 1) c.fail(new Error("502"));
        else c.answer();
      }
      await tick();
    }
    await r.source.idle();
    expect(r.source.errors.size).toBe(1);
    const [key, why] = [...r.source.errors][0] as [string, string];
    expect(why).toMatch(/502/);
    expect(r.source.stats.errors).toBe(1);
    const total = r.store.calls.length;
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    await tick();
    expect(r.store.calls.length).toBe(total);
    expect(r.source.retry()).toBe(1);
    expect(r.source.errors.size).toBe(0);
    expect(r.store.calls.length).toBe(total + 1);
    const [level, x, y] = key.split("|");
    const again = query(r.store.calls[total] as Call);
    expect([again.get("l"), again.get("x"), again.get("y")]).toEqual([level, x, y]);
    await drain(r);
    expect(r.renderer.held.has(key)).toBe(true);
    expect(r.source.errors.size).toBe(0);
  });

  it("builds the request from the manifest: the compression and sizes of the level, the row of the tile", async () => {
    const image = picture({ dtype: "u16", byte_order: "big" });
    image.levels[0].compression = 8;
    image.levels[0].predictor = 2;
    const r = rig({ image });
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    await answerCoarse(r);
    const call = r.store.inflight().find((c) => levelOf(c) === 0) as Call;
    expect(call.spec).toEqual({ dtype: "u16", samples: 1, byteOrder: "big", compression: 8, predictor: 2, strips: 1, stripHeight: 64, tileWidth: 64, tileHeight: 64, levelWidth: 1024, levelHeight: 1024, row: Number(query(call).get("y")) });
  });
});

describe("the address", () => {
  const list = path.resolve(import.meta.dirname, "..", "..", "tests", "protocol-samples", "tile", "samples.json");
  const samples = JSON.parse(readFileSync(list, "utf8")).cases as { name: string; query: string }[];

  it("is the same, letter for letter, as the query of every sample of the protocol", () => {
    const { ds } = rig();
    expect(samples.length).toBeGreaterThanOrEqual(5);
    for (const s of samples) {
      const q = new URLSearchParams(s.query);
      const get = (k: string): number | undefined => (q.has(k) ? Number(q.get(k)) : undefined);
      const url = ds.tileUrl("s001", "i001", { level: get("l") as number, x: get("x") as number, y: get("y") as number, channels: (q.get("c") ?? "").split(",").map(Number), ...(get("z") === undefined ? {} : { z: get("z") as number }), ...(get("t") === undefined ? {} : { t: get("t") as number }) });
      expect(url, s.name).toBe(`${PREFIX}/tile/${FP}/s001/i001?${s.query}`);
    }
  });

  it("has z and t, in that place, only when the picture has the axis", async () => {
    const both = rig({ image: picture({ size_z: 3, size_t: 2 }) });
    both.source.update(update({ panels: [corner()], channels: channelsOf(4, [1]), plane: { z: 2, t: 1 } }));
    expect(both.store.calls[0]?.url).toMatch(/\?l=\d+&x=\d+&y=\d+&c=1&z=2&t=1$/);
    const onlyZ = rig({ image: picture({ size_z: 3 }) });
    onlyZ.source.update(update({ panels: [corner()], channels: channelsOf(4, [0, 1]), plane: { z: 1, t: 0 } }));
    expect(onlyZ.store.calls[0]?.url).toMatch(/\?l=\d+&x=\d+&y=\d+&c=0,1&z=1$/);
    const none = rig();
    none.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]) }));
    expect(none.store.calls[0]?.url).toMatch(/\?l=\d+&x=\d+&y=\d+&c=0$/);
    await drain(both);
    expect(both.renderer.puts[0]?.key).toMatchObject({ z: 2, t: 1 });
  });

  it("asks for a plane again when the plane changes, and cancels the old plane's requests", async () => {
    const r = rig({ image: picture({ size_z: 3 }) });
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]), plane: { z: 0, t: 0 } }));
    const old = r.store.inflight();
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0]), plane: { z: 1, t: 0 } }));
    expect(old.every((c) => c.aborted)).toBe(true);
    expect(r.store.inflight().every((c) => query(c).get("z") === "1")).toBe(true);
  });

  it("uses the current session prefix for a static tile including Z, T and channel", () => {
    const base = `${PREFIX}/${FP}`;
    const ds = new Dataset({ key: "d", label: "d", fingerprint: FP, base_url: base, static_tiles: ["s001/i001"] }, {} as Store);
    const q = { level: 2, x: 4, y: 1, z: 3, t: 5, channels: [7] };
    expect(ds.tileUrl("s001", "i001", q)).toBe(`${PREFIX}/cnx-tiles-v1/${FP}/s001/i001/2-3-5/4-1-7.bin`);
    expect(ds.tileUrl("s001", "other", q)).toContain("/tile/");
  });

  it("is refused when the data set's address does not end with its fingerprint", () => {
    const ds = new Dataset({ key: "d", label: "d", fingerprint: FP, base_url: `${PREFIX}/other` }, {} as Store);
    expect(() => ds.tileUrl("s001", "i001", { level: 0, x: 0, y: 0, channels: [0] })).toThrow(ProtocolError);
  });
});

describe("what is refused", () => {
  it("a plane or a channel the picture does not have", () => {
    const r = rig({ image: picture({ size_z: 3 }) });
    expect(() => r.source.update(update({ plane: { z: 3, t: 0 } }))).toThrow(TileSourceError);
    expect(() => r.source.update(update({ plane: { z: 0, t: 1 } }))).toThrow(/plane t/);
    expect(() => r.source.update(update({ channels: channelsOf(5) }))).toThrow(/channel 4/);
    expect(r.store.calls.length).toBe(0);
  });
});

describe("the samples of a tile", () => {
  it("come back from the store's kept answer, the same task, and null where the file has none", async () => {
    const r = rig();
    r.source.update(update({ panels: [corner()], channels: channelsOf(4, [0, 2]) }));
    await answerCoarse(r);
    r.store.inflight().find((c) => levelOf(c) === 0)?.answer([tileOf(0), null]);
    await drain(r);
    const q = query(r.store.calls.find((c) => levelOf(c) === 0) as Call);
    const key: TileKey = { level: 0, x: Number(q.get("x")), y: Number(q.get("y")), z: 0, t: 0, channel: 0 };
    const sent = r.store.calls.length;
    expect((await r.source.decoded(key))?.data[0]).toBe(1);
    expect(await r.source.decoded({ ...key, channel: 2 })).toBeNull();
    expect(r.store.calls.length).toBe(sent);
    await expect(r.source.decoded({ ...key, level: 1, x: 7 })).rejects.toThrow(TileSourceError);
  });
});

describe("the real store and its workers", () => {
  it("brings the samples of four channels from a server, and cancels what the view left", async () => {
    const asked: string[] = [];
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? "/", "http://x");
      asked.push(url.search);
      const channels = (url.searchParams.get("c") ?? "").split(",").map(Number);
      const l = Number(url.searchParams.get("l"));
      const x = Number(url.searchParams.get("x"));
      const y = Number(url.searchParams.get("y"));
      const chunks = channels.map((c) => new Uint8Array(new Uint16Array(256).fill(c * 1000 + l * 100 + x * 10 + y).buffer));
      const body = responseBody(chunks);
      setTimeout(() => res.end(body), l === 0 ? 400 : 0);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const factory = await nodeWorkerFactory();
    const seen: StoreRequest[] = [];
    const store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024, onRequest: (q) => seen.push(q) });
    const ds = new Dataset({ key: "d", label: "d", fingerprint: FP, base_url: `${origin}/cnx-data/${FP}` }, store);
    const renderer = new FakeRenderer();
    const image = picture({}, 4, 64);
    for (const l of image.levels) Object.assign(l, { tile_w: 16, tile_h: 16, strip_h: 16 });
    const source = new TileSource({ dataset: ds, store, section: "s001", image, id: "pic", renderer, changed: () => undefined });
    try {
      const small = (cx: number, cy: number, zoom: number): TilePanelView => view({ rect: { width: 64, height: 64 }, bounds: [[0, 64], [0, 64]], camera: camera({ cx, cy, zoom }) });
      const t0 = performance.now();
      source.update(update({ panels: [small(32, 32, 1.1)] }));
      // the coarsest level (one tile, four channels) is sent first; the server holds the fine tiles back
      const coarseTiles = () => renderer.puts.filter((p) => p.key.level === 2);
      while (coarseTiles().length < 4) await tick();
      const firstTile = performance.now() - t0;
      console.log(`VIV-13e: first tile of 4 channels from the real store: ${firstTile.toFixed(1)} ms (loaded machine, not a measurement)`);
      const coarse = coarseTiles();
      expect(coarse.map((p) => p.key.channel)).toEqual([0, 1, 2, 3]);
      expect(coarse.map((p) => p.tile?.data[0])).toEqual([200, 1200, 2200, 3200]);
      expect(asked).toContain("?l=2&x=0&y=0&c=0,1,2,3");
      // move to a corner while level 0 is on its way
      source.update(update({ panels: [small(8, 8, 8)] }));
      await source.idle();
      expect(source.stats.cancelled).toBeGreaterThan(0);
      expect(seen.some((q) => !q.ok && /AbortError|cancel/i.test(q.error ?? ""))).toBe(true);
      const held = renderer.puts.filter((p) => p.key.level === 0);
      expect(held.length).toBeGreaterThan(0);
      expect(held.every((p) => p.tile?.data[0] === p.key.channel * 1000 + p.key.x * 10 + p.key.y)).toBe(true);
    } finally {
      source.dispose();
      ds.close();
      store.close();
      factory.cleanup();
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }, 30_000);
});
