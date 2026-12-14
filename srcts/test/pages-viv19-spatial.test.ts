// VIV-19: large tiled pictures on the Spatial page. The real session over the sample data set, with tiled pictures put
// into its manifest and a tile store that counts and can hold its answers back: only the sections in view ask for tiles,
// at most four pictures are drawn at once and the page says so, the view state's channels and plane reach the layer
// without a request (channels) or with the right request (plane), a plane the picture lacks is told and not drawn, a data
// set that is left takes its requests back and what arrives late is dropped, and a picture saved waits for the tiles.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { DecodedTile, PanelSpec, SpaceInput } from "@cnx/render";
import { imageViewKey, setChannel, setPlane } from "@cnx/state";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { SpatialSession } from "../src/pages/spatial/session";
import type { SpatialRenderer } from "../src/pages/spatial/session";
import type { TiledPicture } from "../src/pages/spatial/tilesource";
import { fakeTiles } from "./helpers/tile-port";
import type { FakeTiles } from "./helpers/tile-port";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});
const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));

const level = (w: number, h: number) => ({ width: w, height: h, tile_w: 256, tile_h: 256, compression: 1 as const, predictor: 1 as const, photometric: 1, strips: 1, strip_h: 256 });

/** A picture of 1024 x 512 pixels, three channels, three Z planes, placed by `affine`. */
function tiled(id: string, over: Partial<TiledPicture> = {}): TiledPicture {
  return {
    id,
    label: `picture ${id}`,
    kind: "tiled",
    affine: [1, 0, 0, 1, 0, 0],
    source: { format: "ome-tiff", res: null, url: null, link: null },
    width: 1024,
    height: 512,
    dtype: "u16",
    samples: 1,
    rgb: false,
    byte_order: "little",
    size_z: 3,
    size_t: 1,
    physical_size: { x: 0.5, y: 0.5, z: 2, unit: "µm" },
    channels: [0, 1, 2].map((i) => ({ name: `c${i}`, color: ["#ff0000", "#00ff00", "#0000ff"][i] as string, visible: true, min: 0, max: 1000, colormap: null })) as TiledPicture["channels"],
    levels: [level(1024, 512), level(512, 256)] as TiledPicture["levels"],
    region: null,
    index: null,
    roi: null,
    ...over,
  };
}

const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
const settle = (): Promise<void> => tick(200);
const sample = (c: number): DecodedTile => ({ width: 2, height: 2, samples: 1, data: new Uint16Array([c + 1, c + 1, c + 1, c + 1]) });

/** A tile store: records each request, answers at once or when released, and takes an aborted request back. */
class TileStore {
  readonly urls: string[] = [];
  readonly aborted: string[] = [];
  held = false;
  private readonly waiting: (() => void)[] = [];
  get = ((task: { url: string }, opts?: { signal?: AbortSignal }) => {
    this.urls.push(task.url);
    const answer = (): DecodedTile[] => (new URL(task.url).searchParams.get("c") ?? "").split(",").map((c) => sample(Number(c)));
    if (!this.held) return Promise.resolve(answer());
    return new Promise<DecodedTile[]>((resolve, reject) => {
      this.waiting.push(() => resolve(answer()));
      opts?.signal?.addEventListener("abort", () => {
        this.aborted.push(task.url);
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  }) as Store["get"];
  release(): void {
    this.held = false;
    for (const f of this.waiting.splice(0)) f();
  }
  /** The sections the requests so far were for, and the images. */
  sections(): string[] {
    return [...new Set(this.urls.map((u) => new URL(u).pathname.split("/")[1] as string))];
  }
  /** The requests' query of a section. */
  of(section: string): URLSearchParams[] {
    return this.urls.filter((u) => new URL(u).pathname.split("/")[1] === section).map((u) => new URL(u).searchParams);
  }
}

interface Rig {
  ds: Dataset;
  session: SpatialSession;
  panels: Record<string, PanelSpec>;
  removed: string[];
  tiles: FakeTiles;
  tileStore: TileStore;
  manifest: Manifest;
}

let serial = 0;
/**
 * The sample data set with `count` sections (copies of its first) of which `withTiles` have a tiled picture. The canvas is
 * `size`; `affine` places each picture over its section.
 */
async function rig(opts: { count?: number; withTiles?: (i: number) => boolean; size?: { width: number; height: number }; hold?: boolean; picture?: (id: string, i: number) => TiledPicture } = {}): Promise<Rig> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: `cnx1-v19${(serial++).toString(16)}`, base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const tileStore = new TileStore();
  tileStore.held = opts.hold === true;
  Object.defineProperty(ds, "tileStore", { value: tileStore });
  ds.tileUrl = (section, image, q) => `http://tiles/${section}/${image}?l=${q.level}&x=${q.x}&y=${q.y}&c=${q.channels.join(",")}${q.z === undefined ? "" : `&z=${q.z}`}${q.t === undefined ? "" : `&t=${q.t}`}`;
  const manifest = await ds.manifest();
  const sections = manifest.spatial?.sections;
  if (sections === undefined || sections[0] === undefined) throw new Error("the sample has no sections");
  const first = sections[0];
  const count = opts.count ?? 2;
  const want = opts.withTiles ?? (() => true);
  const make = opts.picture ?? ((id) => tiled(id));
  manifest.spatial = {
    ...manifest.spatial,
    sections: Array.from({ length: count }, (_, i) => {
      const id = `s${String(i).padStart(3, "0")}`;
      return { ...first, id, name: `Section ${i}`, images: want(i) ? [make(`t${id}`, i)] : [] } as (typeof sections)[number];
    }),
  } as NonNullable<Manifest["spatial"]>;
  const panels: Record<string, PanelSpec> = {};
  const removed: string[] = [];
  const tiles = fakeTiles();
  const port: SpatialRenderer = {
    addSpace: (_id: string, _input: SpaceInput) => undefined,
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (id, spec) => void (panels[id] = spec),
    removePanel: (id) => void (removed.push(id), delete panels[id]),
    invalidate: () => undefined,
    addImage: () => undefined,
    hasImage: () => false,
    removeImage: () => undefined,
    ...tiles,
  };
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new SpatialSession(ds, manifest, port, picker);
  session.resize(opts.size ?? { width: 600, height: 400 });
  await session.open();
  await settle();
  return { ds, session, panels, removed, tiles, tileStore, manifest };
}

const KEY = (s: string): string => imageViewKey(s, `t${s}`);
/** The renderer's id of the only panel (one section of a sample column is a view of it, `s000~s0`). */
const only = (r: Rig): string => Object.keys(r.panels).filter((k) => !k.endsWith("-overview"))[0] as string;

describe("the sections in view", () => {
  it("are the only ones whose tiles are asked for: 59 sections, some with a large picture", async () => {
    // every fifth section has a picture; a canvas of 600 x 400 holds two rows of three panels
    const r = await rig({ count: 59, withTiles: (i) => i % 5 === 0 });
    const visible = r.session.layout().boxes.filter((b) => b.visible);
    const keys = r.session.panelSections();
    const seen = visible.map((b) => keys[b.index] as string);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.length).toBeLessThan(59);
    const withPicture = seen.filter((k) => Number(k.slice(1)) % 5 === 0);
    expect(withPicture.length).toBeGreaterThan(0);
    // the requests are for the tiled sections that are in view, and for no other
    expect(r.tileStore.sections().sort()).toEqual([...withPicture].sort());
    // and the renderer holds tiles of those pictures only
    expect(r.tiles.held.size).toBe(withPicture.length);
    expect(Object.values(r.panels).filter((p) => p.tiles !== undefined)).toHaveLength(withPicture.length);
    expect(r.session.tiles.stats().pictures).toBe(withPicture.length);
  });

  it("ask for more as the grid is scrolled to them, and let go of the pictures that left", async () => {
    const r = await rig({ count: 59, withTiles: () => true, size: { width: 600, height: 200 } });
    const first = new Set(r.tileStore.sections());
    expect(first.size).toBeGreaterThan(0);
    expect(first.size).toBeLessThan(59);
    r.session.scroll(200 * 12);
    await settle();
    const later = new Set(r.tileStore.sections());
    expect(later.size).toBeGreaterThan(first.size);
    // what scrolled out of view was dropped from the renderer, so the four a renderer may hold are never passed
    expect(r.tiles.dropped.length).toBeGreaterThan(0);
    expect(r.tiles.held.size).toBeLessThanOrEqual(4);
    for (const id of r.tiles.held.keys()) expect(r.tiles.dropped.includes(id) && !r.session.tiles.active().some((p) => p.id === id)).toBe(false);
  });

  it("show at most four large pictures at once, leave the others out and say so", async () => {
    const r = await rig({ count: 6, size: { width: 900, height: 600 } });
    const drawn = Object.entries(r.panels).filter(([, p]) => p.tiles !== undefined);
    expect(drawn).toHaveLength(4);
    expect(r.tiles.held.size).toBe(4);
    expect(r.session.tiles.notice.value).toMatch(/Only 4 large pictures are drawn at once; 2 more in view are left out/);
    // the panels left out are still drawn, only without the picture
    expect(Object.keys(r.panels).length).toBe(6);
    // fewer sections in view: no notice, and no panel without its picture
    await r.session.setSections(["s000", "s001"]);
    await settle();
    expect(r.session.tiles.notice.value).toBeNull();
    expect(Object.values(r.panels).filter((p) => p.tiles !== undefined)).toHaveLength(2);
  });
});

describe("the choices of the view state", () => {
  it("change the channels of the layer with no request, and the plane with the plane's own", async () => {
    const r = await rig({ count: 1, size: { width: 400, height: 300 } });
    const requests = r.tileStore.urls.length;
    expect(requests).toBeGreaterThan(0);
    const panel = r.panels[only(r)] as PanelSpec;
    expect(panel.tiles?.channels.map((c) => c.visible)).toEqual([true, true, true]);
    expect(panel.tiles?.plane).toEqual({ z: 0, t: 0 });
    // hide the second channel, give the third another colour and window
    let s = setChannel(r.session.state.value, KEY("s000"), 1, { visible: false });
    s = setChannel(s, KEY("s000"), 2, { color: "#ffff00", window: [10, 500] });
    r.session.state.value = s;
    r.session.push();
    await settle();
    const after = r.panels[only(r)]?.tiles;
    expect(after?.channels.map((c) => c.visible)).toEqual([true, false, true]);
    expect(after?.channels[2]).toMatchObject({ color: "#ffff00", min: 10, max: 500 });
    expect(r.tileStore.urls.length).toBe(requests);
    // another plane asks for that plane's tiles
    r.session.state.value = setPlane(r.session.state.value, KEY("s000"), { z: 2 });
    r.session.push();
    await settle();
    expect(r.panels[only(r)]?.tiles?.plane).toEqual({ z: 2, t: 0 });
    const planes = r.tileStore.of("s000").slice(requests);
    expect(planes.length).toBeGreaterThan(0);
    expect(planes.every((q) => q.get("z") === "2")).toBe(true);
    // the hidden channel is not asked for
    expect(planes.every((q) => !(q.get("c") ?? "").split(",").includes("1"))).toBe(true);
  });

  it("tell a plane the picture does not have, draw no picture and no tile, and do not stop the page", async () => {
    const r = await rig({ count: 1, size: { width: 400, height: 300 } });
    const requests = r.tileStore.urls.length;
    r.session.state.value = setPlane(r.session.state.value, KEY("s000"), { z: 7 });
    r.session.push();
    expect(r.panels[only(r)]?.tiles).toBeUndefined();
    expect(r.session.status.value).toBe("ready");
    expect(r.session.tiles.notice.value).toMatch(/Background unavailable: picture ts000: the view is at Z plane 8 and the picture has 3/);
    expect(r.session.tiles.at(only(r))?.picture.problem).toMatch(/Z plane 8/);
    expect(r.tileStore.urls.length).toBe(requests);
    // back to a plane it has: drawn again, the notice gone
    r.session.state.value = setPlane(r.session.state.value, KEY("s000"), { z: 1 });
    r.session.push();
    expect(r.panels[only(r)]?.tiles?.plane).toEqual({ z: 1, t: 0 });
    expect(r.session.tiles.notice.value).toBeNull();
  });

  it("hide the picture with the picture's own switch: its requests are taken back and its tiles dropped", async () => {
    const r = await rig({ count: 1, size: { width: 400, height: 300 }, hold: true });
    await settle();
    expect(r.tileStore.urls.length).toBeGreaterThan(0);
    const sec = r.session.section(only(r).slice(4));
    r.session.images.setAlign(sec as NonNullable<typeof sec>, { shown: false });
    await settle();
    expect(r.panels[only(r)]?.tiles).toBeUndefined();
    expect(r.tileStore.aborted.length).toBe(r.tileStore.urls.length);
    expect(r.tiles.dropped.length).toBeGreaterThan(0);
  });
});

describe("a data set that is left", () => {
  it("takes its requests back, and a tile that comes after it is dropped without a complaint", async () => {
    const r = await rig({ count: 1, size: { width: 400, height: 300 }, hold: true });
    expect(r.tileStore.urls.length).toBeGreaterThan(0);
    const puts = r.tiles.puts.length;
    r.session.dispose();
    r.ds.close();
    await settle();
    // every request on its way was told to stop, and nothing was given to the renderer
    expect(r.tileStore.aborted.length).toBe(r.tileStore.urls.length);
    r.tileStore.release();
    await settle();
    expect(r.tiles.puts.length).toBe(puts);
    expect(r.session.tiles.notice.value).toBeNull();
    expect(r.session.status.value).toBe("ready");
    expect(r.session.error.value).toBeNull();
  });
});

describe("saving a picture", () => {
  it("waits for the tiles on the way, leaves the overview off the canvas, and says the views are complete", async () => {
    const r = await rig({ count: 1, size: { width: 400, height: 300 }, hold: true });
    const done = r.session.tiles.forExport();
    let settled = false;
    void done.then(() => (settled = true));
    await tick(50);
    expect(settled).toBe(false);
    r.tileStore.release();
    const result = await done;
    expect(result).toEqual({ complete: true, waiting: 0, timedOut: false });
    expect(r.tiles.flushes).toBeGreaterThan(0);
    expect(Object.keys(r.panels).filter((id) => id.endsWith("-overview"))).toEqual([]);
    r.session.tiles.afterExport();
  });
});
