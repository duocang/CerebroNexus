// VIV-15: the plane the view state names is the plane R reads. The bodies the tile route made for a stack of two channels,
// three Z planes and two time points (tests/protocol-samples/tile/, written by make-tile-samples.R; the R test asks the
// route again and compares) are what the page's scheduler would be answered with: a state with z = 2, t = 1 makes the
// scheduler send the very query R's sample was made for (`l=0&x=1&y=0&c=0,1&z=2&t=1`), the body decodes to the samples
// the file holds for that plane (computed here from the way the file's planes were written, not read from R), and the
// reference draws them. A different plane of the same tile is different bytes.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Dataset } from "@cnx/dataset";
import type { DecodedTile, TileKey, TileLayer } from "@cnx/render";
import { axes2d, imageViewKey, initialState, setChannel, setChannels, setPlane } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { parseTileResponse } from "@cnx/store";
import type { Store, TileSpec } from "@cnx/store";
import { decodeTile } from "../src/store/tile-decode";
import { layerChoices } from "../src/pages/spatial/pictureview";
import type { PictureInfo } from "../src/pages/spatial/pictureview";
import { TileSource } from "../src/pages/spatial/tilesource";
import type { TileUpdate, TiledPicture } from "../src/pages/spatial/tilesource";
import { specOf } from "./helpers/tile-encoders";
import { level255, renderReference } from "./helpers/tile-reference";
import type { Affine } from "./helpers/tile-reference";

const DIR = path.resolve(import.meta.dirname, "..", "..", "tests", "protocol-samples", "tile");
interface Sample {
  name: string;
  image: string;
  query: string;
  body: string;
  tile_w: number;
  tile_h: number;
  values: (number[] | null)[];
}
const LIST = path.join(DIR, "samples.json");
const samples = (JSON.parse(readFileSync(LIST, "utf8")) as { cases: Sample[] }).cases.filter((s) => s.image === "stack");

const FP = `cnx1-${"a".repeat(32)}`;
const KEY = imageViewKey("s001", "i001");
const noDecoder = () => Promise.reject(new Error("the stack is stored uncompressed"));
const pairs = (q: URLSearchParams): string => JSON.stringify([...q.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
const queryOf = (url: string): URLSearchParams => new URLSearchParams(url.split("?")[1]);
const level = (w: number, h: number) => ({ width: w, height: h, tile_w: 16, tile_h: 16, compression: 1 as const, predictor: 1 as const, photometric: 1, strips: 1, strip_h: 16 });

/** The stack of make-tile-samples.R: 40 x 30, two channels (red and green here), 3 Z planes, 2 time points. */
const STACK: TiledPicture = {
  id: "i001",
  label: "stack",
  kind: "tiled",
  affine: [1, 0, 0, 1, 0, 0],
  source: { format: "ome-tiff", res: null, url: null, link: null },
  width: 40,
  height: 30,
  dtype: "u16",
  samples: 1,
  rgb: false,
  byte_order: "little",
  size_z: 3,
  size_t: 2,
  physical_size: { x: 0.5, y: 0.5, z: 3, unit: "µm" },
  channels: [
    { name: "Ch1", color: "#ff0000", visible: true, min: 0, max: 65535, colormap: null },
    { name: "Ch2", color: "#00ff00", visible: true, min: 0, max: 65535, colormap: null },
  ],
  levels: [level(40, 30), level(20, 15), level(10, 8)] as TiledPicture["levels"],
  region: null,
  index: null,
  roi: null,
};
const INFO: PictureInfo = { channels: STACK.channels, dtype: "u16", size_z: 3, size_t: 2, rgb: false, physical_size: { z: 3, unit: "µm" }, width: 40 };

/** What the file holds at pixel `(x, y)` of channel `c` in plane `(z, t)`: the planes were written in the order XYCZT. */
const held = (c: number, z: number, t: number, x: number, y: number): number => (x * 7 + y * 13 + (c + 2 * (z + 3 * t) + 1) * 1000) % 65536;

class RStore {
  readonly urls: string[] = [];
  get: Store["get"] = (async (task: { url: string; spec: TileSpec }) => {
    this.urls.push(task.url);
    const q = queryOf(task.url);
    const sample = samples.find((s) => pairs(new URLSearchParams(s.query)) === pairs(q));
    if (sample === undefined) return (q.get("c") ?? "").split(",").map(() => null);
    const chunks = parseTileResponse(new Uint8Array(readFileSync(path.join(DIR, sample.body))));
    const spec = specOf({ strips: 1, stripHeight: sample.tile_h, tileWidth: sample.tile_w, tileHeight: sample.tile_h, levelWidth: 40, levelHeight: 30, row: Number(q.get("y")) });
    return decodeTile(chunks, spec, { jpeg: noDecoder, j2k: noDecoder });
  }) as Store["get"];
}

class Gallery {
  readonly tiles = new Map<string, DecodedTile | null>();
  putTile = (_image: string, key: TileKey, tile: DecodedTile | null): void => void this.tiles.set(name(key), tile);
  hasTile = (_image: string, key: TileKey): boolean => this.tiles.has(name(key));
  dropTiles = (): void => this.tiles.clear();
}
const name = (k: TileKey): string => `${k.level}|${k.x}|${k.y}|${k.z}|${k.t}|${k.channel}`;

const datasets: Dataset[] = [];
afterEach(() => {
  for (const d of datasets.splice(0)) d.close();
});

const CAMERA: Camera2D = { kind: "2d", cx: 20, cy: 15, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };
const BOUNDS = [[0, 40], [0, 30]] as const;
const RECT = { width: 400, height: 300 };

async function ask(s: ReturnType<typeof initialState>) {
  const store = new RStore();
  const gallery = new Gallery();
  const ds = new Dataset({ key: "d", label: "d", fingerprint: FP, base_url: `http://host/cnx-data/${FP}` }, {} as Store);
  datasets.push(ds);
  const source = new TileSource({ dataset: ds, store, section: "s001", image: STACK, id: "pic", renderer: gallery, changed: () => undefined });
  const c = layerChoices(INFO, s.imageViews[KEY]);
  const update: TileUpdate = { matrix: [1, 0, 0, 1, 0, 0], panels: [{ rect: RECT, camera: CAMERA, bounds: BOUNDS, yDown: true, dpr: 1 }], channels: c.channels, plane: c.plane };
  source.update(update);
  await source.idle();
  return { store, gallery, choices: c };
}

function pictureOf(gallery: Gallery, choices: ReturnType<typeof layerChoices>): Uint8Array {
  const layer: TileLayer = { id: "pic", matrix: [1, 0, 0, 1, 0, 0], opacity: 1, width: 40, height: 30, dtype: "u16", rgb: false, levels: STACK.levels.map((l) => ({ width: l.width, height: l.height, tileW: l.tile_w, tileH: l.tile_h })), channels: choices.channels, plane: choices.plane };
  const a = axes2d(CAMERA, BOUNDS, RECT, true);
  const view: Affine = [a.ux, -a.vx, a.uy, -a.vy, RECT.width / 2 - a.ux * CAMERA.cx - a.uy * CAMERA.cy, RECT.height / 2 + a.vx * CAMERA.cx + a.vy * CAMERA.cy];
  return renderReference(layer, (k) => gallery.tiles.get(name(k)), { width: RECT.width, height: RECT.height, panelFromSpace: view, levels: [0, 1, 2] });
}

describe("the planes R reads", () => {
  it("has the samples of the stack", () => {
    expect(samples.map((s) => s.name)).toEqual(["stack-first-plane", "stack-z2-t1", "stack-z1-t0-coarse"]);
  });

  it("a state at z = 2, t = 1 sends the query R's sample was made for, and R's answer is that plane's tile", async () => {
    const s = setPlane(initialState("fp", "spatial"), KEY, { z: 2, t: 1 });
    const { store, gallery, choices } = await ask(s);
    const want = samples.find((x) => x.name === "stack-z2-t1") as Sample;
    expect(store.urls.map((u) => pairs(queryOf(u)))).toContain(pairs(new URLSearchParams(want.query)));
    // every request of this view is of that plane
    expect(store.urls.every((u) => queryOf(u).get("z") === "2" && queryOf(u).get("t") === "1")).toBe(true);
    // what R sent: the samples of the file at that plane, first row of the tile (1, 0): pixels 16 to 31 of row 0
    const tile = gallery.tiles.get(name({ level: 0, x: 1, y: 0, z: 2, t: 1, channel: 0 })) as DecodedTile;
    expect(Array.from(tile.data.subarray(0, 16))).toEqual(Array.from({ length: 16 }, (_, i) => held(0, 2, 1, 16 + i, 0)));
    const green = gallery.tiles.get(name({ level: 0, x: 1, y: 0, z: 2, t: 1, channel: 1 })) as DecodedTile;
    expect(Array.from(green.data.subarray(16, 32))).toEqual(Array.from({ length: 16 }, (_, i) => held(1, 2, 1, 16 + i, 1)));
    // R's own numbers for it, which are the file's
    expect(want.values[0]?.slice(0, 4)).toEqual([held(0, 2, 1, 16, 0), held(0, 2, 1, 17, 0), held(0, 2, 1, 18, 0), held(0, 2, 1, 19, 0)]);

    // and the picture drawn from R's tiles is the file's plane at every pixel of that tile (nearest sample, window 0 to 65535); R made that one tile of the plane, the others are not in the samples
    const rgba = pictureOf(gallery, choices);
    const a = axes2d(CAMERA, BOUNDS, RECT, true);
    let checked = 0;
    for (let y = 2; y < RECT.height; y += 7) {
      for (let x = 2; x < RECT.width; x += 7) {
        const u = Math.floor((x + 0.5 - RECT.width / 2) / a.s + CAMERA.cx);
        const v = Math.floor((y + 0.5 - RECT.height / 2) / a.s + CAMERA.cy);
        if (u < 16 || u >= 32 || v < 0 || v >= 16) continue;
        const o = (y * RECT.width + x) * 4;
        expect([rgba[o], rgba[o + 1], rgba[o + 2], rgba[o + 3]], `pixel ${u},${v}`).toEqual([level255(held(0, 2, 1, u, v), 0, 65535), level255(held(1, 2, 1, u, v), 0, 65535), 0, 255]);
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(100);
  });

  it("the first plane of the same tile is other bytes, and the plane before it is not the plane after", async () => {
    const first = await ask(initialState("fp", "spatial"));
    const other = await ask(setPlane(initialState("fp", "spatial"), KEY, { z: 2, t: 1 }));
    const a = first.gallery.tiles.get(name({ level: 0, x: 1, y: 0, z: 0, t: 0, channel: 0 })) as DecodedTile;
    const b = other.gallery.tiles.get(name({ level: 0, x: 1, y: 0, z: 2, t: 1, channel: 0 })) as DecodedTile;
    expect(Array.from(a.data.subarray(0, 16))).toEqual(Array.from({ length: 16 }, (_, i) => held(0, 0, 0, 16 + i, 0)));
    expect(Array.from(b.data.subarray(0, 16))).not.toEqual(Array.from(a.data.subarray(0, 16)));
    expect(first.store.urls.some((u) => pairs(queryOf(u)) === pairs(new URLSearchParams(samples.find((x) => x.name === "stack-first-plane")?.query)))).toBe(true);
    expect(pictureOf(first.gallery, first.choices)).not.toEqual(pictureOf(other.gallery, other.choices));
  });

  it("a state at z = 1 with one channel asks for the coarse tile of R's sample, with only that channel", async () => {
    let s = setPlane(initialState("fp", "spatial"), KEY, { z: 1 });
    s = setChannels(s, KEY, [0], { visible: false });
    s = setChannel(s, KEY, 1, { visible: true });
    const { store, gallery } = await ask(s);
    const want = samples.find((x) => x.name === "stack-z1-t0-coarse") as Sample;
    expect(store.urls.map((u) => pairs(queryOf(u)))).toContain(pairs(new URLSearchParams(want.query)));
    const tile = gallery.tiles.get(name({ level: 2, x: 0, y: 0, z: 1, t: 0, channel: 1 })) as DecodedTile;
    // level 2 holds every 4th pixel of level 0: the first row of the tile is R's, and is the file's plane (the coarse levels are made by averaging, so only R's numbers are the reference here)
    expect(Array.from(tile.data.subarray(0, 4))).toEqual(want.values[0]?.slice(0, 4));
    expect(want.values[0]?.slice(0, 1)).toEqual([4000]);
  });
});
