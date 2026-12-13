import type { WorkerLike } from "./types";
export { ByteCache } from "./cache";
export { defaultPoolSize, WorkerPool } from "./pool";
export { createStore } from "./store";
export type { GetOptions, Store, StoreOptions, StoreRequest, StoreStats } from "./store";
export { StoreError, taskKey } from "./types";
export { parseTileResponse } from "./tile-response";
export type { DecodedTile, J2kSource, SampleArray, SampleType, TileAnswer, TileSpec } from "./tile-types";
export type { Answer, AnswerOf, Codec, FromWorker, Task, ToWorker, WorkerLike } from "./types";

/** A module worker running the worker bundle that sits beside this file. */
export function browserWorker(): WorkerLike {
  // a Web Worker has the members the pool uses, with the browser's own event types
  return new Worker(new URL("./store-worker.js", import.meta.url), { type: "module" }) as unknown as WorkerLike;
}
