// gzip, with the streams of the platform (browsers and node 18 and later).

import { ProtocolError } from "./dtype";

/** The inflated bytes of a gzip stream. */
export async function gunzip(bytes: Uint8Array): Promise<Uint8Array> {
  try {
    const stream = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch (e) {
    throw new ProtocolError(`not a gzip stream: ${e instanceof Error ? e.message : String(e)}`);
  }
}

/** The bytes of a resource as the file has them (`codec` of its description). */
export async function inflate(bytes: Uint8Array, codec: "none" | "gzip"): Promise<Uint8Array> {
  return codec === "gzip" ? gunzip(bytes) : bytes;
}
