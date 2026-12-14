// VIV-13a: `render` cannot import `store`, so it describes a decoded tile again; the two descriptions must stay the same shape.
import { describe, expect, it } from "vitest";
import type { DecodedTile as RenderTile, TileDtype, TileSamples } from "@cnx/render";
import { CANVAS2D_MAX_CHANNELS, MAX_INFLIGHT, MAX_TILES_PER_DRAW, TILE_BUDGET_BYTES, TILE_IMAGE_LIMIT } from "@cnx/render";
import type { DecodedTile as StoreTile, SampleArray, SampleType } from "@cnx/store";

// each direction is checked by the compiler (`npm run typecheck`); the values only keep the lines from being removed
const toRender = (t: StoreTile): RenderTile => t;
const toStore = (t: RenderTile): StoreTile => t;
const sameSamples = (a: SampleArray): TileSamples => a;
const sameDtype = (a: SampleType): TileDtype => a;
const backDtype = (a: TileDtype): SampleType => a;

describe("the render module's tile types", () => {
  it("have the shape of the store's decoded tile and sample types", () => {
    const t: StoreTile = { width: 2, height: 1, samples: 1, data: new Uint16Array(2) };
    expect(toStore(toRender(t))).toBe(t);
    expect(sameSamples(t.data)).toBe(t.data);
    expect(sameDtype("i16")).toBe(backDtype("i16"));
  });

  it("have the constants of the old Viewer", () => {
    expect([TILE_BUDGET_BYTES, MAX_TILES_PER_DRAW, MAX_INFLIGHT, TILE_IMAGE_LIMIT, CANVAS2D_MAX_CHANNELS]).toEqual([256 * 1024 * 1024, 256, 6, 4, 8]);
  });
});
