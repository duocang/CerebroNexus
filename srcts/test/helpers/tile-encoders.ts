// Encoders for the tile tests: the TIFF codecs the store decodes, written the
// simple way, so that a decoder is checked against bytes it did not make.
import { readFile } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import type { SampleArray, SampleType, TileSpec } from "@cnx/store";

/** TIFF LZW: MSB-first codes, 9 to 12 bits, early change. */
export function lzwEncode(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let acc = 0;
  let bits = 0;
  let width = 9;
  let next = 258;
  let dict = new Map<number, number>();
  const write = (code: number): void => {
    acc = (acc << width) | code;
    bits += width;
    while (bits >= 8) {
      out.push((acc >>> (bits - 8)) & 255);
      bits -= 8;
    }
    acc &= (1 << bits) - 1;
  };
  const reset = (): void => {
    dict = new Map();
    next = 258;
    width = 9;
  };
  write(256);
  let prefix = data[0] as number;
  for (let i = 1; i < data.length; i++) {
    const c = data[i] as number;
    const key = prefix * 256 + c;
    const hit = dict.get(key);
    if (hit !== undefined) {
      prefix = hit;
      continue;
    }
    write(prefix);
    dict.set(key, next++);
    if (next >= 1 << width && width < 12) width++;
    if (next >= 4093) {
      write(256);
      reset();
    }
    prefix = c;
  }
  write(prefix);
  if (next + 1 >= 1 << width && width < 12) width++;
  write(257);
  if (bits > 0) out.push((acc << (8 - bits)) & 255);
  return Uint8Array.from(out);
}

export function packbitsEncode(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < data.length) {
    let run = 1;
    while (i + run < data.length && data[i + run] === data[i] && run < 128) run++;
    if (run > 1) {
      out.push(257 - run, data[i] as number);
      i += run;
      continue;
    }
    let lit = 1;
    while (i + lit < data.length && lit < 128 && !(i + lit + 1 < data.length && data[i + lit] === data[i + lit + 1])) lit++;
    out.push(lit - 1);
    for (let k = 0; k < lit; k++) out.push(data[i + k] as number);
    i += lit;
  }
  return Uint8Array.from(out);
}

export function zlibEncode(data: Uint8Array): Uint8Array {
  return new Uint8Array(deflateSync(data));
}

const ARRAYS = {
  u8: Uint8Array,
  i8: Int8Array,
  u16: Uint16Array,
  i16: Int16Array,
  u32: Uint32Array,
  i32: Int32Array,
  f32: Float32Array,
} as const;

export function makeSamples(dtype: SampleType, n: number, seed = 1): SampleArray {
  const a = new ARRAYS[dtype](n);
  let x = seed;
  for (let i = 0; i < n; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0;
    // smooth runs with jumps, so every codec has both runs and literals
    const v = (i % 7 === 0 ? x >>> 8 : (a[i - 1] ?? 0) + (x >>> 29)) as number;
    a[i] = dtype === "f32" ? v % 100000 : v;
  }
  return a;
}

/** The stored bytes of `values` in the byte order, after horizontal differencing when `predictor` is 2. */
export function storedBytes(
  values: SampleArray,
  width: number,
  samples: number,
  little: boolean,
  predictor: 1 | 2,
): Uint8Array {
  const copy = values.slice() as SampleArray;
  if (predictor === 2) {
    const stride = width * samples;
    for (let row = 0; row + stride <= copy.length; row += stride) {
      for (let i = stride - 1; i >= samples; i--) {
        copy[row + i] = (copy[row + i] as number) - (copy[row + i - samples] as number);
      }
    }
  }
  const bytes = new Uint8Array(copy.buffer.slice(copy.byteOffset, copy.byteOffset + copy.byteLength));
  const size = copy.BYTES_PER_ELEMENT;
  const hostLittle = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
  if (size > 1 && little !== hostLittle) {
    for (let i = 0; i < bytes.length; i += size) bytes.subarray(i, i + size).reverse();
  }
  return bytes;
}

export function compress(bytes: Uint8Array, compression: number): Uint8Array {
  switch (compression) {
    case 1:
      return bytes;
    case 5:
      return lzwEncode(bytes);
    case 8:
    case 32946:
      return zlibEncode(bytes);
    case 32773:
      return packbitsEncode(bytes);
    default:
      throw new Error(`no encoder for ${compression}`);
  }
}

/** A response body (docs/rebuild/tile-service.md, section 2) of these chunks. */
export function responseBody(chunks: (Uint8Array | null)[]): Uint8Array {
  const sizes = chunks.map((c) => c?.byteLength ?? 0);
  const total = 4 + 4 * chunks.length + sizes.reduce((a, b) => a + b, 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, chunks.length, true);
  let at = 4 + 4 * chunks.length;
  chunks.forEach((c, i) => {
    view.setUint32(4 + 4 * i, sizes[i] as number, true);
    if (c !== null) out.set(c, at);
    at += sizes[i] as number;
  });
  return out;
}

export function specOf(over: Partial<TileSpec> = {}): TileSpec {
  return {
    dtype: "u16",
    samples: 1,
    byteOrder: "little",
    compression: 1,
    predictor: 1,
    strips: 1,
    stripHeight: 16,
    tileWidth: 16,
    tileHeight: 16,
    levelWidth: 40,
    levelHeight: 30,
    row: 0,
    ...over,
  };
}

/** A fixture or an asset of the tests, as text (these are data files, not source read to be matched). */
export async function readText(file: string): Promise<string> {
  return readFile(file, "utf8");
}

/** The data of a fixture as parsed JSON. */
export async function readData<T>(file: string): Promise<T> {
  return JSON.parse(await readText(file)) as T;
}
