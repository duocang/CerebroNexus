// Node side: the pictures the fake tile service serves (the unit-test fixtures and the large ones), the manifest entry
// for each, and the body of a tile response (docs/rebuild/tile-service.md, section 2).
import { deflateSync } from "node:zlib";
import type { TileKey } from "@cnx/render";
import type { TiledPicture } from "../../../../srcts/src/pages/spatial/tilesource";
import { floatPicture, fourChannelU16, rgbPicture, rgbStripPicture, signedPicture, stripPicture } from "../../../../srcts/test/helpers/tile-fixture";
import type { TileFixture } from "../../../../srcts/test/helpers/tile-fixture";
import { bigPicture, rTiffPicture } from "./pyramid";

export interface ServedPicture {
  fixture: TileFixture;
  picture: TiledPicture;
  /** The TIFF compression number the bodies are written with: 1 (none) or 8 (deflate). */
  compression: 1 | 8;
}

export interface PictureOptions {
  size_z?: number;
  size_t?: number;
  compression?: 1 | 8;
  /** Names the channels `c0`, `c1`, ...; the colour and window come from the fixture. */
  id?: string;
}

/** The manifest's entry for a fixture. A level kept as strips has one-row strips and `tile_h` strips to a virtual tile. */
export function pictureOf(fix: TileFixture, o: PictureOptions = {}): TiledPicture {
  const l = fix.layer;
  const rows = (tileH: number): { strips: number; strip_h: number } => (fix.stripped ? { strips: tileH, strip_h: 1 } : { strips: 1, strip_h: tileH });
  return {
    id: o.id ?? "i001",
    label: l.id,
    kind: "tiled",
    affine: [1, 0, 0, 1, 0, 0],
    source: { format: "ome-tiff", res: null, url: null, link: null },
    width: l.width,
    height: l.height,
    dtype: l.dtype,
    samples: fix.samples,
    rgb: l.rgb,
    byte_order: "little",
    size_z: o.size_z ?? 1,
    size_t: o.size_t ?? 1,
    physical_size: null,
    channels: l.channels.map((c, i) => ({ name: `c${i}`, color: c.color, visible: c.visible, min: c.min, max: c.max, colormap: c.colormap })),
    levels: l.levels.map((v) => ({ width: v.width, height: v.height, tile_w: v.tileW, tile_h: v.tileH, compression: o.compression ?? 1, predictor: 1, photometric: l.rgb ? 2 : 1, ...rows(v.tileH) })),
    region: null,
    index: null,
    roi: null,
  } as unknown as TiledPicture;
}

export type SceneName = "u16x4" | "i16" | "f32" | "strips" | "rgb-u8-3" | "rgb-u8-4" | "rgb-u16-3" | "rgb-u16-4" | "rgb-strips";

/** The fixtures of the unit tests, as served pictures. `u16x4` has 3 Z planes and 2 time points. */
export function served(name: SceneName, o: PictureOptions = {}): ServedPicture {
  const make: Record<SceneName, () => TileFixture> = {
    u16x4: fourChannelU16,
    i16: signedPicture,
    f32: floatPicture,
    strips: stripPicture,
    "rgb-u8-3": () => rgbPicture("u8", 3),
    "rgb-u8-4": () => rgbPicture("u8", 4),
    "rgb-u16-3": () => rgbPicture("u16", 3),
    "rgb-u16-4": () => rgbPicture("u16", 4),
    "rgb-strips": rgbStripPicture,
  };
  const fixture = make[name]();
  const planes = name === "u16x4" ? { size_z: 3, size_t: 2 } : {};
  return { fixture, picture: pictureOf(fixture, { ...planes, ...o }), compression: o.compression ?? 1 };
}

export function servedBig(width: number, height: number, channels = 4, levels = 6, id = "big"): ServedPicture {
  const fixture = bigPicture(width, height, channels, levels, id);
  return { fixture, picture: pictureOf(fixture), compression: 1 };
}

export function servedRTiff(width: number, height: number, channels: number, levels: number, tile: number): ServedPicture {
  const fixture = rTiffPicture(width, height, channels, levels, tile);
  return { fixture, picture: pictureOf(fixture), compression: 1 };
}

const bytesOf = (data: ArrayBufferView): Uint8Array => new Uint8Array(data.buffer, data.byteOffset, data.byteLength);

/** The chunks of one channel of one tile, as the route sends them: one for a tile, one per strip for a virtual tile (null for a strip past the picture). */
function chunksOf(s: ServedPicture, key: TileKey): (Uint8Array | null)[] {
  const level = s.picture.levels[key.level] as TiledPicture["levels"][number];
  const tile = s.fixture.tile(key);
  const pack = (b: Uint8Array): Uint8Array => (s.compression === 8 ? new Uint8Array(deflateSync(b)) : b);
  if (level.strips <= 1) return [pack(bytesOf(tile.data))];
  const rowBytes = tile.width * tile.samples * (tile.data.BYTES_PER_ELEMENT as number);
  const all = bytesOf(tile.data);
  const out: (Uint8Array | null)[] = [];
  for (let k = 0; k < level.strips; k++) {
    const r0 = k * level.strip_h;
    if (r0 >= tile.height) out.push(null);
    else out.push(pack(all.subarray(r0 * rowBytes, Math.min(tile.height, r0 + level.strip_h) * rowBytes)));
  }
  return out;
}

/** The response body for channels `c` of a tile: `n` chunks in channel-then-strip order, each with its byte count. */
export function bodyOf(s: ServedPicture, q: { level: number; x: number; y: number; z: number; t: number; channels: readonly number[] }): Uint8Array {
  const chunks: (Uint8Array | null)[] = [];
  for (const channel of q.channels) chunks.push(...chunksOf(s, { level: q.level, x: q.x, y: q.y, z: q.z, t: q.t, channel }));
  const total = 4 + 4 * chunks.length + chunks.reduce((n, c) => n + (c?.byteLength ?? 0), 0);
  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  view.setUint32(0, chunks.length, true);
  let at = 4 + 4 * chunks.length;
  chunks.forEach((c, i) => {
    view.setUint32(4 + 4 * i, c?.byteLength ?? 0, true);
    if (c !== null) out.set(c, at);
    at += c?.byteLength ?? 0;
  });
  return out;
}
