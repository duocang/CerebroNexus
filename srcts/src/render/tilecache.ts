// The WebGL2 side of tiled pictures: one texture per tile and channel, kept under a byte budget (VIV-13c, spec 8.4,
// 10.4). The renderer keeps no CPU copy: a tile that is taken out to stay in the budget is put again by the page.
//
// What is kept: a tile is named by `picture | z | t | level | column | row | channel`. Pictures own their tiles, not
// panels: two panels showing one picture share every texture and `removePanel` frees none of them. The oldest tile
// that was last drawn goes first. A panel tells the cache what it draws (`pin`); those tiles stay, as does the
// coarsest level of a picture while all such tiles together fit half the budget (the 8.8.0 rule, open question 5 of
// VIV-13). A tile `put` with `null` is a tile the file does not have: it costs no texture and is not asked for again.
import type { UploadStats } from "./gl";
import { makeTexture, newStats } from "./gl";
import { RenderError } from "./palette";
import { checkTileLayer } from "./tilelayer";
import { TILE_BUDGET_BYTES, TILE_IMAGE_LIMIT } from "./tiletypes";
import type { DecodedTile, TileDtype, TileKey, TileLayer, TileSummary } from "./tiletypes";

/** How a shader reads the texture: `usampler2D`, `isampler2D`, or `sampler2D` (an 8-bit colour picture, as 0 to 1). */
export type TileSampler = "uint" | "int" | "float";

/** A tile as a texture; the cache owns the texture. */
export interface TileTexture {
  texture: WebGLTexture;
  /** The samples stored: the tile's width, and the rows present (fewer than the level's tile height for a virtual strip tile). */
  width: number;
  height: number;
  samples: 1 | 3 | 4;
  dtype: TileDtype;
  sampler: TileSampler;
}

export interface TileCacheOptions {
  /** Bytes the textures may take (default `TILE_BUDGET_BYTES`). */
  budgetBytes?: number;
  /** Pictures that may have tiles at once (default `TILE_IMAGE_LIMIT`). */
  imageLimit?: number;
  /** The layer a panel shows for a picture, if any: what a tile is checked against. */
  layerOf?: (image: string) => TileLayer | undefined;
}

interface Format {
  internal: number;
  format: number;
  type: number;
  /** Bytes of one pixel. */
  size: number;
  sampler: TileSampler;
}

interface Entry {
  image: string;
  key: string;
  level: number;
  /** Null: the file has no such tile. */
  held: (TileTexture & { bytes: number }) | null;
}

interface Picture {
  keys: Set<string>;
  /** Fixed by the first tile that has samples. */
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
function dtypeOf(data: unknown): TileDtype | undefined {
  return ARRAYS[Object.prototype.toString.call(data).slice(8, -1)];
}

function formatOf(gl: WebGL2RenderingContext, dtype: TileDtype, samples: 1 | 3 | 4): Format {
  if (samples === 1) {
    switch (dtype) {
      case "u8": return { internal: gl.R8UI, format: gl.RED_INTEGER, type: gl.UNSIGNED_BYTE, size: 1, sampler: "uint" };
      case "i8": return { internal: gl.R8I, format: gl.RED_INTEGER, type: gl.BYTE, size: 1, sampler: "int" };
      case "u16": return { internal: gl.R16UI, format: gl.RED_INTEGER, type: gl.UNSIGNED_SHORT, size: 2, sampler: "uint" };
      case "i16": return { internal: gl.R16I, format: gl.RED_INTEGER, type: gl.SHORT, size: 2, sampler: "int" };
      case "u32": return { internal: gl.R32UI, format: gl.RED_INTEGER, type: gl.UNSIGNED_INT, size: 4, sampler: "uint" };
      case "i32": return { internal: gl.R32I, format: gl.RED_INTEGER, type: gl.INT, size: 4, sampler: "int" };
      case "f32": return { internal: gl.R32F, format: gl.RED, type: gl.FLOAT, size: 4, sampler: "float" };
    }
  }
  const rgba = samples === 4;
  if (dtype === "u8") return { internal: rgba ? gl.RGBA8 : gl.RGB8, format: rgba ? gl.RGBA : gl.RGB, type: gl.UNSIGNED_BYTE, size: samples, sampler: "float" };
  if (dtype === "u16") return { internal: rgba ? gl.RGBA16UI : gl.RGB16UI, format: rgba ? gl.RGBA_INTEGER : gl.RGB_INTEGER, type: gl.UNSIGNED_SHORT, size: samples * 2, sampler: "uint" };
  throw new RenderError(`a colour tile has 8 or 16 bit samples, not ${dtype}`);
}

const isCount = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;

/** The name of a tile in the cache. */
export function tileName(image: string, key: TileKey): string {
  return `${image}|${key.z}|${key.t}|${key.level}|${key.x}|${key.y}|${key.channel}`;
}

export class TileCache {
  /** Least recently used first: a tile that is drawn or put moves to the end. */
  private readonly entries = new Map<string, Entry>();
  private readonly pictures = new Map<string, Picture>();
  private readonly pins = new Map<string, Set<string>>();
  private readonly budget: number;
  private readonly imageLimit: number;
  private readonly layerOf: (image: string) => TileLayer | undefined;
  /** Tiles drawn in the last frame of the most recent panel (the drawing code sets it). */
  drawn = 0;

  constructor(
    private readonly gl: WebGL2RenderingContext,
    readonly stats: UploadStats = newStats(),
    options: TileCacheOptions = {},
  ) {
    this.budget = options.budgetBytes ?? TILE_BUDGET_BYTES;
    this.imageLimit = options.imageLimit ?? TILE_IMAGE_LIMIT;
    this.layerOf = options.layerOf ?? (() => undefined);
    if (!Number.isFinite(this.budget) || this.budget <= 0) throw new RenderError(`the tile budget must be a positive number of bytes, not ${String(this.budget)}`);
    if (!isCount(this.imageLimit, 1)) throw new RenderError(`the picture limit must be a whole number from 1, not ${String(this.imageLimit)}`);
  }

  /** Checks a layer a panel is given, and that it is the kind of picture whose tiles are held. Throws `RenderError`. */
  declare(layer: TileLayer): void {
    checkTileLayer(layer);
    const held = this.pictures.get(layer.id);
    if (held === undefined || held.dtype === null) return;
    if (held.dtype !== layer.dtype || (held.samples !== 1) !== layer.rgb) {
      throw new RenderError(`tile layer "${layer.id}" is ${layer.dtype}${layer.rgb ? " colour" : ""}, but the tiles held for that name are ${held.dtype} with ${String(held.samples)} sample(s); drop them with dropTiles first`);
    }
  }

  /** Sends one tile of one channel to the device (`null`: the file has none). A tile held under the same name is replaced. */
  put(image: string, key: TileKey, tile: DecodedTile | null): void {
    if (typeof image !== "string" || image === "") throw new RenderError("putTile needs the picture's id");
    if (this.gl.isContextLost()) {
      throw new RenderError(`the WebGL2 context is lost, so tile ${tileName(image, key)} cannot be kept; the page has to make a new renderer and put the tiles again`);
    }
    const layer = this.layerOf(image);
    this.checkKey(image, layer, key);
    const picture = this.pictures.get(image);
    if (picture === undefined && this.pictures.size >= this.imageLimit) {
      throw new RenderError(`picture "${image}" cannot be given tiles: ${this.pictures.size} pictures already have them (${[...this.pictures.keys()].join(", ")}, at most ${this.imageLimit}); drop one with dropTiles first`);
    }
    let format: Format | null = null;
    let dtype: TileDtype | null = null;
    if (tile !== null) {
      dtype = this.checkTile(image, layer, picture, key, tile);
      format = formatOf(this.gl, dtype, tile.samples);
    }

    const name = tileName(image, key);
    const old = this.entries.get(name);
    const before = old?.held ?? null;
    let texture = before?.texture ?? null;
    if (format !== null && tile !== null) {
      const fresh = texture === null;
      texture ??= makeTexture(this.gl, false);
      try {
        this.upload(texture, format, tile);
      } catch (error) {
        if (fresh) this.gl.deleteTexture(texture);
        throw error;
      }
      this.stats.tileUploads += 1;
    }
    // from here nothing throws
    if (before !== null) {
      this.stats.tileBytes -= before.bytes;
      if (tile === null) {
        this.gl.deleteTexture(before.texture);
        this.stats.tileTextures -= 1;
      }
    }
    if (old !== undefined) this.entries.delete(name);
    let held: Entry["held"] = null;
    if (tile !== null && texture !== null && format !== null && dtype !== null) {
      held = { texture, width: tile.width, height: tile.height, samples: tile.samples, dtype, sampler: format.sampler, bytes: tile.width * tile.height * format.size };
      this.stats.tileBytes += held.bytes;
      if (before === null) this.stats.tileTextures += 1;
    }
    this.entries.set(name, { image, key: name, level: key.level, held });
    const pic = picture ?? { keys: new Set<string>(), dtype: null, samples: null };
    pic.keys.add(name);
    if (dtype !== null && tile !== null) {
      pic.dtype = dtype;
      pic.samples = tile.samples;
    }
    this.pictures.set(image, pic);
    this.evict(name);
  }

  has(image: string, key: TileKey): boolean {
    return this.entries.has(tileName(image, key));
  }

  /** The tile as a texture; `null` when the file has no such tile, `undefined` when the cache does not hold it. */
  get(image: string, key: TileKey): TileTexture | null | undefined {
    const e = this.entries.get(tileName(image, key));
    if (e === undefined) return undefined;
    return e.held;
  }

  /**
   * Says which tiles `owner` (a panel) draws: they are the newest in the order of use and are not taken out while it
   * names them. Replaces what `owner` named before.
   */
  pin(owner: string, image: string, keys: Iterable<TileKey>): void {
    const names = new Set<string>();
    for (const key of keys) {
      const name = tileName(image, key);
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
    for (const name of [...picture.keys]) this.remove(this.entries.get(name) as Entry);
  }

  summary(): TileSummary {
    return {
      images: this.pictures.size,
      tiles: this.entries.size,
      bytes: this.stats.tileBytes,
      uploads: this.stats.tileUploads,
      evictions: this.stats.tileEvictions,
      drawn: this.drawn,
    };
  }

  dispose(): void {
    for (const e of this.entries.values()) if (e.held !== null) this.gl.deleteTexture(e.held.texture);
    this.entries.clear();
    this.pictures.clear();
    this.pins.clear();
    this.stats.tileTextures = 0;
    this.stats.tileBytes = 0;
  }

  private checkKey(image: string, layer: TileLayer | undefined, key: TileKey): void {
    const at = `tile ${tileName(image, key)}`;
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
    const at = `tile ${tileName(image, key)}`;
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

  private upload(texture: WebGLTexture, format: Format, tile: DecodedTile): void {
    const g = this.gl;
    g.bindTexture(g.TEXTURE_2D, texture);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    g.texImage2D(g.TEXTURE_2D, 0, format.internal, tile.width, tile.height, 0, format.format, format.type, tile.data as ArrayBufferView<ArrayBuffer>);
    g.pixelStorei(g.UNPACK_ALIGNMENT, 4);
  }

  private remove(e: Entry): void {
    if (e.held !== null) {
      this.gl.deleteTexture(e.held.texture);
      this.stats.tileTextures -= 1;
      this.stats.tileBytes -= e.held.bytes;
    }
    this.entries.delete(e.key);
    const picture = this.pictures.get(e.image);
    if (picture === undefined) return;
    picture.keys.delete(e.key);
    if (picture.keys.size === 0) this.pictures.delete(e.image);
  }

  /** Pictures whose coarsest level stays: the most recently used first, while those tiles together take at most half the budget. */
  private residentCoarse(): Set<string> {
    const recent = new Map<string, number>();
    const coarse = new Map<string, number>();
    const coarsest = new Map<string, number>();
    let at = 0;
    for (const e of this.entries.values()) {
      at += 1;
      recent.set(e.image, at);
      let last = coarsest.get(e.image);
      if (last === undefined) {
        last = (this.layerOf(e.image)?.levels.length ?? 0) - 1;
        coarsest.set(e.image, last);
      }
      // a picture of one level has nothing coarser to fall back on: its tiles are the ordinary kind
      if (last > 0 && e.level === last && e.held !== null) coarse.set(e.image, (coarse.get(e.image) ?? 0) + e.held.bytes);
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
    if (this.stats.tileBytes <= this.budget) return;
    const named = new Set<string>();
    for (const names of this.pins.values()) for (const n of names) named.add(n);
    const resident = this.residentCoarse();
    const coarsest = new Map<string, number>();
    for (const e of this.entries.values()) {
      if (this.stats.tileBytes <= this.budget) return;
      if (e.held === null || e.key === keep || named.has(e.key)) continue;
      let last = coarsest.get(e.image);
      if (last === undefined) {
        last = (this.layerOf(e.image)?.levels.length ?? 0) - 1;
        coarsest.set(e.image, last);
      }
      if (last > 0 && e.level === last && resident.has(e.image)) continue;
      this.remove(e);
      this.stats.tileEvictions += 1;
    }
  }
}
