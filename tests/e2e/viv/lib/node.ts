// The entry of the node bundle: what the runner (`harness.mjs`) imports. Built with esbuild so that the fixtures, the
// reference and the geometry are the sources of the unit tests, not copies.
export { applyEdit, IDENTITY, layerOf } from "./layer";
export type { LayerEdit } from "./layer";
export { compare, reference } from "./refs";
export type { Reference, ViewSpec } from "./refs";
export { bodyOf, pictureOf, served, servedBig, servedRTiff } from "./scenes";
export type { SceneName, ServedPicture } from "./scenes";
export { MAX_TILES_PER_DRAW, MAX_INFLIGHT, TILE_BUDGET_BYTES } from "@cnx/render";
