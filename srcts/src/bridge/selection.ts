// How a selection travels to R (spec 9.2): few rows as a list of row numbers,
// many as a bitmap; both carry a hash of the content for R's cache key.
import type { Selection } from "@cnx/state";
import { StateError } from "@cnx/state";

export interface EncodedSelection {
  n: number;
  enc: "rows" | "bits";
  /** Base64. `rows`: u32 little endian, ascending. `bits`: bit `i % 8` of byte `i >> 3` is row `i`. */
  data: string;
  hash: string;
}

/** Fewer than `n / ROWS_SHARE` selected rows are sent as `rows`. */
export const ROWS_SHARE = 32;

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function fromBase64(text: string): Uint8Array {
  let s: string;
  try {
    s = atob(text);
  } catch {
    throw new StateError("the selection data is not base64");
  }
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

const popcount = (w: number): number => {
  let v = w - ((w >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24) & 0xff;
};

/** The words with the bits at and above `n` cleared, so equal selections have equal words. */
function cleaned(sel: Selection): Uint32Array {
  const words = sel.words.slice(0, Math.ceil(sel.n / 32));
  const tail = sel.n % 32;
  if (tail !== 0 && words.length > 0) words[words.length - 1] = (words[words.length - 1] as number) & ((1 << tail) - 1) & 0xffffffff;
  return words;
}

function hashWords(words: Uint32Array, n: number): string {
  let h1 = 0x811c9dc5 ^ n;
  let h2 = 0x9747b28c + n;
  for (let i = 0; i < words.length; i++) {
    const w = words[i] as number;
    h1 = Math.imul(h1 ^ w, 0x01000193);
    h2 = Math.imul(h2 ^ (w >>> 16 | w << 16), 0x85ebca6b);
    h2 ^= h2 >>> 13;
  }
  const hex = (v: number): string => (v >>> 0).toString(16).padStart(8, "0");
  return hex(h1 ^ (h2 >>> 7)) + hex(h2 ^ (h1 >>> 11));
}

/** A 64-bit hash of the selected rows (two 32-bit lanes), as 16 hex digits. Not a secret: a key. */
export function selectionHash(sel: Selection): string {
  return hashWords(cleaned(sel), sel.n);
}

export function encodeSelection(sel: Selection): EncodedSelection {
  const words = cleaned(sel);
  let count = 0;
  for (let i = 0; i < words.length; i++) count += popcount(words[i] as number);
  const hash = hashWords(words, sel.n);
  if (count * ROWS_SHARE < sel.n) {
    const bytes = new Uint8Array(count * 4);
    const view = new DataView(bytes.buffer);
    let k = 0;
    for (let i = 0; i < words.length; i++) {
      let w = words[i] as number;
      while (w !== 0) {
        const low = w & -w;
        view.setUint32(k * 4, i * 32 + (31 - Math.clz32(low)), true);
        k++;
        w ^= low;
      }
    }
    return { n: sel.n, enc: "rows", data: toBase64(bytes), hash };
  }
  const bytes = new Uint8Array(words.length * 4);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < words.length; i++) view.setUint32(i * 4, words[i] as number, true);
  return { n: sel.n, enc: "bits", data: toBase64(bytes.subarray(0, Math.ceil(sel.n / 8))), hash };
}

export function decodeSelection(e: EncodedSelection): Selection {
  if (!Number.isInteger(e.n) || e.n < 0) throw new StateError(`selection n is not a count: ${e.n}`);
  const bytes = fromBase64(e.data);
  const words = new Uint32Array(Math.ceil(e.n / 32));
  if (e.enc === "rows") {
    if (bytes.length % 4 !== 0) throw new StateError("selection rows are not whole u32 numbers");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let last = -1;
    for (let k = 0; k < bytes.length / 4; k++) {
      const row = view.getUint32(k * 4, true);
      if (row >= e.n || row <= last) throw new StateError(`selection row ${row} is out of order or not below n = ${e.n}`);
      words[row >> 5] = (words[row >> 5] as number) | (1 << (row & 31));
      last = row;
    }
  } else if (e.enc === "bits") {
    if (bytes.length !== Math.ceil(e.n / 8)) throw new StateError(`selection bitmap has ${bytes.length} bytes for n = ${e.n}`);
    const padded = new Uint8Array(words.length * 4);
    padded.set(bytes);
    const view = new DataView(padded.buffer);
    for (let i = 0; i < words.length; i++) words[i] = view.getUint32(i * 4, true);
    const tail = e.n % 32;
    if (tail !== 0 && ((words[words.length - 1] as number) >>> tail) !== 0) throw new StateError("selection bitmap has bits beyond n");
  } else {
    throw new StateError(`selection encoding is neither rows nor bits: ${String(e.enc)}`);
  }
  return { n: e.n, words };
}
