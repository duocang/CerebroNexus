// A stand-in for the tile half of the renderer, for page tests that draw nothing: it remembers what `putTile` was given,
// answers `hasTile` from it, drops by picture, and holds at most `TILE_IMAGE_LIMIT` pictures as the real one does.
import { RenderError, TILE_IMAGE_LIMIT } from "@cnx/render";
import type { DecodedTile, TileKey, TileStats } from "@cnx/render";
import type { TilePort } from "../../src/pages/spatial/tilepics";

export interface FakeTiles extends TilePort {
  /** Every picture's tiles held now, by picture, each as `level|x|y|z|t|channel`. */
  readonly held: Map<string, Map<string, DecodedTile | null>>;
  /** Every `putTile` call, in order. */
  readonly puts: { image: string; key: string }[];
  /** The pictures `dropTiles` was called for, in order. */
  readonly dropped: string[];
  /** What `tileStats().waiting` says. */
  waiting: number;
  flushes: number;
}

export const tileName = (k: TileKey): string => `${k.level}|${k.x}|${k.y}|${k.z}|${k.t}|${k.channel}`;

export function fakeTiles(): FakeTiles {
  const held = new Map<string, Map<string, DecodedTile | null>>();
  const f: FakeTiles = {
    held,
    puts: [],
    dropped: [],
    waiting: 0,
    flushes: 0,
    putTile(image, key, tile) {
      let m = held.get(image);
      if (m === undefined) {
        if (held.size >= TILE_IMAGE_LIMIT) throw new RenderError(`the renderer holds tiles of ${TILE_IMAGE_LIMIT} pictures already`);
        held.set(image, (m = new Map()));
      }
      m.set(tileName(key), tile);
      f.puts.push({ image, key: tileName(key) });
    },
    hasTile: (image, key) => held.get(image)?.has(tileName(key)) ?? false,
    dropTiles(image) {
      held.delete(image);
      f.dropped.push(image);
    },
    tileStats(): TileStats {
      let tiles = 0;
      for (const m of held.values()) tiles += m.size;
      return { images: held.size, tiles, bytes: 0, uploads: f.puts.length, evictions: 0, drawn: 0, waiting: f.waiting };
    },
    flush() {
      f.flushes++;
      return 0;
    },
  };
  return f;
}
