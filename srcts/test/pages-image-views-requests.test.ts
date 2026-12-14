// VIV-15: the plane the view state names is the plane whose tiles are asked for. A state with a Z and a T goes through
// the page's own `layerChoices` to the scheduler's `update`, and the requests that leave carry that z and t and no other;
// going back to the first plane asks for nothing again (the tiles are the renderer's), a divider that moves asks for
// nothing, and a picture with one plane has no z or t in its address. Same fakes as pages-tilesource-plane.test.ts.
import { afterEach, describe, expect, it } from "vitest";
import { Dataset } from "@cnx/dataset";
import type { DecodedTile, TileKey } from "@cnx/render";
import { imageViewKey, initialState, setPlane, setSplit, setSplitX } from "@cnx/state";
import type { Store, TileSpec } from "@cnx/store";
import { layerChoices } from "../src/pages/spatial/pictureview";
import type { PictureInfo } from "../src/pages/spatial/pictureview";
import { TileSource } from "../src/pages/spatial/tilesource";
import type { TileUpdate, TiledPicture } from "../src/pages/spatial/tilesource";

const FP = `cnx1-${"a".repeat(32)}`;
const KEY = imageViewKey("s001", "i001");
const level = (w: number, h: number) => ({ width: w, height: h, tile_w: 64, tile_h: 64, compression: 1 as const, predictor: 1 as const, photometric: 1, strips: 1, strip_h: 64 });

function picture(sizeZ: number, sizeT: number): TiledPicture {
  return {
    id: "i001",
    label: "picture",
    kind: "tiled",
    affine: [1, 0, 0, 1, 0, 0],
    source: { format: "ome-tiff", res: null, url: null, link: null },
    width: 512,
    height: 512,
    dtype: "u16",
    samples: 1,
    rgb: false,
    byte_order: "little",
    size_z: sizeZ,
    size_t: sizeT,
    physical_size: null,
    channels: Array.from({ length: 3 }, (_, i) => ({ name: `c${i}`, color: "#ffffff", visible: true, min: 0, max: 65535, colormap: null })) as TiledPicture["channels"],
    levels: [level(512, 512), level(256, 256)] as TiledPicture["levels"],
    region: null,
    index: null,
    roi: null,
  };
}

const info = (p: TiledPicture): PictureInfo => ({ channels: p.channels, dtype: p.dtype, size_z: p.size_z, size_t: p.size_t, rgb: p.rgb, physical_size: null, width: p.width });
const tileOf = (c: number): DecodedTile => ({ width: 2, height: 2, samples: 1, data: new Uint16Array([c + 1, c + 1, c + 1, c + 1]) });
const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 0));
const query = (url: string): URLSearchParams => new URLSearchParams(url.split("?")[1]);

class AnsweringStore {
  readonly urls: string[] = [];
  get: Store["get"] = ((task: { url: string; spec: TileSpec }) => {
    this.urls.push(task.url);
    const channels = (query(task.url).get("c") ?? "").split(",").map(Number);
    return Promise.resolve(channels.map(tileOf));
  }) as Store["get"];
}

class Held {
  readonly names = new Set<string>();
  puts = 0;
  putTile = (_image: string, key: TileKey, _tile: DecodedTile | null): void => {
    this.puts += 1;
    this.names.add(`${key.level}|${key.x}|${key.y}|${key.z}|${key.t}|${key.channel}`);
  };
  hasTile = (_image: string, key: TileKey): boolean => this.names.has(`${key.level}|${key.x}|${key.y}|${key.z}|${key.t}|${key.channel}`);
  dropTiles = (): void => this.names.clear();
}

const datasets: Dataset[] = [];
afterEach(() => {
  for (const d of datasets.splice(0)) d.close();
});

function rig(p: TiledPicture) {
  const store = new AnsweringStore();
  const held = new Held();
  const ds = new Dataset({ key: "d", label: "d", fingerprint: FP, base_url: `http://host/cnx-data/${FP}` }, {} as Store);
  datasets.push(ds);
  const source = new TileSource({ dataset: ds, store, section: "s001", image: p, id: "pic", renderer: held, changed: () => undefined });
  return { store, held, source };
}

const BOUNDS: [[number, number], [number, number]] = [[0, 512], [0, 512]];
/** What the page gives the scheduler for a state: the plane and the shown channels from `layerChoices`, the view of a 256-pixel panel on the picture's corner. */
function updateFor(p: TiledPicture, state: ReturnType<typeof initialState>): TileUpdate {
  const c = layerChoices(info(p), state.imageViews[KEY]);
  return {
    matrix: [1, 0, 0, 1, 0, 0],
    panels: [{ rect: { width: 256, height: 256 }, camera: { kind: "2d", cx: 130, cy: 130, zoom: 2.2, rotation_degrees: 0, flip_x: false, flip_y: false }, bounds: BOUNDS, yDown: true, dpr: 1 }],
    channels: c.channels,
    plane: c.plane,
  };
}

describe("the tiles asked for follow the state's plane", () => {
  it("ask for z = 4, t = 1 and nothing else once the state says so, and for nothing when it goes back", async () => {
    const p = picture(5, 3);
    const r = rig(p);
    let s = initialState("fp", "spatial");
    r.source.update(updateFor(p, s));
    await r.source.idle();
    const first = r.store.urls.length;
    expect(first).toBeGreaterThan(0);
    expect(r.store.urls.every((u) => query(u).get("z") === "0" && query(u).get("t") === "0")).toBe(true);

    s = setPlane(s, KEY, { z: 4, t: 1 });
    r.source.update(updateFor(p, s));
    await r.source.idle();
    const fresh = r.store.urls.slice(first);
    expect(fresh.length).toBe(first);
    expect(fresh.every((u) => query(u).get("z") === "4" && query(u).get("t") === "1")).toBe(true);

    const before = r.store.urls.length;
    const puts = r.held.puts;
    s = setPlane(s, KEY, { z: 0, t: 0 });
    r.source.update(updateFor(p, s));
    await r.source.idle();
    await tick();
    expect(r.store.urls.length).toBe(before);
    expect(r.held.puts).toBe(puts);
  });

  it("ask for nothing when the divider goes up or is dragged: it is not a change of tiles", async () => {
    const p = picture(1, 1);
    const r = rig(p);
    let s = initialState("fp", "spatial");
    r.source.update(updateFor(p, s));
    await r.source.idle();
    const before = r.store.urls.length;
    for (const x of [0.5, 0.4, 0.3, 0.2]) {
      s = setSplitX(setSplit(s, KEY, true), KEY, x);
      r.source.update(updateFor(p, s));
      await r.source.idle();
    }
    expect(r.store.urls.length).toBe(before);
  });

  it("have no z and no t in the address of a picture with one plane", async () => {
    const p = picture(1, 1);
    const r = rig(p);
    r.source.update(updateFor(p, initialState("fp", "spatial")));
    await r.source.idle();
    expect(r.store.urls.length).toBeGreaterThan(0);
    expect(r.store.urls.every((u) => !query(u).has("z") && !query(u).has("t"))).toBe(true);
  });
});
