// What the channel controls need that comes from the tiles (VIV-14): the statistics of each channel (the automatic
// contrast, the histogram and the data's range, from the coarsest level) and the value of each shown channel under the
// pointer. The tiles are the scheduler's: this asks it for the answer of a tile it has already read (`decoded`, which is
// the store's kept answer, no second copy), and only for tiles the renderer holds, so it never causes a request. The
// arithmetic is `derive`'s (`channelStats`, `valuesAt`); this is the waiting.
import { signal } from "@preact/signals";
import { channelStats, tileGrid, tilesAt, valuesAt } from "@cnx/derive";
import type { ChannelDtype, ChannelStats, ChannelValue, ReadTile, StatTile, TileLevel } from "@cnx/derive";
import type { DecodedTile, TileKey } from "@cnx/render";

export interface ChannelReaderOptions {
  /** The picture's levels, finest first. */
  levels: readonly TileLevel[];
  dtype: ChannelDtype;
  /** The scheduler's `decoded`: the samples of a tile it has read, `null` where the file has none. */
  decoded: (key: TileKey) => Promise<DecodedTile | null>;
  /** Whether the renderer holds the tile (the scheduler has read it, or the file has none): then `decoded` answers. */
  has: (key: TileKey) => boolean;
  /** Called when statistics arrived, so that the page draws the panel again. */
  changed: () => void;
}

/** The plane a channel's tiles are of. */
export interface Plane {
  z: number;
  t: number;
}

const statsKey = (channel: number, p: Plane): string => `${channel}|${p.z}|${p.t}`;

export class ChannelReader {
  /** The statistics of the channels whose coarsest level has been read, by channel number and plane; replaced as each arrives. */
  readonly stats = signal<ReadonlyMap<string, ChannelStats>>(new Map());
  /** What went wrong reading a channel's tiles, by the same key. */
  readonly errors = signal<ReadonlyMap<string, string>>(new Map());
  private readonly running = new Set<string>();
  private readonly coarsest: number;

  constructor(private readonly opt: ChannelReaderOptions) {
    this.coarsest = opt.levels.length - 1;
  }

  /** The statistics of a channel in a plane, once they are there. */
  of(channel: number, plane: Plane): ChannelStats | undefined {
    return this.stats.value.get(statsKey(channel, plane));
  }

  /** Forgets the channels that failed, so that the next `refresh` reads them again. */
  retry(): void {
    this.errors.value = new Map();
  }

  private coarseKeys(channel: number, plane: Plane): TileKey[] {
    const { cols, rows } = tileGrid(this.opt.levels[this.coarsest] as TileLevel);
    const keys: TileKey[] = [];
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) keys.push({ level: this.coarsest, x, y, z: plane.z, t: plane.t, channel });
    return keys;
  }

  /**
   * Works out the statistics of the channels whose coarsest level the renderer holds whole and that have none yet.
   * Called whenever tiles may have arrived (the page's `changed`); a channel that is not complete is left for the next
   * call, one that is being worked out is not started twice.
   */
  refresh(channels: readonly number[], plane: Plane): void {
    for (const channel of channels) {
      const key = statsKey(channel, plane);
      if (this.stats.value.has(key) || this.running.has(key) || this.errors.value.has(key)) continue;
      const keys = this.coarseKeys(channel, plane);
      if (!keys.every((k) => this.opt.has(k))) continue;
      this.running.add(key);
      void this.work(channel, plane, key, keys);
    }
  }

  private async work(channel: number, plane: Plane, key: string, keys: TileKey[]): Promise<void> {
    try {
      const tiles = await Promise.all(keys.map((k) => this.opt.decoded(k)));
      const level = this.opt.levels[this.coarsest] as TileLevel;
      const { cols } = tileGrid(level);
      const got = channelStats(level, this.opt.dtype, (x, y): StatTile | null => tiles[y * cols + x] ?? null);
      // a channel with no tile at all in the file has nothing to count: it keeps the author's window and no histogram
      if (got !== null) this.stats.value = new Map(this.stats.value).set(key, got);
    } catch (e) {
      this.errors.value = new Map(this.errors.value).set(key, e instanceof Error ? e.message : String(e));
    } finally {
      this.running.delete(key);
      this.opt.changed();
    }
  }

  /**
   * The value of each channel at a place of the picture (parts of its width and height), from the finest level whose
   * tile for it is held; `null` for a channel with no such tile yet. Only reads tiles the renderer holds.
   */
  async read(u: number, v: number, channels: readonly number[], plane: Plane): Promise<ChannelValue[]> {
    const spots = tilesAt(this.opt.levels, u, v);
    const held = new Map<string, ReadTile | null>();
    await Promise.all(
      channels.flatMap((channel) =>
        spots.map(async (s) => {
          const k: TileKey = { ...s, z: plane.z, t: plane.t, channel };
          if (!this.opt.has(k)) return;
          held.set(`${channel}|${s.level}|${s.x}|${s.y}`, await this.opt.decoded(k));
        }),
      ),
    );
    return valuesAt(this.opt.levels, channels, u, v, (channel, level, x, y) => held.get(`${channel}|${level}|${x}|${y}`));
  }
}

/**
 * The line under the pointer: the values of the shown channels at the place the pointer is over. A place that the
 * pointer has left is not shown a value for (it is the pointer's place now that counts, not the order the answers come).
 */
export class PointerReadout {
  readonly values = signal<readonly ChannelValue[] | null>(null);
  private at: { u: number; v: number } | null = null;

  constructor(private readonly reader: Pick<ChannelReader, "read">) {}

  /** The pointer is over `place` (or off the picture: `null`). */
  moveTo(place: { u: number; v: number } | null, channels: readonly number[], plane: Plane): void {
    this.at = place;
    if (place === null || channels.length === 0) {
      this.values.value = null;
      return;
    }
    void this.reader.read(place.u, place.v, channels, plane).then(
      (values) => {
        if (this.at !== null && this.at.u === place.u && this.at.v === place.v) this.values.value = values;
      },
      () => {
        if (this.at === place) this.values.value = null;
      },
    );
  }
}
