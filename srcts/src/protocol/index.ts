// The protocol module: the types of the manifest, the resource descriptions and
// the control messages, and the binary decoding (spec 8.2). It makes no
// requests; the bytes come from the store.

export { decodeJson, decodeLines, splitPacked, undelta } from "./arrays";
export type { PackedPart } from "./arrays";
export { elementSize, isDtype, NA_I32, ProtocolError, typedArray } from "./dtype";
export type { Dtype, TypedArray, TypedArrayOf } from "./dtype";
export { chunkPath, readGeneIndex, readGeneRecord } from "./expression";
export type { GeneIndex, GeneRecord } from "./expression";
export { gunzip, inflate } from "./gzip";
export { FORMAT_VERSION, parseManifest } from "./manifest";
export type { Manifest } from "./manifest";

/** Says which application is running and which protocol it speaks. */
export function describeEntry(app: "viewer" | "builder"): string {
  return `cerebro ${app} protocol-1`;
}
