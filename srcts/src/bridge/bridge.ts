// The messages between the page and R (spec 9.1), and nothing else. The page
// asks R for a derived value and gets a Promise; it tells R what is selected,
// slowly enough that dragging a lasso does not flood the session.
import type { DatasetEntry } from "@cnx/protocol";
import type { Selection } from "@cnx/state";
import { encodeSelection } from "./selection";
import type { EncodedSelection } from "./selection";

export class BridgeError extends Error {
  override name = "BridgeError";
}

/** The part of Shiny the bridge uses; `shinyPort()` builds it from the real thing and a test supplies its own. */
export interface ShinyPort {
  onMessage(name: string, handler: (payload: unknown) => void): void;
  /** Send a value to R as an input; every call counts, even with an equal value. */
  send(name: string, value: unknown): void;
  onConnect(callback: () => void): void;
  onDisconnect(callback: () => void): void;
  /** Whether the connection is up now; a port that cannot tell leaves it out. */
  connected?(): boolean;
}

export type DeriveKind = "expr_mean" | "selection_table" | "morans_i" | "hla_network" | "hla_typing" | "trekker_image";
export const DERIVE_KINDS: readonly DeriveKind[] = ["expr_mean", "selection_table", "morans_i", "hla_network", "hla_typing", "trekker_image"];

export interface DeriveRequest {
  fingerprint: string;
  kind: DeriveKind;
  params: Record<string, unknown>;
}

/** What R made: where to fetch it (`url`) and what it is, or for `morans_i` the number (`value`). */
export type Derived = Record<string, unknown>;

export interface ViewInput {
  page: string;
  fingerprint: string;
  selection: Selection | null;
  /** Column name to colours, as in the view state. */
  palette: Record<string, string[]>;
}

export interface BridgeOptions {
  /** Wait before a view is sent; 150 by the spec. */
  debounceMs?: number;
  setTimer?: (callback: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  /** Told of every derived value asked for, once it is answered or refused (for the probe). */
  onRequest?: (request: { kind: "derive"; url: string; ok: boolean; bytes: number; ms: number; error?: string }) => void;
}

export interface Bridge {
  /** Called with the data sets R offers, now and whenever R sends the list again. */
  onDatasets(callback: (entries: DatasetEntry[]) => void): void;
  derive(request: DeriveRequest): Promise<Derived>;
  /** Tell the statistics pages what the page shows. Only the newest in 150 ms is sent, and a view equal to the last one sent is not. */
  publishView(view: ViewInput): void;
  flushView(): void;
  /** Derived values asked for and not yet answered. */
  pending(): number;
  connected(): boolean;
  /** Tells R that the page has been left idle for too long, so it ends the session (`cnx_timeout`). */
  endSession(idleSeconds: number): void;
  /** Protocol faults (a message that does not fit the spec) are reported here instead of thrown into Shiny's handler. */
  onFault(callback: (message: string) => void): void;
  close(): void;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

export function parseDatasets(payload: unknown): DatasetEntry[] {
  if (!Array.isArray(payload)) throw new BridgeError("cnx_datasets is not a list");
  return payload.map((e, i) => {
    if (!isObject(e)) throw new BridgeError(`cnx_datasets[${i}] is not an object`);
    for (const k of ["key", "label", "fingerprint", "base_url"] as const) {
      if (typeof e[k] !== "string" || e[k] === "") throw new BridgeError(`cnx_datasets[${i}].${k} is not a text`);
    }
    if ((e.base_url as string).endsWith("/")) throw new BridgeError(`cnx_datasets[${i}].base_url ends with a slash`);
    const tiles = e.static_tiles;
    if (tiles !== undefined && (!Array.isArray(tiles) || !tiles.every((key: unknown) => typeof key === "string" && /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(key)))) {
      throw new BridgeError(`cnx_datasets[${i}].static_tiles is invalid`);
    }
    return {
      key: e.key as string, label: e.label as string, fingerprint: e.fingerprint as string, base_url: e.base_url as string,
      ...(tiles === undefined ? {} : { static_tiles: tiles as string[] }),
    };
  });
}

export function createBridge(port: ShinyPort, options: BridgeOptions = {}): Bridge {
  const debounceMs = options.debounceMs ?? 150;
  const setTimer = options.setTimer ?? ((cb: () => void, ms: number) => setTimeout(cb, ms));
  const clearTimer = options.clearTimer ?? ((h: unknown) => clearTimeout(h as ReturnType<typeof setTimeout>));
  const datasetListeners: Array<(e: DatasetEntry[]) => void> = [];
  const faultListeners: Array<(m: string) => void> = [];
  const waiting = new Map<number, { resolve: (d: Derived) => void; reject: (e: Error) => void }>();
  const report = (kind: string, t0: number, error?: string) => {
    if (options.onRequest === undefined) return;
    options.onRequest({ kind: "derive", url: kind, ok: error === undefined, bytes: 0, ms: performance.now() - t0, ...(error === undefined ? {} : { error }) });
  };
  let rid = 0;
  let up = true;
  let closed = false;
  let timer: unknown = null;
  let latest: ViewInput | null = null;
  let lastSent = "";

  const fault = (message: string) => {
    if (faultListeners.length === 0) console.error(`cnx bridge: ${message}`);
    for (const f of faultListeners) f(message);
  };

  port.onMessage("cnx_datasets", (payload) => {
    if (closed) return;
    try {
      const entries = parseDatasets(payload);
      for (const f of datasetListeners) f(entries);
    } catch (e) {
      fault((e as Error).message);
    }
  });

  port.onMessage("cnx_derived", (payload) => {
    if (closed) return;
    if (!isObject(payload) || typeof payload.rid !== "number") return fault("cnx_derived has no rid");
    const w = waiting.get(payload.rid);
    if (w === undefined) return; // answered twice, or asked before a reconnect
    waiting.delete(payload.rid);
    if (typeof payload.error === "string") w.reject(new BridgeError(payload.error));
    else if (isObject(payload.res)) w.resolve(payload.res);
    else w.reject(new BridgeError("cnx_derived has neither res nor error"));
  });

  const rejectAll = (why: string) => {
    const e = new BridgeError(why);
    for (const w of waiting.values()) w.reject(e);
    waiting.clear();
  };
  port.onDisconnect(() => {
    up = false;
    rejectAll("the connection to R was lost; ask again after it is back");
  });
  port.onConnect(() => {
    up = true;
  });

  const sendView = () => {
    timer = null;
    if (latest === null) return;
    const v = latest;
    latest = null;
    const selection: EncodedSelection | null = v.selection === null ? null : encodeSelection(v.selection);
    const message = { page: v.page, fingerprint: v.fingerprint, selection, palette: v.palette };
    const key = JSON.stringify(message);
    if (key === lastSent) return;
    lastSent = key;
    port.send("cnx_view", message);
  };

  return {
    onDatasets(cb) {
      datasetListeners.push(cb);
    },
    onFault(cb) {
      faultListeners.push(cb);
    },
    derive(request) {
      if (closed) return Promise.reject(new BridgeError("the bridge is closed"));
      if (!DERIVE_KINDS.includes(request.kind)) return Promise.reject(new BridgeError(`unknown derived kind ${String(request.kind)}`));
      if (!up) return Promise.reject(new BridgeError("not connected to R"));
      const id = ++rid;
      const t0 = performance.now();
      return new Promise<Derived>((resolve, reject) => {
        waiting.set(id, {
          resolve: (d) => {
            report(request.kind, t0);
            resolve(d);
          },
          reject: (e) => {
            report(request.kind, t0, `${e.name}: ${e.message}`);
            reject(e);
          },
        });
        port.send("cnx_derive", { rid: id, fingerprint: request.fingerprint, kind: request.kind, params: request.params });
      });
    },
    publishView(view) {
      latest = view;
      if (timer !== null) clearTimer(timer);
      timer = setTimer(sendView, debounceMs);
    },
    flushView() {
      if (timer !== null) clearTimer(timer);
      sendView();
    },
    pending: () => waiting.size,
    connected: () => up,
    endSession(idleSeconds) {
      if (!closed) port.send("cnx_timeout", { idle_seconds: idleSeconds });
    },
    close() {
      closed = true;
      if (timer !== null) clearTimer(timer);
      timer = null;
      latest = null;
      rejectAll("the bridge is closed");
    },
  };
}
