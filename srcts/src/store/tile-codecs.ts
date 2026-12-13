// The byte codecs of TIFF tiles: LZW, PackBits, Deflate, the horizontal
// predictor, and the turn of bytes into samples (spec 8.5). Every decoder is
// given the number of bytes the tile should have and never produces more, so a
// damaged tile cannot grow without limit.
import { StoreError } from "./types";
import type { SampleArray, SampleType } from "./tile-types";

/** TIFF LZW: MSB-first codes of 9 to 12 bits with "early change" widths. */
export function lzwDecode(input: Uint8Array, maxOut: number): Uint8Array {
  const prefix = new Int32Array(4096);
  const suffix = new Uint8Array(4096);
  const first = new Uint8Array(4096);
  const lengths = new Int32Array(4096);
  for (let i = 0; i < 256; i++) {
    prefix[i] = -1;
    suffix[i] = i;
    first[i] = i;
    lengths[i] = 1;
  }
  const out = new Uint8Array(maxOut);
  let n = 0;
  let bit = 0;
  let width = 9;
  let next = 258;
  let old = -1;
  const total = input.length * 8;
  const emit = (code: number): void => {
    const len = lengths[code] as number;
    let at = n + len - 1;
    for (let c = code; c >= 0; c = prefix[c] as number) {
      if (at < maxOut) out[at] = suffix[c] as number;
      at--;
    }
    n = Math.min(maxOut, n + len);
  };
  const add = (from: number, byte: number): void => {
    if (next >= 4096) return;
    prefix[next] = from;
    suffix[next] = byte;
    first[next] = first[from] as number;
    lengths[next] = (lengths[from] as number) + 1;
    next++;
    if (next + 1 >= 1 << width && width < 12) width++;
  };
  while (bit + width <= total && n < maxOut) {
    const at = bit >> 3;
    const word = ((input[at] as number) << 16) | ((input[at + 1] ?? 0) << 8) | (input[at + 2] ?? 0);
    const code = (word >> (24 - (bit & 7) - width)) & ((1 << width) - 1);
    bit += width;
    if (code === 257) break;
    if (code === 256) {
      width = 9;
      next = 258;
      old = -1;
      continue;
    }
    if (old < 0) {
      if (code > 255) break;
      emit(code);
      old = code;
      continue;
    }
    if (code < next) {
      emit(code);
      add(old, first[code] as number);
    } else if (code === next) {
      add(old, first[old] as number);
      emit(code);
    } else {
      break; // a damaged stream: keep what was decoded
    }
    old = code;
  }
  return out.subarray(0, n);
}

export function packbitsDecode(input: Uint8Array, maxOut: number): Uint8Array {
  const out = new Uint8Array(maxOut);
  let o = 0;
  let i = 0;
  while (i < input.length && o < maxOut) {
    let header = input[i++] as number;
    if (header > 127) header -= 256;
    if (header >= 0) {
      const n = Math.min(header + 1, input.length - i, maxOut - o);
      out.set(input.subarray(i, i + n), o);
      o += n;
      i += header + 1;
    } else if (header !== -128) {
      if (i >= input.length) break;
      const n = Math.min(1 - header, maxOut - o);
      out.fill(input[i++] as number, o, o + n);
      o += n;
    }
  }
  return out.subarray(0, o);
}

/** zlib (TIFF compression 8 and 32946) with the platform's `DecompressionStream`. */
export async function inflateZlib(input: Uint8Array, maxOut: number): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new StoreError("This browser cannot decompress Deflate tiles.");
  }
  const out = new Uint8Array(maxOut);
  let n = 0;
  try {
    const stream = new Blob([input as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const take = Math.min(value.byteLength, maxOut - n);
      out.set(value.subarray(0, take), n);
      n += take;
      if (n >= maxOut) {
        await reader.cancel();
        break;
      }
    }
  } catch (e) {
    throw new StoreError(`a Deflate tile is damaged: ${e instanceof Error ? e.message : String(e)}`);
  }
  return out.subarray(0, n);
}

const SIZE: Record<SampleType, number> = { u8: 1, i8: 1, u16: 2, i16: 2, u32: 4, i32: 4, f32: 4 };
const HOST_LITTLE = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

export function sampleSize(dtype: SampleType): number {
  return SIZE[dtype];
}

/** The bytes as samples of this machine's byte order; a copy, so it owns its buffer. */
export function toSamples(bytes: Uint8Array, dtype: SampleType, little: boolean): SampleArray {
  const size = SIZE[dtype];
  const count = Math.floor(bytes.byteLength / size);
  const copy = new Uint8Array(count * size);
  copy.set(bytes.subarray(0, count * size));
  if (size > 1 && little !== HOST_LITTLE) {
    // swap in place, element by element
    for (let i = 0; i < copy.length; i += size) {
      for (let a = i, b = i + size - 1; a < b; a++, b--) {
        const t = copy[a] as number;
        copy[a] = copy[b] as number;
        copy[b] = t;
      }
    }
  }
  switch (dtype) {
    case "u8":
      return copy;
    case "i8":
      return new Int8Array(copy.buffer);
    case "u16":
      return new Uint16Array(copy.buffer);
    case "i16":
      return new Int16Array(copy.buffer);
    case "u32":
      return new Uint32Array(copy.buffer);
    case "i32":
      return new Int32Array(copy.buffer);
    case "f32":
      return new Float32Array(copy.buffer);
  }
}

/** Undoes horizontal differencing (predictor 2): each sample adds the one before it in its row. */
export function undoPredictor(values: SampleArray, width: number, samples: number): void {
  const stride = width * samples;
  if (stride <= 0) return;
  for (let row = 0; row + stride <= values.length; row += stride) {
    for (let i = samples; i < stride; i++) {
      values[row + i] = (values[row + i] as number) + (values[row + i - samples] as number);
    }
  }
}
