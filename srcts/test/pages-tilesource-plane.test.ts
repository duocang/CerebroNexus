// VIV-13g: what the tile scheduler does when the plane (Z, T) changes, when a split line puts channels on two sides, and
// for a small whole-picture panel next to the main one. Same fakes as pages-tilesource.test.ts (a store that answers when
// the test says, a renderer that only remembers what it was given); the draw side of the same promises, with the real
// renderer, is render-tiles-plane.test.ts and render-tiles-split.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { visibleTiles } from "@cnx/derive";
import { Dataset } from "@cnx/dataset";
import type { DecodedTile, TileKey } from "@cnx/render";
import type { Store, TileSpec } from "@cnx/store";
import { TileSource } from "../src/pages/spatial/tilesource";
import type { TilePanelView, TileUpdate, TiledPicture } from "../src/pages/spatial/tilesource";

const FP = `cnx1-${"a".repeat(32)}`;
const IDENTITY = [1, 0, 0, 1, 0, 0] as const;

const level = (w: number, h: number, tile: number) => ({ width: w, height: h, tile_w: tile, tile_h: tile, compression: 1 as const, predictor: 1 as const, photometric: 1, strips: 1, strip_h: tile });

/** 1,024 x 1,024 in three levels of 64-pixel tiles (16 x 16, 8 x 8 and 4 x 4 tiles), with a Z and a T axis as asked. */
function picture(sizeZ: number, sizeT: number, channels = 4): TiledPicture {
  return {
    id: "i001",
    label: "picture",
    kind: "tiled",
    affine: [1, 0, 0, 1, 0, 0],
    source: { format: "ome-tiff", res: null, url: null, link: null },
    width: 1024,
    height: 1024,
    dtype: "u16",
    samples: 1,
    rgb: false,
    byte_order: "little",
    size_z: sizeZ,
    size_t: sizeT,
    physical_size: null,
    channels: Array.from({ length: channels }, (_, i) => ({ name: `c${i}`, color: "#ffffff", visible: true, min: 0, max: 65535, colormap: null })) as TiledPicture["channels"],
    levels: [level(1024, 1024, 64), level(512, 512, 64), level(256, 256, 64)] as TiledPicture["levels"],
    region: null,
    index: null,
    roi: null,
  };
}

const BOUNDS: TilePanelView["bounds"] = [[0, 1024], [0, 1024]];
const camera = (over: Partial<TilePanelView["camera"]> = {}): TilePanelView["camera"] => ({ kind: "2d", cx: 512, cy: 512, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false, ...over });
/** The corner, zoomed in: a handful of tiles of level 0. */
const corner = (): TilePanelView => ({ rect: { width: 1024, height: 1024 }, camera: camera({ cx: 100, cy: 100, zoom: 4.2 }), bounds: BOUNDS, yDown: true, dpr: 1 });
/** The whole picture in a small panel (the overview): fitted. */
const small = (): TilePanelView => ({ rect: { width: 160, height: 120 }, camera: camera(), bounds: BOUNDS, yDown: true, dpr: 1 });

const channelsOf = (n: number, shown: readonly number[]) => Array.from({ length: n }, (_, index) => ({ index, visible: shown.includes(index) }));
const update = (over: Partial<TileUpdate> = {}): TileUpdate => ({ matrix: IDENTITY, panels: [corner()], channels: channelsOf(4, [0, 1]), plane: { z: 0, t: 0 }, ...over });

const tileOf = (c: number): DecodedTile => ({ width: 2, height: 2, samples: 1, data: new Uint16Array([c + 1, c + 1, c + 1, c + 1]) });
const nameOf = (k: TileKey): string => `${k.level}|${k.x}|${k.y}|${k.z}|${k.t}|${k.channel}`;
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

interface Call {
  url: string;
  settled: boolean;
  aborted: boolean;
  answer(): void;
}
const query = (c: Call): URLSearchParams => new URLSearchParams(c.url.split("?")[1]);
const channelsAsked = (c: Call): number[] => (query(c).get("c") ?? "").split(",").map(Number);

class FakeStore {
  readonly calls: Call[] = [];
  inflight(): Call[] {
    return this.calls.filter((c) => !c.settled);
  }
  get: Store["get"] = ((task: { url: string; spec: TileSpec }, options?: { signal?: AbortSignal }) =>
    new Promise((resolve, reject) => {
      const call: Call = {
        url: task.url,
        settled: false,
        aborted: false,
        answer: () => {
          if (call.settled) return;
          call.settled = true;
          resolve(channelsAsked(call).map(tileOf) as never);
        },
      };
      options?.signal?.addEventListener("abort", () => {
        call.aborted = true;
        if (call.settled) return;
        call.settled = true;
        reject(new DOMException("cancelled", "AbortError"));
      });
      this.calls.push(call);
    })) as Store["get"];
}

/** A renderer that keeps every tile (the budget is not the question here); `uploads` is what the real one would count as `tileUploads`. */
class FakeRenderer {
  readonly held = new Set<string>();
  uploads = 0;
  putTile = (_image: string, key: TileKey, _tile: DecodedTile | null): void => {
    this.uploads += 1;
    this.held.add(nameOf(key));
  };
  hasTile = (_image: string, key: TileKey): boolean => this.held.has(nameOf(key));
  dropTiles = (): void => this.held.clear();
}

const datasets: Dataset[] = [];
afterEach(() => {
  for (const d of datasets.splice(0)) d.close();
});

function rig(image: TiledPicture) {
  const store = new FakeStore();
  const renderer = new FakeRenderer();
  const ds = new Dataset({ key: "d", label: "d", fingerprint: FP, base_url: `http://host/cnx-data/${FP}` }, {} as Store);
  datasets.push(ds);
  const source = new TileSource({ dataset: ds, store, section: "s001", image, id: "pic", renderer, changed: () => undefined });
  return { store, renderer, source };
}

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

/** What the view needs, by hand from `derive`: the tiles of the chosen level and the coarsest level's. */
function needed(panel: TilePanelView, image: TiledPicture): { level: number; tiles: number; coarse: number } {
  const levels = image.levels.map((l) => ({ width: l.width, height: l.height, tileW: l.tile_w, tileH: l.tile_h }));
  const v = visibleTiles({ matrix: IDENTITY, levels, camera: panel.camera, bounds: panel.bounds, rect: panel.rect, yDown: true, dpr: 1, maxTiles: 256 });
  return { level: v.level, tiles: v.tiles.length, coarse: v.coarse.length };
}

describe("a change of plane", () => {
  it("asks for z = 4 and nothing else when z goes from 0 to 4, and for nothing when it goes back to 0", async () => {
    const image = picture(5, 1);
    const r = rig(image);
    const view = corner();
    const want = needed(view, image);
    expect(want.level).toBe(0);
    r.source.update(update({ plane: { z: 0, t: 0 } }));
    await drain(r);
    const first = r.store.calls.length;
    // two channels asked together: one request per tile (the coarse level's and the view's)
    expect(first).toBe(want.tiles + want.coarse);
    expect(r.store.calls.every((c) => query(c).get("z") === "0")).toBe(true);
    const uploads = r.renderer.uploads;
    expect(uploads).toBe(2 * first);

    r.source.update(update({ plane: { z: 4, t: 0 } }));
    await drain(r);
    const fresh = r.store.calls.slice(first);
    // the same tiles of the view, all of plane 4, none of another plane; the coarse tiles of plane 4 are asked for too (they are the plane's own)
    expect(fresh.length).toBe(first);
    expect(fresh.every((c) => query(c).get("z") === "4")).toBe(true);
    expect(fresh.every((c) => channelsAsked(c).join() === "0,1")).toBe(true);
    const asked = new Set(fresh.map((c) => `${query(c).get("l")}|${query(c).get("x")}|${query(c).get("y")}`));
    expect(asked.size).toBe(first);
    expect(r.renderer.uploads).toBe(uploads * 2);

    const before = r.store.calls.length;
    const putsBefore = r.renderer.uploads;
    r.source.update(update({ plane: { z: 0, t: 0 } }));
    await drain(r);
    expect(r.store.calls.length).toBe(before);
    expect(r.renderer.uploads).toBe(putsBefore);
    // and on to 4 again: still nothing
    r.source.update(update({ plane: { z: 4, t: 0 } }));
    await drain(r);
    expect(r.store.calls.length).toBe(before);
    expect(r.source.stats.cancelled).toBe(0);
  });

  it("takes back the requests of the old plane that did not finish, and asks only for the new plane", async () => {
    const r = rig(picture(5, 3));
    r.source.update(update({ plane: { z: 1, t: 2 } }));
    const old = r.store.inflight();
    expect(old.length).toBeGreaterThan(0);
    r.source.update(update({ plane: { z: 3, t: 1 } }));
    // the six in flight are aborted; what waited behind them never went out
    expect(old.every((c) => c.aborted)).toBe(true);
    await drain(r);
    const sent = r.store.calls.filter((c) => !c.aborted);
    expect(sent.every((c) => query(c).get("z") === "3" && query(c).get("t") === "1")).toBe(true);
    expect(r.store.calls.filter((c) => query(c).get("z") === "1").length).toBe(old.length);
    expect(r.source.stats.cancelled).toBeGreaterThanOrEqual(old.length);
  });

  it("goes by T the same way: a time point already seen is not asked for again", async () => {
    const r = rig(picture(1, 4));
    r.source.update(update({ plane: { z: 0, t: 0 } }));
    await drain(r);
    const first = r.store.calls.length;
    r.source.update(update({ plane: { z: 0, t: 3 } }));
    await drain(r);
    expect(r.store.calls.length).toBe(2 * first);
    expect(r.store.calls.slice(first).every((c) => query(c).get("t") === "3" && !query(c).has("z"))).toBe(true);
    r.source.update(update({ plane: { z: 0, t: 0 } }));
    await drain(r);
    expect(r.store.calls.length).toBe(2 * first);
  });

  it("puts no z or t in the address of a picture that has one plane", async () => {
    const r = rig(picture(1, 1));
    r.source.update(update());
    await drain(r);
    expect(r.store.calls.length).toBeGreaterThan(0);
    for (const c of r.store.calls) expect(c.url).toMatch(/\?l=\d+&x=\d+&y=\d+&c=[\d,]+$/);
  });
});

describe("channels on the two sides of a split line", () => {
  it("are asked for together, whatever the side: the union of what is shown, and not a hidden channel", async () => {
    const r = rig(picture(1, 1));
    // the scheduler is given which channels are shown, not on which side: two on the left, one on the right, one hidden
    r.source.update(update({ channels: channelsOf(4, [0, 1, 2]) }));
    await drain(r);
    const asked = new Set<number>();
    for (const c of r.store.calls) for (const k of channelsAsked(c)) asked.add(k);
    expect([...asked].sort()).toEqual([0, 1, 2]);
    // every tile asked for named all three channels in one request
    expect(r.store.calls.every((c) => channelsAsked(c).join() === "0,1,2")).toBe(true);
  });
});

describe("a small panel with the whole picture (the overview)", () => {
  it("needs the coarsest level only, and no request when the main panel already has it", async () => {
    const image = picture(1, 1);
    const r = rig(image);
    const main = corner();
    const thumb = small();
    // the whole picture in 160 x 120 is a quarter of a pixel per pixel or less: the coarsest level
    const t = needed(thumb, image);
    expect(t.level).toBe(2);
    expect(t.coarse).toBe(0);
    expect(t.tiles).toBe(16);
    r.source.update(update({ panels: [main] }));
    await drain(r);
    const asked = r.store.calls.length;
    const held = r.renderer.uploads;
    // the small panel joins: what it needs is the coarse level the main panel pulled in
    r.source.update(update({ panels: [main, thumb] }));
    await drain(r);
    expect(r.store.calls.length).toBe(asked);
    expect(r.renderer.uploads).toBe(held);
    // and alone, with nothing yet: 16 tiles of level 2 per channel, one request each, none of level 0 or 1
    const alone = rig(image);
    alone.source.update(update({ panels: [thumb] }));
    await drain(alone);
    expect(alone.store.calls.length).toBe(16);
    expect(alone.store.calls.every((c) => new URLSearchParams(c.url.split("?")[1]).get("l") === "2")).toBe(true);
  });
});
