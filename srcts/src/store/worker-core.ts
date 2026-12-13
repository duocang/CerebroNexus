// What a worker does with a task: fetch, inflate, decode (spec 8.5). The page
// never does any of it. `serve()` connects this to a port: a Web Worker's
// `self` in the browser, an adapter in tests.
import {
  decodeJson,
  decodeLines,
  gunzip,
  readGeneRecord,
  splitPacked,
  typedArray,
} from "@cnx/protocol";
import type { GeneRecord } from "@cnx/protocol";
import { ByteCache } from "./cache";
import { createJ2kDecoder } from "./tile-j2k";
import { decodeJpegWithBrowser } from "./tile-jpeg";
import type { JpegDecoder } from "./tile-jpeg";
import { decodeTile } from "./tile-decode";
import { parseTileResponse } from "./tile-response";
import type { DecodedTile, J2kSource } from "./tile-types";
import { StoreError } from "./types";
import type { FromWorker, Task, ToWorker } from "./types";

export interface Port {
  postMessage(message: FromWorker, transfer?: Transferable[]): void;
  onmessage: ((event: { data: ToWorker }) => void) | null;
}

export type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

export interface CoreOptions {
  fetch?: Fetcher;
  /** Bytes of inflated chunks the worker keeps for the next gene. */
  chunkBytes?: number;
  /** Turns the bytes of a picture into a bitmap; the browser's own by default. */
  decodeImage?: (bytes: Uint8Array) => Promise<ImageBitmap>;
  /** Reads the pixels of a JPEG tile; the browser's own (WebCodecs) by default. */
  decodeJpeg?: JpegDecoder;
  /**
   * Where OpenJPEG comes from, for JPEG 2000 tiles: `j2k/openjpeg_decode.js`
   * and `.wasm` beside the worker script by default. Loaded on the first such
   * tile, never before.
   */
  j2k?: J2kSource;
}

/** The address of a file of the JPEG 2000 decoder: beside the worker script. */
function besideWorker(name: string): string {
  return new URL(`./j2k/${name}`, import.meta.url).href;
}

/** What a task gives and how many bytes the main thread will hold for it. */
interface Done {
  result: unknown;
  bytes: number;
  transfer: Transferable[];
}

async function download(fetchFn: Fetcher, url: string, signal: AbortSignal): Promise<Uint8Array> {
  let res: Response;
  try {
    res = await fetchFn(url, { signal });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new StoreError(`${url}: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (!res.ok) throw new StoreError(`${url}: HTTP ${res.status}`, res.status);
  return new Uint8Array(await res.arrayBuffer());
}

function buffersOf(arrays: Iterable<ArrayBufferView>): ArrayBuffer[] {
  const out = new Set<ArrayBuffer>();
  for (const a of arrays) out.add(a.buffer as ArrayBuffer);
  return [...out];
}

export function createCore(options: CoreOptions = {}) {
  const fetchFn: Fetcher = options.fetch ?? ((url, init) => fetch(url, init));
  // inflated chunks, by url: the ones done, and the ones on their way, so two
  // genes of a chunk that arrive together download it once
  const kept = new ByteCache<Uint8Array>(options.chunkBytes ?? 64 * 1024 * 1024);
  const coming = new Map<string, Promise<Uint8Array>>();
  const own = () => new AbortController().signal;
  const j2k = createJ2kDecoder(
    options.j2k ?? {
      script: async () => new TextDecoder().decode(await download(fetchFn, besideWorker("openjpeg_decode.js"), own())),
      wasm: async () => {
        const b = await download(fetchFn, besideWorker("openjpeg_decode.wasm"), own());
        return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
      },
    },
  );
  const jpeg = options.decodeJpeg ?? decodeJpegWithBrowser;

  // A chunk is shared by the genes in it, so no one task may cancel its
  // download.
  async function chunk(url: string): Promise<Uint8Array> {
    const done = kept.get(url);
    if (done !== undefined) return done;
    const on = coming.get(url);
    if (on !== undefined) return on;
    const p = download(fetchFn, url, new AbortController().signal).then((b) => gunzip(b));
    coming.set(url, p);
    try {
      const b = await p;
      kept.set(url, b, b.byteLength);
      return b;
    } finally {
      coming.delete(url);
    }
  }

  async function run(task: Task, signal: AbortSignal): Promise<Done> {
    switch (task.kind) {
      case "array": {
        let bytes = await download(fetchFn, task.url, signal);
        if (task.codec === "gzip") bytes = await gunzip(bytes);
        const a = typedArray(task.dtype, bytes);
        return { result: a, bytes: a.byteLength, transfer: buffersOf([a]) };
      }
      case "packed": {
        let bytes = await download(fetchFn, task.url, signal);
        if (task.codec === "gzip") bytes = await gunzip(bytes);
        const parts = splitPacked(bytes, task.parts);
        return { result: parts, bytes: bytes.byteLength, transfer: buffersOf(Object.values(parts)) };
      }
      case "text": {
        let bytes = await download(fetchFn, task.url, signal);
        if (task.codec === "gzip") bytes = await gunzip(bytes);
        const lines = decodeLines(bytes);
        return { result: lines, bytes: 2 * bytes.byteLength + 16 * lines.length, transfer: [] };
      }
      case "json": {
        let bytes = await download(fetchFn, task.url, signal);
        if (task.codec === "gzip") bytes = await gunzip(bytes);
        return { result: decodeJson(bytes), bytes: 2 * bytes.byteLength, transfer: [] };
      }
      case "image": {
        const bytes = await download(fetchFn, task.url, signal);
        const decode = options.decodeImage ?? ((b: Uint8Array) => createImageBitmap(new Blob([b as Uint8Array<ArrayBuffer>])));
        const bitmap = await decode(bytes);
        return { result: bitmap, bytes: bitmap.width * bitmap.height * 4, transfer: [bitmap] };
      }
      case "tile": {
        const body = await download(fetchFn, task.url, signal);
        const answer = await decodeTile(parseTileResponse(body), task.spec, { jpeg, j2k });
        const tiles = answer.filter((t): t is DecodedTile => t !== null);
        return {
          result: answer,
          bytes: tiles.reduce((n, t) => n + t.data.byteLength, 0),
          transfer: buffersOf(tiles.map((t) => t.data)),
        };
      }
      case "gene": {
        const inflated = await chunk(task.url);
        if (signal.aborted) throw new DOMException("The request was cancelled", "AbortError");
        const rec: GeneRecord = readGeneRecord(inflated, task.offset, task.nnz);
        return {
          result: rec,
          bytes: rec.rows.byteLength + rec.values.byteLength,
          transfer: buffersOf([rec.rows, rec.values]),
        };
      }
    }
  }

  return { run };
}

/** Answers the messages of `port` until the worker is stopped. */
export function serve(port: Port, options: CoreOptions = {}): void {
  const core = createCore(options);
  const controllers = new Map<number, AbortController>();
  port.onmessage = (event) => {
    const m = event.data;
    if (m.type === "cancel") {
      controllers.get(m.id)?.abort();
      return;
    }
    const ctl = new AbortController();
    controllers.set(m.id, ctl);
    core.run(m.task, ctl.signal).then(
      (d) => {
        controllers.delete(m.id);
        port.postMessage({ type: "done", id: m.id, result: d.result, bytes: d.bytes }, d.transfer);
      },
      (e: unknown) => {
        controllers.delete(m.id);
        const aborted = ctl.signal.aborted;
        const status = e instanceof StoreError ? e.status : undefined;
        port.postMessage({
          type: "error",
          id: m.id,
          message: e instanceof Error ? e.message : String(e),
          ...(status === undefined ? {} : { status }),
          ...(aborted ? { aborted: true } : {}),
        });
      },
    );
  };
}
