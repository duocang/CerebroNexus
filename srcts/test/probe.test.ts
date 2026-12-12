// W-13: the probe is a read-only window; what it returns is a copy.
import { describe, expect, it } from "vitest";
import { BridgeError, createBridge, installProbe, RequestLog } from "@cnx/bridge";
import type { ProbeSource, ShinyPort } from "@cnx/bridge";

function source(): { src: ProbeSource; state: { rows: number[]; panels: Array<{ index: number; space: string; points: number; colorBy: string }> } } {
  const state = { rows: [4, 9, 12], panels: [{ index: 0, space: "projection:umap", points: 2700, colorBy: "cell_type" }] };
  const log = new RequestLog(3);
  for (let i = 0; i < 5; i++) log.add({ kind: "array", url: `/f/${i}`, ok: true, bytes: i, ms: 1 });
  return {
    state,
    src: {
      fingerprint: () => "f3a9c1d27b",
      panels: () => state.panels,
      selectedRows: () => Uint32Array.from(state.rows),
      legend: () => [{ panel: 0, items: [{ label: "T", color: "#e41a1c", count: 1000, hidden: false }] }],
      requests: () => log.all(),
    },
  };
}

const flat = (v: unknown): boolean => {
  if (typeof v === "function") return false;
  if (v !== null && typeof v === "object") return Object.values(v).every(flat);
  return true;
};

describe("the probe", () => {
  it("answers the five questions of the spec with plain data", () => {
    const { src } = source();
    const target = {};
    const p = installProbe(src, target);
    expect((target as { __cnxProbe: unknown }).__cnxProbe).toBe(p);
    expect(Object.keys(p).sort()).toEqual(["fingerprint", "legend", "panels", "requests", "selectedRows", "version"]);
    expect(p.fingerprint()).toBe("f3a9c1d27b");
    expect(p.panels()).toEqual([{ index: 0, space: "projection:umap", points: 2700, colorBy: "cell_type" }]);
    expect(p.selectedRows()).toEqual([4, 9, 12]);
    expect(p.legend()[0]?.items[0]?.label).toBe("T");
    expect(p.requests().map((r) => r.url)).toEqual(["/f/2", "/f/3", "/f/4"]);
    for (const v of [p.panels(), p.selectedRows(), p.legend(), p.requests()]) expect(flat(v)).toBe(true);
    expect(JSON.stringify(p)).not.toContain("function");
  });

  it("hands out copies: changing an answer changes nothing", () => {
    const { src, state } = source();
    const p = installProbe(src, {});
    const panels = p.panels();
    (panels[0] as { points: number }).points = -1;
    p.selectedRows().push(99);
    p.requests()[0]!.ok = false;
    p.legend()[0]!.items.length = 0;
    expect(p.panels()[0]?.points).toBe(2700);
    expect(p.selectedRows()).toEqual([4, 9, 12]);
    expect(p.requests()[0]?.ok).toBe(true);
    expect(p.legend()[0]?.items).toHaveLength(1);
    // and it follows the page
    state.rows.push(20);
    expect(p.selectedRows()).toEqual([4, 9, 12, 20]);
  });

  it("is fixed where it is put: not replaced, changed or removed", () => {
    const { src } = source();
    const target = {} as { __cnxProbe?: unknown };
    const p = installProbe(src, target);
    expect(() => {
      target.__cnxProbe = {};
    }).toThrow(TypeError);
    expect(() => {
      delete target.__cnxProbe;
    }).toThrow(TypeError);
    expect(() => {
      (p as { version: number }).version = 2;
    }).toThrow(TypeError);
    expect(() => {
      (p as unknown as { extra: number }).extra = 1;
    }).toThrow(TypeError);
    expect(Object.isFrozen(p)).toBe(true);
    expect(Object.getOwnPropertyDescriptor(target, "__cnxProbe")).toMatchObject({ writable: false, configurable: false });
    expect(() => installProbe(src, target)).toThrow(BridgeError);
  });
});

describe("the request log", () => {
  it("keeps the newest records and gives copies", () => {
    const log = new RequestLog(2);
    log.add({ kind: "text", url: "a", ok: true, bytes: 1, ms: 1 });
    log.add({ kind: "text", url: "b", ok: true, bytes: 1, ms: 1 });
    log.add({ kind: "text", url: "c", ok: false, bytes: 0, ms: 1, error: "x" });
    const all = log.all();
    expect(all.map((r) => r.url)).toEqual(["b", "c"]);
    all[0]!.url = "zzz";
    expect(log.all()[0]?.url).toBe("b");
  });

  it("records derived values of the bridge, answered and refused", async () => {
    const handlers = new Map<string, (p: unknown) => void>();
    const port: ShinyPort = { onMessage: (n, h) => handlers.set(n, h), send: () => undefined, onConnect: () => undefined, onDisconnect: () => undefined };
    const log = new RequestLog();
    const bridge = createBridge(port, { onRequest: log.add });
    const ok = bridge.derive({ fingerprint: "f", kind: "expr_mean", params: {} });
    handlers.get("cnx_derived")?.({ rid: 1, res: { url: "/u" } });
    await ok;
    const bad = bridge.derive({ fingerprint: "f", kind: "morans_i", params: {} });
    handlers.get("cnx_derived")?.({ rid: 2, error: "no section" });
    await expect(bad).rejects.toThrow();
    const r = log.all();
    expect(r.map((x) => [x.kind, x.url, x.ok])).toEqual([["derive", "expr_mean", true], ["derive", "morans_i", false]]);
    expect(r[1]?.error).toContain("no section");
  });
});
