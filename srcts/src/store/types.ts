// What the store is asked for and what it answers (spec 8.2, 8.5).
import type { Dtype, GeneRecord, TypedArray } from "@cnx/protocol";
import type { PackedPart } from "@cnx/protocol";
import type { TileAnswer, TileSpec } from "./tile-types";

export type Codec = "none" | "gzip";

/** One resource to fetch and decode. Plain data, so it can cross to a worker. */
export type Task =
  | { kind: "array"; url: string; dtype: Dtype; codec: Codec }
  | { kind: "text"; url: string; codec: Codec }
  | { kind: "json"; url: string; codec: Codec }
  | { kind: "packed"; url: string; codec: Codec; parts: PackedPart[] }
  /** One gene of an expression chunk: `url` is the gzip chunk. */
  | { kind: "gene"; url: string; offset: number; nnz: number }
  /** A picture (PNG or JPEG), decoded in the worker. */
  | { kind: "image"; url: string }
  /** The channels of one tile of a large picture (docs/rebuild/tile-service.md): `url` is the tile address. */
  | { kind: "tile"; url: string; spec: TileSpec };

/** The answer for each kind of task. */
export interface Answer {
  array: TypedArray;
  text: string[];
  json: unknown;
  packed: Record<string, TypedArray>;
  gene: GeneRecord;
  image: ImageBitmap;
  tile: TileAnswer;
}

export type AnswerOf<T extends Task> = Answer[T["kind"]];

/** The key under which the answer of a task is kept. */
export function taskKey(t: Task): string {
  switch (t.kind) {
    case "array":
      return `array|${t.url}|${t.dtype}|${t.codec}`;
    case "text":
    case "json":
      return `${t.kind}|${t.url}|${t.codec}`;
    case "packed":
      return `packed|${t.url}|${t.codec}|${t.parts.map((p) => `${p.name}:${p.dtype}:${p.n}`).join(",")}`;
    case "gene":
      return `gene|${t.url}|${t.offset}|${t.nnz}`;
    case "image":
      return `image|${t.url}`;
    case "tile":
      // the address names the picture and the tile; the spec follows from the manifest
      return `tile|${t.url}`;
  }
}

/** A request that failed, with the HTTP status when there was one. */
export class StoreError extends Error {
  override name = "StoreError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/** Messages between the store and a worker. */
export type ToWorker =
  | { type: "run"; id: number; task: Task }
  | { type: "cancel"; id: number };

export type FromWorker =
  | { type: "done"; id: number; result: unknown; bytes: number }
  | { type: "error"; id: number; message: string; status?: number; aborted?: boolean };

/** The part of a Web Worker the pool uses; a test can supply its own. */
export interface WorkerLike {
  postMessage(message: ToWorker, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: { data: FromWorker }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}
