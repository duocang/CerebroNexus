// `store.get(task)`: the answer for a resource, as a promise. The first call
// starts the work in a worker; a call for the same resource while it runs gets
// the same promise; a call after it is done gets the kept answer until the
// cache has dropped it. A failure is not kept, so the next call tries again.
import { ByteCache } from "./cache";
import { abortError, defaultPoolSize, WorkerPool } from "./pool";
import { download } from "./download";
import { StoreError, taskKey } from "./types";
import type { AnswerOf, Task, WorkerLike } from "./types";

export interface StoreOptions {
  /** Makes one worker (a module worker running `store-worker.js` in the page). */
  createWorker: () => WorkerLike;
  /** Number of workers; default from `cores` as spec 8.5 says. */
  workers?: number;
  /** Logical cores of the machine, for the default number of workers. */
  cores?: number;
  /** Bytes of answers to keep. */
  maxBytes: number;
  maxInFlight?: number;
  /** A manifest already preloaded in the document. Consume it there while the workers start. */
  preloadedManifest?: string | null;
  /** A small manifest included with the public projection shell. */
  inlineManifest?: { url: string; text: string };
  /** Told of every task a worker ran, once it is over (for the probe and for timing). */
  onRequest?: (request: StoreRequest) => void;
}

export interface StoreRequest {
  kind: Task["kind"];
  url: string;
  ok: boolean;
  /** Bytes of the answer; 0 when it failed. */
  bytes: number;
  ms: number;
  /** The error's name and message when it failed, or when it was cancelled. */
  error?: string;
}

export interface GetOptions {
  signal?: AbortSignal;
}

export interface StoreStats {
  /** Answers kept and their bytes. */
  entries: number;
  bytes: number;
  /** Tasks sent to a worker. */
  started: number;
  /** Calls answered from the cache or from a task already running. */
  shared: number;
  evictions: number;
}

interface InFlight {
  promise: Promise<unknown>;
  waiters: number;
  cancel: () => void;
  forget: () => void;
}

export interface Store {
  get<T extends Task>(task: T, options?: GetOptions): Promise<AnswerOf<T>>;
  stats(): StoreStats;
  /** Drops every kept answer. */
  clear(): void;
  close(): void;
}

export function createStore(options: StoreOptions): Store {
  const pool = new WorkerPool({
    create: options.createWorker,
    size: options.workers ?? defaultPoolSize(options.cores ?? 2),
    ...(options.maxInFlight === undefined ? {} : { maxInFlight: options.maxInFlight }),
  });
  const cache = new ByteCache<unknown>(options.maxBytes);
  const flying = new Map<string, InFlight>();
  let manifestUrl = options.inlineManifest?.url ?? options.preloadedManifest;
  let inlineManifest = options.inlineManifest?.text;
  let started = 0;
  let shared = 0;

  function readPreloadedManifest(url: string) {
    const controller = new AbortController();
    const text = inlineManifest;
    const source = text === undefined
      ? download(fetch, url, controller.signal).then((data) => ({ data, bytes: 2 * data.byteLength }))
      : Promise.resolve({ data: text, bytes: 2 * text.length });
    return {
      promise: source.then(({ data, bytes }) => {
        try {
          const value = typeof data === "string"
            ? data.replace(/^\uFEFF/, "")
            : new TextDecoder("utf-8", { fatal: true }).decode(data);
          const result: unknown = JSON.parse(value);
          return { result, bytes };
        } catch (error) {
          throw new StoreError(error instanceof Error ? error.message : String(error));
        }
      }),
      cancel: () => controller.abort(),
    };
  }

  function start(key: string, task: Task): InFlight {
    started++;
    const affinity = task.kind === "gene" ? task.url : undefined;
    const t0 = performance.now();
    const report = (ok: boolean, bytes: number, error?: unknown) => {
      if (options.onRequest === undefined) return;
      const record: StoreRequest = { kind: task.kind, url: task.url, ok, bytes, ms: performance.now() - t0 };
      if (error !== undefined) record.error = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      options.onRequest(record);
    };
    const run = task.kind === "json" && task.codec === "none" && task.url === manifestUrl
      ? readPreloadedManifest(task.url)
      : pool.run(task, affinity);
    // `entry` may have been replaced under the same key by a later call, once
    // every waiter of this one had gone; it must then leave the new one alone
    const forget = () => {
      if (flying.get(key) === entry) flying.delete(key);
    };
    const entry: InFlight = {
      waiters: 0,
      cancel: run.cancel,
      forget,
      promise: run.promise.then(
        ({ result, bytes }) => {
          forget();
          cache.set(key, result, bytes);
          report(true, bytes);
          return result;
        },
        (e: unknown) => {
          forget();
          report(false, 0, e);
          throw e;
        },
      ),
    };
    // a task nobody waits for any more is cancelled; the rejection is expected
    entry.promise.catch(() => undefined);
    flying.set(key, entry);
    return entry;
  }

  function get<T extends Task>(task: T, opts: GetOptions = {}): Promise<AnswerOf<T>> {
    const signal = opts.signal;
    if (signal?.aborted === true) return Promise.reject(abortError());
    const key = taskKey(task);
    if (cache.has(key)) {
      shared++;
      return Promise.resolve(cache.get(key) as AnswerOf<T>);
    }
    let entry = flying.get(key);
    if (entry === undefined) entry = start(key, task);
    else shared++;
    const mine = entry;
    mine.waiters++;
    if (signal === undefined) return mine.promise as Promise<AnswerOf<T>>;
    return new Promise<AnswerOf<T>>((resolve, reject) => {
      let settled = false;
      const onAbort = () => {
        if (settled) return;
        settled = true;
        mine.waiters--;
        if (mine.waiters === 0) {
          mine.forget();
          mine.cancel();
        }
        reject(abortError());
      };
      signal.addEventListener("abort", onAbort, { once: true });
      mine.promise.then(
        (v) => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", onAbort);
          resolve(v as AnswerOf<T>);
        },
        (e: unknown) => {
          if (settled) return;
          settled = true;
          signal.removeEventListener("abort", onAbort);
          reject(e);
        },
      );
    });
  }

  return {
    get,
    stats: () => ({
      entries: cache.size,
      bytes: cache.bytes,
      started,
      shared,
      evictions: cache.evictions,
    }),
    clear: () => cache.clear(),
    close() {
      if (manifestUrl != null) {
        flying.get(taskKey({ kind: "json", codec: "none", url: manifestUrl }))?.cancel();
        manifestUrl = null;
        inlineManifest = undefined;
      }
      pool.close();
    },
  };
}
