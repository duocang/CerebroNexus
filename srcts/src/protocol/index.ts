// The protocol module: the types of the manifest, the resource descriptions and
// the control messages, and the binary decoding (spec 8.2). The decoders come
// with W-02; this file holds what both entries need to be built.

/** The version of the data format this front end reads (manifest `format`). */
export const PROTOCOL_VERSION = 1;

/** Says which application is running and which protocol it speaks. */
export function describeEntry(app: "viewer" | "builder"): string {
  const parts: string[] = [];
  for (const word of ["cerebro", app, `protocol-${PROTOCOL_VERSION}`]) {
    parts.push(word.toUpperCase());
  }
  return parts.join(" ");
}
