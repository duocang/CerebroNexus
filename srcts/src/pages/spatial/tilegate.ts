// The tile requests of a whole page share one limit (`MAX_INFLIGHT`, VIV-1020): the same gate is handed to every
// `TileSource`. Jobs wait in one queue and the one with the smallest `priority` goes first; a job takes a place only
// when it starts and gives it back when it ends, however it ends.
import { MAX_INFLIGHT } from "@cnx/render";

export interface GateJob {
  /** Smaller goes first. The owner may change it while the job waits. */
  priority: number;
  /** Starts the work; the place is held until the promise settles. It must not throw. */
  start(): Promise<void>;
}

export class TileGate {
  private readonly queue: GateJob[] = [];
  private running = 0;
  private most = 0;

  constructor(readonly limit: number = MAX_INFLIGHT) {
    if (!Number.isInteger(limit) || limit < 1) throw new RangeError("the gate's limit must be a positive integer");
  }

  /** Jobs running now. */
  get inflight(): number {
    return this.running;
  }

  /** The most jobs that ever ran at once. */
  get peak(): number {
    return this.most;
  }

  get queued(): number {
    return this.queue.length;
  }

  add(job: GateJob): void {
    this.queue.push(job);
    this.pump();
  }

  /** Takes a job that has not started out of the queue; false when it is not there (it started, or was taken out). */
  remove(job: GateJob): boolean {
    const at = this.queue.indexOf(job);
    if (at < 0) return false;
    this.queue.splice(at, 1);
    return true;
  }

  private pump(): void {
    while (this.running < this.limit && this.queue.length > 0) {
      let best = 0;
      for (let i = 1; i < this.queue.length; i++) {
        if ((this.queue[i] as GateJob).priority < (this.queue[best] as GateJob).priority) best = i;
      }
      const [job] = this.queue.splice(best, 1) as [GateJob];
      this.running++;
      this.most = Math.max(this.most, this.running);
      const release = (): void => {
        this.running--;
        this.pump();
      };
      job.start().then(release, release);
    }
  }
}
