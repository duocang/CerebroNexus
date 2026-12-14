// VIV-13i: the page waits for its tile sources before it saves a picture (`tilesettle.ts`), with fakes for the sources
// and the renderer.
import { describe, expect, it, vi } from "vitest";
import { settleTiles, SETTLE_LIMIT_MS } from "../src/pages/spatial/tilesettle";

describe("settleTiles", () => {
  it("draws only after the sources are idle, and says the views are complete when no tile is missing", async () => {
    const events: string[] = [];
    let release: () => void = () => undefined;
    const idle = new Promise<void>((resolve) => {
      release = resolve;
    });
    let missing = 3;
    const done = settleTiles({
      idle: () => idle.then(() => void events.push("idle")),
      waiting: () => missing,
      flush: () => void events.push("flush"),
    });
    await Promise.resolve();
    expect(events).toEqual([]);
    // the last tiles come, then the source reports it has nothing left
    missing = 0;
    release();
    const r = await done;
    expect(events).toEqual(["idle", "flush"]);
    expect(r).toEqual({ complete: true, waiting: 0, timedOut: false });
  });

  it("says the views are incomplete when a tile that was asked for never came (a failed request)", async () => {
    const r = await settleTiles({ idle: () => Promise.resolve(), waiting: () => 2, flush: () => undefined });
    expect(r).toEqual({ complete: false, waiting: 2, timedOut: false });
  });

  it("stops waiting at the limit, draws what there is, and says so", async () => {
    vi.useFakeTimers();
    try {
      const flush = vi.fn();
      const done = settleTiles({ idle: () => new Promise<void>(() => undefined), waiting: () => 5, flush });
      await vi.advanceTimersByTimeAsync(SETTLE_LIMIT_MS - 1);
      expect(flush).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(await done).toEqual({ complete: false, waiting: 5, timedOut: true });
      expect(flush).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("takes a limit of its own and leaves no timer behind when the sources are idle", async () => {
    vi.useFakeTimers();
    try {
      const done = settleTiles({ idle: () => Promise.resolve(), waiting: () => 0, flush: () => undefined, limitMs: 50 });
      expect(await done).toEqual({ complete: true, waiting: 0, timedOut: false });
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});
