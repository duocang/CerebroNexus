// W-12: the messages of spec 9.1 and 9.2, against the shared samples and a fake Shiny.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { BridgeError, createBridge, decodeSelection, encodeSelection, parseDatasets, ROWS_SHARE, selectionHash } from "@cnx/bridge";
import type { ShinyPort } from "@cnx/bridge";
import type { Selection } from "@cnx/state";

const SAMPLES = path.resolve(import.meta.dirname, "..", "..", "tests", "protocol-samples");
const sampleOf = async (name: string) => JSON.parse(await readFile(path.join(SAMPLES, name), "utf8")) as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const messages = await sampleOf("messages.json");

function selectionOf(n: number, rows: number[]): Selection {
  const words = new Uint32Array(Math.ceil(n / 32));
  for (const r of rows) words[r >> 5] = (words[r >> 5] as number) | (1 << (r & 31));
  return { n, words };
}
const rowsOf = (s: Selection): number[] => {
  const out: number[] = [];
  for (let i = 0; i < s.n; i++) if (((s.words[i >> 5] as number) >>> (i & 31)) & 1) out.push(i);
  return out;
};

class FakeShiny implements ShinyPort {
  handlers = new Map<string, (p: unknown) => void>();
  sent: Array<{ name: string; value: any }> = []; // eslint-disable-line @typescript-eslint/no-explicit-any
  up: Array<() => void> = [];
  down: Array<() => void> = [];
  onMessage(name: string, h: (p: unknown) => void) {
    this.handlers.set(name, h);
  }
  send(name: string, value: unknown) {
    this.sent.push({ name, value });
  }
  onConnect(cb: () => void) {
    this.up.push(cb);
  }
  onDisconnect(cb: () => void) {
    this.down.push(cb);
  }
  deliver(name: string, payload: unknown) {
    this.handlers.get(name)?.(payload);
  }
}

describe("selection encoding", () => {
  it("uses rows below 1/32 of n and a bitmap from there, and round-trips both", () => {
    const n = 3200;
    const few = selectionOf(n, Array.from({ length: n / ROWS_SHARE - 1 }, (_, i) => i * 31));
    const many = selectionOf(n, Array.from({ length: n / ROWS_SHARE }, (_, i) => i * 31));
    expect(encodeSelection(few).enc).toBe("rows");
    expect(encodeSelection(many).enc).toBe("bits");
    for (const s of [few, many, selectionOf(n, []), selectionOf(n, [n - 1]), selectionOf(33, [0, 32])]) {
      expect(rowsOf(decodeSelection(encodeSelection(s)))).toEqual(rowsOf(s));
    }
  });

  it("matches the shared samples byte for byte", () => {
    const rows = encodeSelection(selectionOf(100, [3, 5, 77]));
    expect(rows.enc).toBe("rows");
    expect(rows.data).toBe(messages.cnx_view.selection.data);
    expect(rows.hash).toBe(messages.cnx_view.selection.hash);
    const bits = encodeSelection(selectionOf(100, [0, 1, 2, 3, 64, 99]));
    expect(bits.enc).toBe("bits");
    expect(bits.data).toBe(messages.selection_bits.data);
    expect(bits.hash).toBe(messages.selection_bits.hash);
    expect(rowsOf(decodeSelection(messages.selection_bits))).toEqual([0, 1, 2, 3, 64, 99]);
  });

  it("hashes the content: equal selections equal, different ones different, stray bits beyond n ignored", () => {
    const a = selectionOf(100, [3, 5]);
    expect(selectionHash(a)).toBe(selectionHash(selectionOf(100, [5, 3])));
    expect(selectionHash(a)).not.toBe(selectionHash(selectionOf(100, [3, 6])));
    expect(selectionHash(a)).not.toBe(selectionHash(selectionOf(101, [3, 5])));
    const dirty = selectionOf(100, [3, 5]);
    dirty.words[3] = (dirty.words[3] as number) | 0xfffffff0; // bits 100.. of the last word
    expect(selectionHash(dirty)).toBe(selectionHash(a));
    expect(encodeSelection(dirty).data).toBe(encodeSelection(a).data);
  });

  it("refuses data that does not fit n", () => {
    expect(() => decodeSelection({ n: 10, enc: "rows", data: "CgAAAA==", hash: "" })).toThrow(/out of order or not below/);
    expect(() => decodeSelection({ n: 100, enc: "rows", data: "BQAAAAMAAAA=", hash: "" })).toThrow(/out of order/);
    expect(() => decodeSelection({ n: 100, enc: "bits", data: "AA==", hash: "" })).toThrow(/bytes for n/);
    expect(() => decodeSelection({ n: 4, enc: "bits", data: "/w==", hash: "" })).toThrow(/beyond n/);
    expect(() => decodeSelection({ n: 4, enc: "bits", data: "***", hash: "" })).toThrow(/base64/);
    expect(() => decodeSelection({ n: 4, enc: "zip" as "rows", data: "", hash: "" })).toThrow(/neither/);
  });

  it("handles a million rows without trouble", () => {
    const n = 1_000_000;
    const s = selectionOf(n, Array.from({ length: 500000 }, (_, i) => i * 2));
    const e = encodeSelection(s);
    expect(e.enc).toBe("bits");
    expect(decodeSelection(e).words).toEqual(s.words);
  });
});

describe("cnx_datasets", () => {
  it("accepts the sample and refuses a list that does not fit", () => {
    expect(parseDatasets(messages.cnx_datasets)).toHaveLength(2);
    expect(() => parseDatasets({})).toThrow(BridgeError);
    expect(() => parseDatasets([{ key: "a", label: "A", fingerprint: "f", base_url: "/x/" }])).toThrow(/slash/);
    expect(() => parseDatasets([{ key: "a", label: "A", fingerprint: "", base_url: "/x" }])).toThrow(/fingerprint/);
  });

  it("is passed on, again whenever R sends it again; a bad message is a fault, not an exception", () => {
    const shiny = new FakeShiny();
    const b = createBridge(shiny);
    const got: number[] = [];
    const faults: string[] = [];
    b.onDatasets((e) => got.push(e.length));
    b.onFault((m) => faults.push(m));
    shiny.deliver("cnx_datasets", messages.cnx_datasets);
    shiny.deliver("cnx_datasets", [messages.cnx_datasets[0]]);
    shiny.deliver("cnx_datasets", "nope");
    expect(got).toEqual([2, 1]);
    expect(faults).toEqual(["cnx_datasets is not a list"]);
  });
});

describe("cnx_derive", () => {
  it("sends the sample request and settles by rid, in any order", async () => {
    const shiny = new FakeShiny();
    const b = createBridge(shiny);
    const first = b.derive({ fingerprint: "f3a9c1d27b", kind: "expr_mean", params: messages.cnx_derive.params });
    const second = b.derive({ fingerprint: "f3a9c1d27b", kind: "morans_i", params: { section: "s1", gene: "A" } });
    expect(shiny.sent.map((s) => s.name)).toEqual(["cnx_derive", "cnx_derive"]);
    expect(shiny.sent[0]?.value).toEqual({ ...messages.cnx_derive, rid: 1 });
    expect(b.pending()).toBe(2);
    shiny.deliver("cnx_derived", { rid: 2, error: "no such section" });
    shiny.deliver("cnx_derived", { rid: 1, res: messages.cnx_derived_ok.res });
    expect(await first).toEqual(messages.cnx_derived_ok.res);
    await expect(second).rejects.toThrow("no such section");
    expect(b.pending()).toBe(0);
    shiny.deliver("cnx_derived", { rid: 1, res: {} }); // a second answer is ignored
  });

  it("rejects what is waiting when the connection drops, and what is asked while it is down", async () => {
    const shiny = new FakeShiny();
    const b = createBridge(shiny);
    const waiting = b.derive({ fingerprint: "f", kind: "expr_mean", params: {} });
    shiny.down.forEach((f) => f());
    await expect(waiting).rejects.toThrow(/connection to R was lost/);
    expect(b.pending()).toBe(0);
    expect(b.connected()).toBe(false);
    await expect(b.derive({ fingerprint: "f", kind: "expr_mean", params: {} })).rejects.toThrow(/not connected/);
    shiny.up.forEach((f) => f());
    const again = b.derive({ fingerprint: "f", kind: "expr_mean", params: {} });
    shiny.deliver("cnx_derived", { rid: 2, res: { url: "/u" } });
    expect(await again).toEqual({ url: "/u" });
    // an answer to a request from before the drop is not taken for a new one
    shiny.deliver("cnx_derived", { rid: 1, res: { url: "/old" } });
    expect(b.pending()).toBe(0);
  });

  it("refuses an unknown kind and answers without res or error", async () => {
    const shiny = new FakeShiny();
    const b = createBridge(shiny);
    await expect(b.derive({ fingerprint: "f", kind: "mystery" as "morans_i", params: {} })).rejects.toThrow(/unknown derived kind/);
    const p = b.derive({ fingerprint: "f", kind: "morans_i", params: {} });
    shiny.deliver("cnx_derived", { rid: 1 });
    await expect(p).rejects.toThrow(/neither res nor error/);
  });

  it("rejects everything pending when closed", async () => {
    const shiny = new FakeShiny();
    const b = createBridge(shiny);
    const p = b.derive({ fingerprint: "f", kind: "expr_mean", params: {} });
    b.close();
    await expect(p).rejects.toThrow(/closed/);
    await expect(b.derive({ fingerprint: "f", kind: "expr_mean", params: {} })).rejects.toThrow(/closed/);
  });
});

describe("cnx_view", () => {
  function timers() {
    const queue: Array<{ at: number; cb: () => void; id: number }> = [];
    let now = 0;
    let id = 0;
    return {
      set: (cb: () => void, ms: number) => {
        queue.push({ at: now + ms, cb, id: ++id });
        return id;
      },
      clear: (h: unknown) => {
        const i = queue.findIndex((q) => q.id === h);
        if (i >= 0) queue.splice(i, 1);
      },
      advance(ms: number) {
        now += ms;
        for (const q of queue.filter((x) => x.at <= now)) {
          queue.splice(queue.indexOf(q), 1);
          q.cb();
        }
      },
    };
  }
  const view = (rows: number[]) => ({ page: "projection", fingerprint: "f3a9c1d27b", selection: selectionOf(100, rows), palette: { cell_type: ["#e41a1c", "#377eb8"] } });

  it("sends the newest view once, 150 ms after the last change, in the shape of the sample", () => {
    const shiny = new FakeShiny();
    const t = timers();
    const b = createBridge(shiny, { setTimer: t.set, clearTimer: t.clear });
    b.publishView(view([1]));
    t.advance(100);
    b.publishView(view([2]));
    t.advance(100);
    expect(shiny.sent).toHaveLength(0);
    b.publishView(view([3, 5, 77]));
    t.advance(149);
    expect(shiny.sent).toHaveLength(0);
    t.advance(1);
    expect(shiny.sent).toHaveLength(1);
    expect(shiny.sent[0]?.name).toBe("cnx_view");
    expect(shiny.sent[0]?.value).toEqual(messages.cnx_view);
  });

  it("does not repeat a view that was just sent, and can be flushed", () => {
    const shiny = new FakeShiny();
    const t = timers();
    const b = createBridge(shiny, { setTimer: t.set, clearTimer: t.clear });
    b.publishView(view([3, 5, 77]));
    b.flushView();
    b.publishView(view([3, 5, 77]));
    t.advance(150);
    expect(shiny.sent).toHaveLength(1);
    b.publishView({ ...view([3, 5, 77]), selection: null });
    t.advance(150);
    expect(shiny.sent).toHaveLength(2);
    expect(shiny.sent[1]?.value.selection).toBeNull();
  });

  it("sends nothing after it is closed", () => {
    const shiny = new FakeShiny();
    const t = timers();
    const b = createBridge(shiny, { setTimer: t.set, clearTimer: t.clear });
    b.publishView(view([1]));
    b.close();
    t.advance(500);
    expect(shiny.sent).toHaveLength(0);
    vi.restoreAllMocks();
  });
});
