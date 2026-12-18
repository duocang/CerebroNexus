import type { WorkerLike } from "./types";

/** A module worker running the worker bundle that sits beside this file. */
export function browserWorker(): WorkerLike {
  // a Web Worker has the members the pool uses, with the browser's own event types
  return new Worker(new URL("./store-worker.js", import.meta.url), { type: "module" }) as unknown as WorkerLike;
}
