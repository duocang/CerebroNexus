// The main-thread side of picking: sends the spaces once, then asks questions
// and gets bitmaps (as the selection of the state module) back.
import type { Selection } from "@cnx/state";
import type { FromPick, SpaceMessage, ToPick, ViewMessage } from "./messages";
import type { Box } from "./pick";

export class PickError extends Error {
  override name = "PickError";
}

/** The part of a Web Worker the picker uses; a test can supply its own. */
export interface PickWorker {
  postMessage(message: ToPick, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: { data: FromPick }) => void) | null;
  onerror: ((event: { message?: string }) => void) | null;
}

export interface Picker {
  setSpace(space: Omit<SpaceMessage, "t">): void;
  dropSpace(id: string): void;
  /** Points not drawn (`1`) are not picked; `null` for all drawn. */
  setSkip(id: string, skip: Uint8Array | null): void;
  /** The cells inside the polygon (`x0, y0, x1, y1, ...` in panel pixels). */
  lasso(id: string, view: ViewMessage, polygon: Float32Array): Promise<Selection & { count: number }>;
  box(id: string, view: ViewMessage, box: Box): Promise<Selection & { count: number }>;
  /** The row of the point under `(x, y)` within `radius` pixels, or -1. An older hover question that is still open is answered with -2 (superseded). */
  hover(id: string, view: ViewMessage, x: number, y: number, radius: number): Promise<number>;
  close(): void;
}

export const SUPERSEDED = -2;

export function createPicker(worker: PickWorker): Picker {
  let next = 1;
  const totals = new Map<string, number>();
  const waiting = new Map<number, { resolve: (m: FromPick) => void; reject: (e: Error) => void; hover: boolean }>();

  worker.onmessage = (event) => {
    const m = event.data;
    const w = waiting.get(m.rid);
    if (w === undefined) return;
    waiting.delete(m.rid);
    if (m.t === "error") w.reject(new PickError(m.message));
    else w.resolve(m);
  };
  worker.onerror = (event) => {
    const e = new PickError(event.message ?? "the picking worker failed");
    for (const w of waiting.values()) w.reject(e);
    waiting.clear();
  };

  function ask(message: (rid: number) => ToPick, transfer: Transferable[], hover = false): Promise<FromPick> {
    const rid = next++;
    if (hover) {
      for (const [id, w] of waiting) {
        if (w.hover) {
          waiting.delete(id);
          w.resolve({ t: "hit", rid: id, row: SUPERSEDED });
        }
      }
    }
    return new Promise((resolve, reject) => {
      waiting.set(rid, { resolve, reject, hover });
      worker.postMessage(message(rid), transfer);
    });
  }

  async function bitmap(promise: Promise<FromPick>, total: number): Promise<Selection & { count: number }> {
    const m = await promise;
    if (m.t !== "bitmap") throw new PickError("unexpected answer");
    return { n: total, words: m.words, count: m.count };
  }

  return {
    setSpace(space) {
      totals.set(space.id, space.total);
      worker.postMessage({ t: "space", ...space });
    },
    dropSpace(id) {
      totals.delete(id);
      worker.postMessage({ t: "drop", id });
    },
    setSkip(id, skip) {
      worker.postMessage({ t: "skip", id, skip });
    },
    lasso(id, view, polygon) {
      return bitmap(ask((rid) => ({ t: "lasso", rid, id, polygon, ...view }), []), totals.get(id) ?? 0);
    },
    box(id, view, box) {
      return bitmap(ask((rid) => ({ t: "box", rid, id, box, ...view }), []), totals.get(id) ?? 0);
    },
    async hover(id, view, x, y, radius) {
      const m = await ask((rid) => ({ t: "hover", rid, id, x, y, radius, ...view }), [], true);
      if (m.t !== "hit") throw new PickError("unexpected answer");
      return m.row;
    },
    close() {
      const e = new PickError("the picker was closed");
      for (const w of waiting.values()) w.reject(e);
      waiting.clear();
      worker.terminate();
    },
  };
}
