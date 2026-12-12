export { boxBitmap, buildGrid, lassoBitmap, nearest, pointInPolygon } from "./pick";
export type { Box, Grid, PickResult, PointSet } from "./pick";
export { createPicker, PickError, SUPERSEDED } from "./picker";
export type { PickWorker, Picker } from "./picker";
export type { FromPick, SpaceMessage, ToPick, ViewMessage } from "./messages";
export { servePick } from "./worker-core";
export type { Port } from "./worker-core";

/** A module worker running the worker bundle that sits beside this file. */
export function browserPickWorker(): Worker {
  return new Worker(new URL("./pick-worker.js", import.meta.url), { type: "module" });
}
