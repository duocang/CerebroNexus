// What a `TileLayer` must hold before any renderer draws it (VIV-13, contracts "Tile layer"): a picture with a field
// missing or out of range is refused with a `RenderError` that names the field, not drawn with a default. Both
// renderers call this when a panel is given a layer (the WebGL2 one in `setPanel`, the Canvas 2D one the same way).
import { COLORMAP_NAMES } from "./colormaps";
import { RenderError } from "./palette";
import type { TileDtype, TileLayer } from "./tiletypes";

export const TILE_DTYPES: readonly TileDtype[] = ["u8", "u16", "u32", "i8", "i16", "i32", "f32"];

const SIDES = ["both", "left", "right"];

const isCount = (v: unknown, min: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** Throws `RenderError` unless every field the drawing reads is there and in range. */
export function checkTileLayer(layer: TileLayer): void {
  if (typeof layer !== "object" || layer === null) throw new RenderError("a tile layer is not an object");
  const name = typeof layer.id === "string" && layer.id !== "" ? `tile layer "${layer.id}"` : "tile layer";
  const bad: (what: string) => never = (what) => {
    throw new RenderError(`${name}: ${what}`);
  };
  if (typeof layer.id !== "string" || layer.id === "") bad("id is missing");

  const m = layer.matrix as readonly unknown[] | undefined;
  if (!Array.isArray(m) || m.length !== 6 || !m.every(isNum)) bad("matrix needs six finite numbers");
  const [a, b, c, d] = m as number[];
  if ((a as number) * (d as number) - (b as number) * (c as number) === 0) bad("matrix is singular");
  if (!isNum(layer.opacity) || layer.opacity < 0 || layer.opacity > 1) bad("opacity must be a number from 0 to 1");
  if (!isCount(layer.width, 1) || !isCount(layer.height, 1)) bad("width and height must be positive whole numbers");
  if (!TILE_DTYPES.includes(layer.dtype)) bad(`dtype is ${JSON.stringify(layer.dtype)}, not one of ${TILE_DTYPES.join(", ")}`);
  if (typeof layer.rgb !== "boolean") bad("rgb is missing");
  if (layer.rgb && layer.dtype !== "u8" && layer.dtype !== "u16") bad(`a colour picture has 8 or 16 bit samples, not ${layer.dtype}`);

  const levels = layer.levels;
  if (!Array.isArray(levels) || levels.length === 0) bad("levels is missing or empty");
  levels.forEach((lv, i) => {
    if (typeof lv !== "object" || lv === null || !isCount(lv.width, 1) || !isCount(lv.height, 1) || !isCount(lv.tileW, 1) || !isCount(lv.tileH, 1)) {
      bad(`level ${i} needs width, height, tileW and tileH, positive whole numbers`);
    }
    const before = levels[i - 1];
    if (before !== undefined && (lv.width > before.width || lv.height > before.height)) bad(`level ${i} is larger than level ${i - 1}`);
  });
  const top = levels[0] as TileLayer["levels"][number];
  if (top.width !== layer.width || top.height !== layer.height) bad(`level 0 is ${top.width} x ${top.height}, the picture ${layer.width} x ${layer.height}`);

  const channels = layer.channels;
  if (!Array.isArray(channels) || channels.length === 0) bad("channels is missing or empty");
  const seen = new Set<number>();
  for (const ch of channels) {
    if (typeof ch !== "object" || ch === null || !isCount(ch.index, 0)) bad("a channel needs an index, a whole number from 0");
    if (seen.has(ch.index)) bad(`channel ${ch.index} is listed twice`);
    seen.add(ch.index);
    if (typeof ch.visible !== "boolean") bad(`channel ${ch.index}: visible is missing`);
    if (!SIDES.includes(ch.side)) bad(`channel ${ch.index}: side is ${JSON.stringify(ch.side)}, not one of ${SIDES.join(", ")}`);
    if (layer.rgb) continue;
    if (!isNum(ch.min) || !isNum(ch.max) || !(ch.min < ch.max)) bad(`channel ${ch.index}: min must be a number below max (min ${String(ch.min)}, max ${String(ch.max)})`);
    if (ch.colormap === null) {
      if (typeof ch.color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(ch.color)) bad(`channel ${ch.index}: color must be #rrggbb when there is no colormap`);
    } else if (!COLORMAP_NAMES.includes(ch.colormap)) {
      bad(`channel ${ch.index}: colormap is ${JSON.stringify(ch.colormap)}, not null or one of ${COLORMAP_NAMES.join(", ")}`);
    }
  }
  if (layer.rgb && (channels.length !== 1 || (channels[0] as { index: number }).index !== 0)) bad("a colour picture has one channel, number 0");

  const plane = layer.plane as TileLayer["plane"] | undefined;
  if (typeof plane !== "object" || plane === null || !isCount(plane.z, 0) || !isCount(plane.t, 0)) bad("plane needs z and t, whole numbers from 0");
  if (layer.split !== undefined && (typeof layer.split !== "object" || layer.split === null || !isNum(layer.split.x))) bad("split needs a finite x");
}
