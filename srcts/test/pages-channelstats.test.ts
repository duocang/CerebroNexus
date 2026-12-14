// VIV-14, the part of the channel controls that waits for tiles: the statistics of a channel from its coarsest level (only
// when the renderer holds all of it, and never a request of its own), and the value under the pointer. The tiles are a
// fixture's, the scheduler and the renderer are stand-ins that count what they are asked.
import { describe, expect, it, vi } from "vitest";
import { channelStats, tileGrid } from "@cnx/derive";
import type { DecodedTile, TileKey } from "@cnx/render";
import { ChannelReader, PointerReadout } from "../src/pages/spatial/channelstats";
import { fourChannelU16 } from "./helpers/tile-fixture";

const f = fourChannelU16();
const levels = f.layer.levels;
const COARSE = levels.length - 1;
const idOf = (k: TileKey): string => `${k.level}/${k.x}/${k.y}/${k.z}/${k.t}/${k.channel}`;

/** A reader over the fixture's tiles of which `held` are in the renderer. */
function rig(held: Set<string>, opts: { fail?: Set<string> } = {}) {
  const asked: string[] = [];
  const changed = vi.fn();
  const reader = new ChannelReader({
    levels,
    dtype: "u16",
    decoded: (k): Promise<DecodedTile | null> => {
      asked.push(idOf(k));
      if (opts.fail?.has(idOf(k))) return Promise.reject(new Error(`tile ${idOf(k)} is not here`));
      return Promise.resolve(f.tile(k));
    },
    has: (k) => held.has(idOf(k)),
    changed,
  });
  return { reader, asked, changed };
}
const coarse = (channel: number) => f.keys(COARSE, [channel]);
const settle = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

describe("the statistics of a channel", () => {
  it("are those of its coarsest level, worked out when the renderer holds every tile of it", async () => {
    const held = new Set(coarse(1).map(idOf));
    const { reader, asked, changed } = rig(held);
    reader.refresh([1], { z: 0, t: 0 });
    await settle();
    const level = levels[COARSE]!;
    const want = channelStats(level, "u16", (x, y) => f.tile({ level: COARSE, x, y, z: 0, t: 0, channel: 1 }));
    expect(want).not.toBeNull();
    expect(reader.of(1, { z: 0, t: 0 })).toEqual(want);
    expect(asked).toHaveLength(tileGrid(level).cols * tileGrid(level).rows);
    expect(changed).toHaveBeenCalledTimes(1);
    expect(reader.of(0, { z: 0, t: 0 })).toBeUndefined();
  });

  it("wait while a tile of the coarsest level is missing, and are not worked out twice", async () => {
    const keys = coarse(0);
    const held = new Set(keys.slice(0, -1).map(idOf));
    const { reader, asked } = rig(held);
    expect(keys.length).toBeGreaterThan(1);
    reader.refresh([0], { z: 0, t: 0 });
    await settle();
    expect(asked).toEqual([]);
    expect(reader.of(0, { z: 0, t: 0 })).toBeUndefined();
    held.add(idOf(keys[keys.length - 1]!));
    reader.refresh([0], { z: 0, t: 0 });
    reader.refresh([0], { z: 0, t: 0 });
    await settle();
    reader.refresh([0], { z: 0, t: 0 });
    await settle();
    expect(asked).toHaveLength(keys.length);
    expect(reader.of(0, { z: 0, t: 0 })).toBeDefined();
  });

  it("are of each plane on its own", async () => {
    const held = new Set([...coarse(2).map(idOf), ...f.keys(COARSE, [2], { z: 1, t: 0 }).map(idOf)]);
    const { reader } = rig(held);
    reader.refresh([2], { z: 0, t: 0 });
    reader.refresh([2], { z: 1, t: 0 });
    await settle();
    const a = reader.of(2, { z: 0, t: 0 });
    const b = reader.of(2, { z: 1, t: 0 });
    expect(a).toBeDefined();
    expect(b).toBeDefined();
    // the checkerboard's phase moves with Z, so the two planes' pixels differ somewhere
    expect(a?.hist.counts).not.toEqual(b?.hist.counts);
  });

  it("say what went wrong, ask for nothing more, and are tried again after `retry`", async () => {
    const keys = coarse(3);
    const held = new Set(keys.map(idOf));
    const fail = new Set([idOf(keys[0]!)]);
    const { reader, asked, changed } = rig(held, { fail });
    reader.refresh([3], { z: 0, t: 0 });
    await settle();
    expect(reader.of(3, { z: 0, t: 0 })).toBeUndefined();
    expect([...reader.errors.value.values()][0]).toMatch(/is not here/);
    const before = asked.length;
    reader.refresh([3], { z: 0, t: 0 });
    await settle();
    expect(asked).toHaveLength(before);
    fail.clear();
    reader.retry();
    reader.refresh([3], { z: 0, t: 0 });
    await settle();
    expect(reader.of(3, { z: 0, t: 0 })).toBeDefined();
    expect(changed).toHaveBeenCalledTimes(2);
  });

  it("are not made for a channel the file has no tile of", async () => {
    const keys = coarse(0);
    const { reader } = rig(new Set(keys.map(idOf)));
    const none = new ChannelReader({ levels, dtype: "u16", decoded: () => Promise.resolve(null), has: (k) => keys.some((x) => idOf(x) === idOf(k)), changed: () => undefined });
    none.refresh([0], { z: 0, t: 0 });
    await settle();
    expect(none.of(0, { z: 0, t: 0 })).toBeUndefined();
    expect(none.errors.value.size).toBe(0);
    expect(reader).toBeDefined();
  });
});

describe("the value under the pointer", () => {
  const sample = (key: { level: number; channel: number }, x: number, y: number): number => f.pixel({ ...key, z: 0, t: 0 }, x, y)[0] as number;

  it("is read from the finest level the renderer holds for each channel, and only from tiles it holds", async () => {
    // channel 0 has its coarsest level and the tile of level 0 at pixel (310, 70); channel 1 only the coarsest level
    const l0 = { level: 0, x: 1, y: 0, z: 0, t: 0, channel: 0 };
    const held = new Set([...coarse(0).map(idOf), ...coarse(1).map(idOf), idOf(l0)]);
    const { reader, asked } = rig(held);
    const u = (310 + 0.5) / 600;
    const v = (70 + 0.5) / 400;
    const got = await reader.read(u, v, [0, 1], { z: 0, t: 0 });
    expect(got[0]).toEqual({ channel: 0, value: sample({ level: 0, channel: 0 }, 310, 70) });
    // channel 1 comes from level 2 (150 x 100): pixel (155, 35) of it, which is the value of level 0's pixel (620 / 4 ...)
    expect(got[1]?.value).toBe(sample({ level: 2, channel: 1 }, 77, 17));
    expect(asked.every((id) => held.has(id))).toBe(true);
    // a channel with nothing held reads as null
    expect((await reader.read(u, v, [2], { z: 0, t: 0 }))[0]).toEqual({ channel: 2, value: null });
  });

  it("is only shown for the place the pointer is at now", async () => {
    let release: (v: { channel: number; value: number | null }[]) => void = () => undefined;
    const slow = new Promise<{ channel: number; value: number | null }[]>((r) => (release = r));
    const fast = [{ channel: 0, value: 7 }];
    const readout = new PointerReadout({
      read: (u) => (u === 0.1 ? slow : Promise.resolve(fast)),
    });
    readout.moveTo({ u: 0.1, v: 0.1 }, [0], { z: 0, t: 0 });
    readout.moveTo({ u: 0.2, v: 0.2 }, [0], { z: 0, t: 0 });
    await settle();
    expect(readout.values.value).toEqual(fast);
    release([{ channel: 0, value: 1 }]);
    await settle();
    expect(readout.values.value).toEqual(fast);
    readout.moveTo(null, [0], { z: 0, t: 0 });
    expect(readout.values.value).toBeNull();
    readout.moveTo({ u: 0.2, v: 0.2 }, [], { z: 0, t: 0 });
    expect(readout.values.value).toBeNull();
  });
});
