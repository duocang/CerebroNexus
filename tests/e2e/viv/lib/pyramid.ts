// Pyramids that are not in the unit-test fixtures: a large one whose tiles are made on request (for the long scripts and
// the budget), and the one the R test TIFF holds (`tiff_test_planes`: `(7 x + 13 y + 1000 c) mod 65536`, level k takes
// every 2^k-th pixel), so a picture served by R can be checked against a formula and not against R itself.
import type { DecodedTile, TileChannel, TileKey, TileLayer, TileLevel } from "@cnx/render";
import type { TileFixture } from "../../../../srcts/test/helpers/tile-fixture";

export interface PyramidSpec {
  id: string;
  width: number;
  height: number;
  tile: number;
  levels: number;
  channels: number;
  /** The sample of channel `c` (0-based) at pixel `(x0, y0)` of level 0, below 65535 (the pad). */
  value: (c: number, x0: number, y0: number) => number;
  pad?: number;
  /** Window and colours of the channels. */
  max?: number;
}

const COLORS = ["#ff0000", "#00ff00", "#0000ff", "#ffffff", "#ffff00", "#ff00ff", "#00ffff", "#ff8000"];

export function pyramid(spec: PyramidSpec): TileFixture {
  const levels: TileLevel[] = [];
  for (let k = 0; k < spec.levels; k++) levels.push({ width: Math.ceil(spec.width / 2 ** k), height: Math.ceil(spec.height / 2 ** k), tileW: spec.tile, tileH: spec.tile });
  const channels: TileChannel[] = Array.from({ length: spec.channels }, (_, index) => ({ index, visible: true, color: COLORS[index % COLORS.length] as string, min: 0, max: spec.max ?? 60000, colormap: null, side: "both" as const }));
  const layer: TileLayer = { id: spec.id, matrix: [1, 0, 0, 1, 0, 0], opacity: 1, width: spec.width, height: spec.height, dtype: "u16", rgb: false, levels, channels, plane: { z: 0, t: 0 } };
  const pad = spec.pad ?? 65535;
  const level = (l: number): TileLevel => levels[l] as TileLevel;
  const pixel: TileFixture["pixel"] = (key, x, y) => {
    const f = 2 ** key.level;
    return [spec.value(key.channel, x * f, y * f)];
  };
  return {
    layer,
    samples: 1,
    stripped: false,
    pixel,
    pad: () => pad,
    tile(key: TileKey): DecodedTile {
      const lv = level(key.level);
      const data = new Uint16Array(lv.tileW * lv.tileH);
      const f = 2 ** key.level;
      for (let r = 0; r < lv.tileH; r++) {
        const y = key.y * lv.tileH + r;
        for (let c = 0; c < lv.tileW; c++) {
          const x = key.x * lv.tileW + c;
          data[r * lv.tileW + c] = x < lv.width && y < lv.height ? spec.value(key.channel, x * f, y * f) : pad;
        }
      }
      return { width: lv.tileW, height: lv.tileH, samples: 1, data };
    },
    keys(l, list, plane = { z: 0, t: 0 }) {
      const lv = level(l);
      const out: TileKey[] = [];
      for (const channel of list ?? channels.map((c) => c.index)) for (let y = 0; y < Math.ceil(lv.height / lv.tileH); y++) for (let x = 0; x < Math.ceil(lv.width / lv.tileW); x++) out.push({ level: l, x, y, z: plane.z, t: plane.t, channel });
      return out;
    },
  };
}

/** A large 4-channel u16 picture for the scripts: smooth enough to see, with a texture that moves with every 16 pixels. */
export function bigPicture(width: number, height: number, channels = 4, levels = 6, id = "big"): TileFixture {
  return pyramid({
    id,
    width,
    height,
    tile: 256,
    levels,
    channels,
    value: (c, x, y) => ((x >> 4) * 37 + (y >> 4) * 91 + c * 5000 + ((x + y * 3) & 255) * 40) % 60000,
  });
}

/** The picture of the TIFF `lib/make-rtiff.R` writes (the same numbers as `tiff_test_planes`). */
export function rTiffPicture(width: number, height: number, channels: number, levels: number, tile: number): TileFixture {
  return pyramid({ id: "rtiff", width, height, tile, levels, channels, pad: 0, max: 65535, value: (c, x, y) => (x * 7 + y * 13 + (c + 1) * 1000) % 65536 });
}
