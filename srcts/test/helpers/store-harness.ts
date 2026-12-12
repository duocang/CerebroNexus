// A static server with counters and faults for the files of the sample, and
// workers that run the store's worker bundle on node threads.
import { build } from "esbuild";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { mkdtemp } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import type { FromWorker, ToWorker, WorkerLike } from "@cnx/store";

export const SAMPLES = path.resolve(import.meta.dirname, "..", "..", "..", "tests", "protocol-samples");

export interface Server {
  url: string;
  /** Requests seen, by path. */
  hits: Map<string, number>;
  /** Connections closed by the client before the answer was complete, by path. */
  dropped: Map<string, number>;
  /** The next `n` requests of a path answer with HTTP `status`. */
  fail(pathname: string, status: number, n?: number): void;
  /** Every request of a path waits `ms` first. */
  delay(pathname: string, ms: number): void;
  close(): Promise<void>;
}

export async function startServer(root = SAMPLES): Promise<Server> {
  const hits = new Map<string, number>();
  const dropped = new Map<string, number>();
  const faults = new Map<string, { status: number; left: number }>();
  const delays = new Map<string, number>();
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent((req.url ?? "/").split("?")[0] ?? "/");
    hits.set(pathname, (hits.get(pathname) ?? 0) + 1);
    let done = false;
    res.on("close", () => {
      if (!done) dropped.set(pathname, (dropped.get(pathname) ?? 0) + 1);
    });
    const send = async () => {
      const f = faults.get(pathname);
      if (f !== undefined && f.left > 0) {
        f.left--;
        res.statusCode = f.status;
        done = true;
        res.end("fault");
        return;
      }
      const file = path.join(root, pathname);
      if (!file.startsWith(root)) {
        res.statusCode = 403;
        done = true;
        res.end();
        return;
      }
      try {
        await stat(file);
      } catch {
        res.statusCode = 404;
        done = true;
        res.end();
        return;
      }
      const s = createReadStream(file);
      s.on("end", () => {
        done = true;
      });
      s.pipe(res);
    };
    const wait = delays.get(pathname) ?? 0;
    if (wait > 0) setTimeout(() => void send(), wait);
    else void send();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = (server.address() as AddressInfo).port;
  return {
    url: `http://127.0.0.1:${port}`,
    hits,
    dropped,
    fail(pathname, status, n = 1) {
      faults.set(pathname, { status, left: n });
    },
    delay(pathname, ms) {
      delays.set(pathname, ms);
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Bundles the worker for node once and gives a factory for workers. */
export async function nodeWorkerFactory(): Promise<{ create: () => WorkerLike; cleanup: () => void; threads: Worker[] }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cnx-worker-"));
  const file = path.join(dir, "node-worker.mjs");
  await build({
    entryPoints: [path.resolve(import.meta.dirname, "node-worker.ts")],
    outfile: file,
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node20",
    logLevel: "warning",
    alias: { "@cnx": path.resolve(import.meta.dirname, "..", "..", "src") },
  });
  const threads: Worker[] = [];
  return {
    threads,
    create() {
      const w = new Worker(file);
      threads.push(w);
      const like: WorkerLike = {
        postMessage: (m: ToWorker, transfer) => w.postMessage(m, transfer as unknown as never[]),
        terminate: () => void w.terminate(),
        onmessage: null,
        onerror: null,
      };
      w.on("message", (data: FromWorker) => like.onmessage?.({ data }));
      w.on("error", (e) => like.onerror?.({ message: e.message }));
      return like;
    },
    cleanup() {
      for (const w of threads) void w.terminate();
    },
  };
}
