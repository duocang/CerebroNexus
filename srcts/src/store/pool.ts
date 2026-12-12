// A small pool of workers. Tasks wait in one queue; at most `maxInFlight` run
// at a time; a task with an `affinity` goes to the same worker every time, so
// that the worker's own chunk cache is used (spec 8.5).
import { StoreError } from "./types";
import type { FromWorker, Task, WorkerLike } from "./types";

export interface PoolOptions {
  /** Makes one worker. */
  create: () => WorkerLike;
  /** Number of workers. */
  size: number;
  /** Tasks running at the same time over all workers. */
  maxInFlight?: number;
}

interface Pending {
  id: number;
  task: Task;
  affinity: string | undefined;
  resolve: (r: { result: unknown; bytes: number }) => void;
  reject: (e: unknown) => void;
  worker: number | null;
}

/** The size the spec asks for: logical cores minus one, at most four. */
export function defaultPoolSize(cores: number): number {
  return Math.max(1, Math.min(4, cores - 1));
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export class WorkerPool {
  private readonly workers: WorkerLike[] = [];
  private readonly load: number[] = [];
  private readonly queue: Pending[] = [];
  private readonly running = new Map<number, Pending>();
  private readonly maxInFlight: number;
  private nextId = 1;
  private closed = false;

  constructor(private readonly options: PoolOptions) {
    this.maxInFlight = options.maxInFlight ?? 8 * options.size;
    for (let i = 0; i < options.size; i++) {
      const w = options.create();
      w.onmessage = (e) => this.onMessage(i, e.data);
      w.onerror = (e) => this.onCrash(i, e.message ?? "the worker stopped");
      this.workers.push(w);
      this.load.push(0);
    }
  }

  get size(): number {
    return this.workers.length;
  }

  get queued(): number {
    return this.queue.length;
  }

  get active(): number {
    return this.running.size;
  }

  /**
   * Runs a task. `cancel()` takes a task that waits out of the queue, and tells
   * the worker to stop one that runs; the promise then rejects with an
   * `AbortError`.
   */
  run(
    task: Task,
    affinity?: string,
  ): { promise: Promise<{ result: unknown; bytes: number }>; cancel: () => void } {
    if (this.closed) return { promise: Promise.reject(new StoreError("the store is closed")), cancel() {} };
    const id = this.nextId++;
    let entry!: Pending;
    const promise = new Promise<{ result: unknown; bytes: number }>((resolve, reject) => {
      entry = { id, task, affinity, resolve, reject, worker: null };
    });
    this.queue.push(entry);
    this.pump();
    return { promise, cancel: () => this.cancel(entry) };
  }

  close(): void {
    this.closed = true;
    for (const w of this.workers) w.terminate();
    const err = new StoreError("the store is closed");
    for (const p of [...this.queue, ...this.running.values()]) p.reject(err);
    this.queue.length = 0;
    this.running.clear();
  }

  private cancel(p: Pending): void {
    const at = this.queue.indexOf(p);
    if (at >= 0) {
      this.queue.splice(at, 1);
      p.reject(abortError());
      return;
    }
    if (this.running.has(p.id) && p.worker !== null) {
      this.workers[p.worker]?.postMessage({ type: "cancel", id: p.id });
    }
  }

  private pick(p: Pending): number {
    if (p.affinity !== undefined) return hash(p.affinity) % this.workers.length;
    let best = 0;
    for (let i = 1; i < this.load.length; i++) {
      if ((this.load[i] as number) < (this.load[best] as number)) best = i;
    }
    return best;
  }

  private pump(): void {
    while (this.queue.length > 0 && this.running.size < this.maxInFlight) {
      const p = this.queue.shift() as Pending;
      const w = this.pick(p);
      p.worker = w;
      this.running.set(p.id, p);
      this.load[w] = (this.load[w] as number) + 1;
      this.workers[w]?.postMessage({ type: "run", id: p.id, task: p.task });
    }
  }

  private finish(id: number): Pending | undefined {
    const p = this.running.get(id);
    if (p === undefined) return undefined;
    this.running.delete(id);
    if (p.worker !== null) this.load[p.worker] = (this.load[p.worker] as number) - 1;
    return p;
  }

  private onMessage(_worker: number, m: FromWorker): void {
    const p = this.finish(m.id);
    if (p === undefined) return;
    if (m.type === "done") {
      p.resolve({ result: m.result, bytes: m.bytes });
    } else if (m.aborted === true) {
      p.reject(abortError());
    } else {
      p.reject(new StoreError(m.message, m.status));
    }
    this.pump();
  }

  private onCrash(worker: number, message: string): void {
    for (const p of [...this.running.values()]) {
      if (p.worker === worker) {
        this.finish(p.id);
        p.reject(new StoreError(message));
      }
    }
    this.pump();
  }
}

export function abortError(): Error {
  return new DOMException("The request was cancelled", "AbortError");
}
