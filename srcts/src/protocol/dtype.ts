// Element types of the binary arrays (spec 4.1: raw, little endian, no header).

export type Dtype = "u8" | "u16" | "u32" | "i32" | "f32" | "f64";

export type TypedArray =
  | Uint8Array
  | Uint16Array
  | Uint32Array
  | Int32Array
  | Float32Array
  | Float64Array;

/** A typed array class for each dtype. */
export interface TypedArrayOf {
  u8: Uint8Array;
  u16: Uint16Array;
  u32: Uint32Array;
  i32: Int32Array;
  f32: Float32Array;
  f64: Float64Array;
}

/** The missing value of an `i32` array (spec 4.1). */
export const NA_I32 = -2147483648;

const SIZE: Record<Dtype, number> = { u8: 1, u16: 2, u32: 4, i32: 4, f32: 4, f64: 8 };

export function elementSize(dtype: Dtype): number {
  return SIZE[dtype];
}

export function isDtype(x: unknown): x is Dtype {
  return typeof x === "string" && Object.prototype.hasOwnProperty.call(SIZE, x);
}

export class ProtocolError extends Error {
  override name = "ProtocolError";
}

const LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

/**
 * The bytes as an array of `dtype`. The array shares the buffer of `bytes`
 * when its start is aligned for the element type, and is a copy otherwise.
 */
export function typedArray<D extends Dtype>(dtype: D, bytes: Uint8Array): TypedArrayOf[D] {
  if (!LITTLE_ENDIAN) {
    throw new ProtocolError("the data format is little endian and this machine is not");
  }
  const size = SIZE[dtype];
  if (bytes.byteLength % size !== 0) {
    throw new ProtocolError(
      `${bytes.byteLength} bytes is not a whole number of ${dtype} values`,
    );
  }
  const n = bytes.byteLength / size;
  const aligned = bytes.byteOffset % size === 0;
  const buffer = aligned ? bytes.buffer : bytes.slice().buffer;
  const start = aligned ? bytes.byteOffset : 0;
  switch (dtype) {
    case "u8":
      return new Uint8Array(buffer, start, n) as TypedArrayOf[D];
    case "u16":
      return new Uint16Array(buffer, start, n) as TypedArrayOf[D];
    case "u32":
      return new Uint32Array(buffer, start, n) as TypedArrayOf[D];
    case "i32":
      return new Int32Array(buffer, start, n) as TypedArrayOf[D];
    case "f32":
      return new Float32Array(buffer, start, n) as TypedArrayOf[D];
    case "f64":
      return new Float64Array(buffer, start, n) as TypedArrayOf[D];
    default:
      throw new ProtocolError(`unknown dtype ${String(dtype)}`);
  }
}
