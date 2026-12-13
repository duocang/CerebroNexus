// What a tile task asks for and what it answers (docs/rebuild/tile-service.md).
// Plain data, so it crosses to a worker and back.

/** The sample types of a `tiled` picture (manifest `dtype`). */
export type SampleType = "u8" | "u16" | "u32" | "i8" | "i16" | "i32" | "f32";

export type SampleArray =
  | Uint8Array
  | Uint16Array
  | Uint32Array
  | Int8Array
  | Int16Array
  | Int32Array
  | Float32Array;

/**
 * How to read the chunks of one tile response: the picture's `dtype`,
 * `samples` and `byte_order`, and the level's `compression`, `predictor`,
 * `strips`, `strip_h`, `tile_w` and `tile_h`, plus where the tile is.
 */
export interface TileSpec {
  dtype: SampleType;
  /** Samples per pixel: 1, or 3 or 4 for a colour (`rgb`) picture. */
  samples: 1 | 3 | 4;
  byteOrder: "little" | "big";
  /** TIFF compression number (1 for Zarr, which R has already decoded). */
  compression: number;
  predictor: 1 | 2;
  /** Strips in a virtual tile; 1 for real tiles. */
  strips: number;
  stripHeight: number;
  tileWidth: number;
  tileHeight: number;
  /** Size of the level: edge tiles of a strip level are shorter. */
  levelWidth: number;
  levelHeight: number;
  /** Row of the tile (not the column: strip levels have one column). */
  row: number;
}

/** The pixels of one channel's tile, rows from the top, samples interleaved. */
export interface DecodedTile {
  width: number;
  /** Rows: `tileHeight` for a tile, the rows of the strips present for a virtual tile. */
  height: number;
  samples: 1 | 3 | 4;
  data: SampleArray;
}

/** The answer of a tile task: one entry per requested channel, `null` where the file has no tile. */
export type TileAnswer = (DecodedTile | null)[];

/** Where the JPEG 2000 decoder (OpenJPEG, built to WebAssembly) is loaded from. */
export interface J2kSource {
  /** The Emscripten script that defines `OpenJPEGWASM`. */
  script: () => Promise<string>;
  /** The module. */
  wasm: () => Promise<ArrayBuffer>;
}
