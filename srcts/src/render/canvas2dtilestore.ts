// The Canvas 2D renderer's copy of the tiles of a picture (VIV-13h, spec 8.7). The WebGL2 side keeps each tile as a
// texture (`tilecache.ts`) and no CPU copy; with no GPU the samples themselves are what composing reads, so they are
// kept here, by reference (the page's tile answers are not copied), and counted in bytes against the same budget.
// The rules are those of the texture cache: a tile belongs to its picture and not to a panel; the one that was drawn
// longest ago goes first; the tiles a panel names (`pin`) stay, and so does the coarsest level of a picture while
// such tiles together fit half the budget; a tile put with `null` is a tile the file does not have.
import { RenderError } from "./palette";
import { checkTileLayer } from "./tilelayer";
import { TILE_BUDGET_BYTES, TILE_IMAGE_LIMIT } from "./tiletypes";
import type { DecodedTile, TileDtype, TileKey, TileLayer, TileSummary } from "./tiletypes";

export interface TileStoreOptions {
  /** Bytes of samples kept (default `TILE_BUDGET_BYTES`). */
  budgetBytes?: number;
  /** Pictures that may have tiles at once (default `TILE_IMAGE_LIMIT`). */
  imageLimit?: number;
  /** The layer a panel shows for a picture, if any: what a tile is checked against. */
  layerOf?: (image: string) => TileLayer | undefined;
}

interface Entry {
  image: string;
  name: string;
  level: number;
  /** Null: the file has no such tile. */
  tile: DecodedTile | null;
  bytes: number;
}

interface Picture {
  names: Set<string>;
  dtype: TileDtype | null;
  samples: 1 | 3 | 4 | null;
}

const ARRAYS: Record<string, TileDtype> = {
  Uint8Array: "u8",
  Uint16Array: "u16",
  Uint32Array: "u32",
  Int8Array: "i8",
  Int16Array: "i16",
  Int32Array: "i32",
  Float32Array: "f32",
};

/** The sample type of a typed array (by name, so that an array from another window or worker counts). */
const dtypeOf = (data: unknown): TileDtype | undefined => ARRAYS[Object.prototype.toString.call(data).slice(8, -1)];

const isCount = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;

/** The name of a tile in the store. */
export const storedName = (image: string, key: TileKey): string => `${image}|${key.z}|${key.t}|${key.level}|${key.x}|${key.y}|${key.channel}`;

export class TileStore {
  /** Least recently used first: a tile that is drawn or put moves to the end. */
  private readonly entries = new Map<string, Entry>();
  private readonly pictures = new Map<string, Picture>();
  private readonly pins = new Map<string, Set<string>>();
  private readonly changes = new Map<string, number>();
  private readonly budget: number;
  private readonly imageLimit: number;
  private readonly layerOf: (image: string) => TileLayer | undefined;
  private bytes = 0;
  private uploads = 0;
  private evictions = 0;
  /** Tiles drawn in the last frame of the most recent panel (the drawing code sets it). */
  drawn = 0;

  constructor(options: TileStoreOptions = {}) {
    this.budget = options.budgetBytes ?? TILE_BUDGET_BYTES;
    this.imageLimit = options.imageLimit ?? TILE_IMAGE_LIMIT;
    this.layerOf = options.layerOf ?? (() => undefined);
    if (!Number.isFinite(this.budget) || this.budget <= 0) throw new RenderError(`the tile budget must be a positive number of bytes, not ${String(this.budget)}`);
    if (!isCount(this.imageLimit, 1)) throw new RenderError(`the picture limit must be a whole number from 1, not ${String(this.imageLimit)}`);
  }

  /** Checks a layer a panel is given against the tiles held for its name. Throws `RenderError`. */
  declare(layer: TileLayer): void {
    checkTileLayer(layer);
    const held = this.pictures.get(layer.id);
    if (held === undefined || held.dtype === null) return;
    if (held.dtype !== layer.dtype || (held.samples !== 1) !== layer.rgb) {
      throw new RenderError(`tile layer "${layer.id}" is ${layer.dtype}${layer.rgb ? " colour" : ""}, but the tiles held for that name are ${held.dtype} with ${String(held.samples)} sample(s); drop them with dropTiles first`);
    }
  }

  /** Keeps one tile of one channel (`null`: the file has none). A tile held under the same name is replaced. */
  put(image: string, key: TileKey, tile: DecodedTile | null): void {
    if (typeof image !== "string" || image === "") throw new RenderError("putTile needs the picture's id");
    const layer = this.layerOf(image);
    this.checkKey(image, layer, key);
    const picture = this.pictures.get(image);
    if (picture === undefined && this.pictures.size >= this.imageLimit) {
      throw new RenderError(`picture "${image}" cannot be given tiles: ${this.pictures.size} pictures already have them (${[...this.pictures.keys()].join(", ")}, at most ${this.imageLimit}); drop one with dropTiles first`);
    }
    const dtype = tile === null ? null : this.checkTile(image, layer, picture, key, tile);
    // from here nothing throws
    const name = storedName(image, key);
    const old = this.entries.get(name);
    if (old !== undefined) {
      this.bytes -= old.bytes;
      this.entries.delete(name);
    }
    const bytes = tile === null ? 0 : tile.data.byteLength;
    this.entries.set(name, { image, name, level: key.level, tile, bytes });
    this.bytes += bytes;
    if (tile !== null) this.uploads += 1;
    const pic = picture ?? { names: new Set<string>(), dtype: null, samples: null };
    pic.names.add(name);
    if (dtype !== null && tile !== null) {
      pic.dtype = dtype;
      pic.samples = tile.samples;
    }
    this.pictures.set(image, pic);
    this.changed(image);
    this.evict(name);
  }

  has(image: string, key: TileKey): boolean {
    return this.entries.has(storedName(image, key));
  }

  /** The tile; `null` when the file has no such tile, `undefined` when the store does not hold it. */
  get(image: string, key: TileKey): DecodedTile | null | undefined {
    return this.entries.get(storedName(image, key))?.tile;
  }

  /** How many times the tiles of a picture changed (put, replaced, dropped, taken out): what a composed picture is checked against. */
  changesOf(image: string): number {
    return this.changes.get(image) ?? 0;
  }

  /** Says which tiles `owner` (a panel) draws: they are the newest in the order of use and stay while it names them. Replaces what it named before. */
  pin(owner: string, image: string, keys: Iterable<TileKey>): void {
    const names = new Set<string>();
    for (const key of keys) {
      const name = storedName(image, key);
      names.add(name);
      const e = this.entries.get(name);
      if (e === undefined) continue;
      this.entries.delete(name);
      this.entries.set(name, e);
    }
    this.pins.set(owner, names);
  }

  unpin(owner: string): void {
    this.pins.delete(owner);
  }

  /** Frees every tile of a picture. */
  drop(image: string): void {
    const picture = this.pictures.get(image);
    if (picture === undefined) return;
    for (const name of [...picture.names]) this.remove(this.entries.get(name) as Entry);
    this.changed(image);
  }

  summary(): TileSummary {
    return { images: this.pictures.size, tiles: this.entries.size, bytes: this.bytes, uploads: this.uploads, evictions: this.evictions, drawn: this.drawn };
  }

  dispose(): void {
    this.entries.clear();
    this.pictures.clear();
    this.pins.clear();
    this.changes.clear();
    this.bytes = 0;
  }

  private changed(image: string): void {
    this.changes.set(image, (this.changes.get(image) ?? 0) + 1);
  }

  private checkKey(image: string, layer: TileLayer | undefined, key: TileKey): void {
    const at = `tile ${storedName(image, key)}`;
    for (const f of ["level", "x", "y", "z", "t", "channel"] as const) {
      if (!isCount(key[f], 0)) throw new RenderError(`${at}: ${f} must be a whole number from 0, not ${String(key[f])}`);
    }
    if (layer === undefined) return;
    const lv = layer.levels[key.level];
    if (lv === undefined) throw new RenderError(`${at}: the picture has ${layer.levels.length} level(s), none numbered ${key.level}`);
    const columns = Math.ceil(lv.width / lv.tileW);
    const rows = Math.ceil(lv.height / lv.tileH);
    if (key.x >= columns || key.y >= rows) throw new RenderError(`${at}: level ${key.level} has ${columns} column(s) and ${rows} row(s) of tiles`);
  }

  /** The sample type of a tile that is fit to keep; throws `RenderError` otherwise. */
  private checkTile(image: string, layer: TileLayer | undefined, picture: Picture | undefined, key: TileKey, tile: DecodedTile): TileDtype {
    const at = `tile ${storedName(image, key)}`;
    const dtype = dtypeOf(tile.data);
    if (dtype === undefined) throw new RenderError(`${at}: the samples are not a Uint8, Uint16, Uint32, Int8, Int16, Int32 or Float32 array`);
    if (tile.samples !== 1 && tile.samples !== 3 && tile.samples !== 4) throw new RenderError(`${at}: samples is ${String(tile.samples)}, not 1, 3 or 4`);
    if (!isCount(tile.width, 1) || !isCount(tile.height, 1)) throw new RenderError(`${at}: the size ${String(tile.width)} x ${String(tile.height)} is not positive whole numbers`);
    if (tile.data.length !== tile.width * tile.height * tile.samples) {
      throw new RenderError(`${at}: ${tile.data.length} values for ${tile.width} x ${tile.height} pixels of ${tile.samples} sample(s)`);
    }
    if (tile.samples !== 1 && dtype !== "u8" && dtype !== "u16") throw new RenderError(`${at}: a colour tile has 8 or 16 bit samples, not ${dtype}`);
    if (picture?.dtype != null && (picture.dtype !== dtype || picture.samples !== tile.samples)) {
      throw new RenderError(`${at}: ${dtype} with ${tile.samples} sample(s), but the tiles held for "${image}" are ${picture.dtype} with ${String(picture.samples)}`);
    }
    if (layer !== undefined) {
      if (layer.dtype !== dtype) throw new RenderError(`${at}: the samples are ${dtype}, the picture is ${layer.dtype}`);
      if (layer.rgb !== (tile.samples !== 1)) throw new RenderError(`${at}: ${tile.samples} sample(s) for a picture that is ${layer.rgb ? "a colour picture" : "one channel at a time"}`);
      const lv = layer.levels[key.level] as TileLayer["levels"][number];
      if (tile.width !== lv.tileW || tile.height > lv.tileH) {
        throw new RenderError(`${at}: stored ${tile.width} x ${tile.height}, but level ${key.level} has tiles of ${lv.tileW} x ${lv.tileH}`);
      }
    }
    return dtype;
  }

  private remove(e: Entry): void {
    this.bytes -= e.bytes;
    this.entries.delete(e.name);
    const picture = this.pictures.get(e.image);
    if (picture === undefined) return;
    picture.names.delete(e.name);
    if (picture.names.size === 0) this.pictures.delete(e.image);
  }

  /** Pictures whose coarsest level stays: the most recently used first, while those tiles together take at most half the budget. */
  private residentCoarse(): Set<string> {
    const recent = new Map<string, number>();
    const coarse = new Map<string, number>();
    let at = 0;
    for (const e of this.entries.values()) {
      at += 1;
      recent.set(e.image, at);
      // a picture of one level has nothing coarser to fall back on: its tiles are the ordinary kind
      const last = (this.layerOf(e.image)?.levels.length ?? 0) - 1;
      if (last > 0 && e.level === last && e.tile !== null) coarse.set(e.image, (coarse.get(e.image) ?? 0) + e.bytes);
    }
    const resident = new Set<string>();
    let total = 0;
    for (const image of [...coarse.keys()].sort((p, q) => (recent.get(q) as number) - (recent.get(p) as number))) {
      const bytes = coarse.get(image) as number;
      if (total + bytes > this.budget / 2) continue;
      total += bytes;
      resident.add(image);
    }
    return resident;
  }

  /** Takes out the tiles used longest ago until the budget holds; `keep` (the tile just put) and the pinned ones stay. */
  private evict(keep: string): void {
    if (this.bytes <= this.budget) return;
    const named = new Set<string>();
    for (const names of this.pins.values()) for (const n of names) named.add(n);
    const resident = this.residentCoarse();
    for (const e of [...this.entries.values()]) {
      if (this.bytes <= this.budget) return;
      if (e.tile === null || e.name === keep || named.has(e.name)) continue;
      const last = (this.layerOf(e.image)?.levels.length ?? 0) - 1;
      if (last > 0 && e.level === last && resident.has(e.image)) continue;
      this.remove(e);
      this.evictions += 1;
      this.changed(e.image);
    }
  }
}
