// Arrays, text and packed files (spec 4.1, 4.3).

import { elementSize, ProtocolError, typedArray } from "./dtype";
import type { Dtype, TypedArray } from "./dtype";

/** One part of a packed file (the `parts` of its description). */
export interface PackedPart {
  name: string;
  dtype: Dtype;
  n: number;
}

/**
 * The parts of a packed file, as views of its bytes, in file order. Each part
 * starts at a multiple of its element size, so none is copied.
 */
export function splitPacked(bytes: Uint8Array, parts: readonly PackedPart[]): Record<string, TypedArray> {
  const out: Record<string, TypedArray> = {};
  let at = 0;
  for (const p of parts) {
    const size = elementSize(p.dtype);
    const end = at + p.n * size;
    if (end > bytes.byteLength) {
      throw new ProtocolError(`the packed file is shorter than its parts (${p.name})`);
    }
    out[p.name] = typedArray(p.dtype, bytes.subarray(at, end));
    at = end;
  }
  if (at !== bytes.byteLength) {
    throw new ProtocolError(`the packed file has ${bytes.byteLength - at} bytes more than its parts`);
  }
  return out;
}

/** Undoes a difference coding in place: the first value is absolute. */
export function undelta(values: Uint32Array): Uint32Array {
  for (let i = 1; i < values.length; i++) {
    values[i] = (values[i] as number) + (values[i - 1] as number);
  }
  return values;
}

/** The lines of a UTF-8 text with LF line ends; no line for the last LF. */
export function decodeLines(bytes: Uint8Array): string[] {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  if (text === "") return [];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

/** A JSON resource. */
export function decodeJson(bytes: Uint8Array): unknown {
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
}
