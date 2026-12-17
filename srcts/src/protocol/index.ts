// The protocol module: the types of the manifest, the resource descriptions and
// the control messages, and the binary decoding (spec 8.2). It makes no
// requests; the bytes come from the store.

export { decodeJson, decodeLines, splitPacked, undelta } from "./arrays";
export type { PackedPart } from "./arrays";
export { elementSize, isDtype, NA_I32, ProtocolError, typedArray } from "./dtype";
export type { Dtype, TypedArray, TypedArrayOf } from "./dtype";
export { chunkPath, geneIndexOf, readGeneIndex, readGeneRecord } from "./expression";
export type { GeneIndex, GeneRecord } from "./expression";
export { gunzip, inflate } from "./gzip";
export { checkManifest, FORMAT_VERSION, parseManifest } from "./manifest";
export type { Manifest } from "./manifest";
export type { Recipe, Dataset as RecipeDataset, Source as RecipeSource } from "./recipe.gen";

/** An entry of the `cnx_datasets` message (spec 9.1). */
export interface DatasetEntry {
  key: string;
  label: string;
  fingerprint: string;
  /** `<prefix>/<fingerprint>`: the address of the data set's folder, no slash at the end. */
  base_url: string;
  static_tiles?: readonly string[];
}

/** Says which application is running and which protocol it speaks. */
export function describeEntry(app: "viewer" | "builder"): string {
  return `cerebro ${app} protocol-1`;
}
