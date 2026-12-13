// The body of a tile response (docs/rebuild/tile-service.md, section 2): a
// u32 count, that many u32 byte counts, then the bytes of the chunks. All
// little endian.
import { StoreError } from "./types";

/** The chunks of a response; `null` for a chunk the file does not hold (0 bytes). */
export function parseTileResponse(body: Uint8Array): (Uint8Array | null)[] {
  if (body.byteLength < 4) throw new StoreError("a tile response is shorter than its header");
  const view = new DataView(body.buffer, body.byteOffset, body.byteLength);
  const n = view.getUint32(0, true);
  const header = 4 + 4 * n;
  if (!Number.isSafeInteger(header) || header > body.byteLength) {
    throw new StoreError(`a tile response lists ${n} chunks and is only ${body.byteLength} bytes`);
  }
  const out: (Uint8Array | null)[] = [];
  let at = header;
  for (let i = 0; i < n; i++) {
    const size = view.getUint32(4 + 4 * i, true);
    if (at + size > body.byteLength) {
      throw new StoreError(`a tile response ends before chunk ${i} does`);
    }
    out.push(size === 0 ? null : body.subarray(at, at + size));
    at += size;
  }
  if (at !== body.byteLength) {
    throw new StoreError(`a tile response has ${body.byteLength - at} bytes after its last chunk`);
  }
  return out;
}
