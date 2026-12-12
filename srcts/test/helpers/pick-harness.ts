import { build } from "esbuild";
import { mkdtemp } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Worker } from "node:worker_threads";
import type { FromPick, PickWorker, ToPick } from "@cnx/interact";

export async function pickWorkerFactory(): Promise<{ create: () => PickWorker; cleanup: () => void }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "cnx-pick-"));
  const file = path.join(dir, "pick-worker.mjs");
  await build({
    entryPoints: [path.resolve(import.meta.dirname, "pick-node-worker.ts")],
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
    create() {
      const w = new Worker(file);
      threads.push(w);
      const like: PickWorker = {
        postMessage: (m: ToPick, transfer) => w.postMessage(m, transfer as unknown as never[]),
        terminate: () => void w.terminate(),
        onmessage: null,
        onerror: null,
      };
      w.on("message", (data: FromPick) => like.onmessage?.({ data }));
      w.on("error", (e) => like.onerror?.({ message: e.message }));
      return like;
    },
    cleanup() {
      for (const w of threads) void w.terminate();
    },
  };
}

/** A small deterministic generator, so a failing case can be run again. */
export function lcg(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}
