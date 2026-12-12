export { ByteCache } from "./cache";
export { defaultPoolSize, WorkerPool } from "./pool";
export { createStore } from "./store";
export type { GetOptions, Store, StoreOptions, StoreRequest, StoreStats } from "./store";
export { StoreError, taskKey } from "./types";
export type { Answer, AnswerOf, Codec, FromWorker, Task, ToWorker, WorkerLike } from "./types";

/** A module worker running the worker bundle that sits beside this file. */
export function browserWorker(): Worker {
  return new Worker(new URL("./store-worker.js", import.meta.url), { type: "module" });
}
