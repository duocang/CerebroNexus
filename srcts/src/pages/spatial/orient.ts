// The automatic orientation of a large picture on a page (VIV-17, VIV-302): a picture that nobody has aligned and whose
// section the author gave no orientation is flipped once, when the coarsest level of its shown channels has arrived, to the
// flip whose bright parts lie under the cells, if that is clearly the best (`derive`'s `matchOrientation`). The flip is the
// page's own alignment (`flipX`, `flipY`), so the Pictures controls show it and can undo it, and "Reset" goes back to the
// author's placement without a second guess. Each picture is looked at once, for good.
import { brightnessGrid, flipText, matchOrientation, tileGrid } from "@cnx/derive";
import type { GridTile } from "@cnx/derive";
import type { DecodedTile, TileKey, TileLayer } from "@cnx/render";
import type { Manifest } from "@cnx/protocol";
import type { ImageAlign } from "./data";
import type { SectionImages } from "./images";
import type { TiledPicture } from "./tilesource";

type Presets = NonNullable<Manifest["spatial"]>["sections"][number]["presets"];

/**
 * Whether the author gave the section an orientation (a flip or a turn of the view): then nothing is guessed. Any of the
 * keys counts, written as `false` or 0 too, because that is the author saying how it lies; so does a turn for a ROI.
 */
export function authorOriented(presets: Presets | undefined): boolean {
  if (presets === undefined || presets === null) return false;
  if (presets.flip_x !== undefined || presets.flip_y !== undefined || presets.rotation_degrees !== undefined) return true;
  return Object.values(presets.rois ?? {}).some((r) => r.rotation_degrees !== undefined);
}

/** What the page tells of a picture on a panel: where its alignment is kept, the cells it lies under, and whether the author oriented it. */
export interface OrientInput {
  slot: string;
  cells: ArrayLike<number>;
  authored: boolean;
}

/** A picture whose tiles are being waited for. */
export interface OrientCandidate extends OrientInput {
  /** The renderer's name of the picture. */
  id: string;
  pic: TiledPicture;
  layer: TileLayer;
  /** Whether the renderer holds the tile (read, or the file has none). */
  has: (key: TileKey) => boolean;
  /** The samples of a tile that is held. */
  decoded: (key: TileKey) => Promise<DecodedTile | null>;
  /** The page is still there. */
  live: () => boolean;
}

type Port = Pick<SectionImages, "alignAt" | "setAlignAt" | "touched">;

export class AutoOrient {
  private readonly done = new Set<string>();
  private readonly running = new Set<string>();
  /** The flip each picture was given, by the renderer's name of it. */
  private readonly flipped = new Map<string, { flipX: boolean; flipY: boolean }>();

  constructor(
    private readonly images: Port,
    /** Called when a picture was flipped, so that the page draws again. */
    private readonly changed: () => void,
  ) {}

  /** Called whenever tiles may have arrived. Does nothing once the picture has been looked at. */
  consider(c: OrientCandidate): void {
    if (this.done.has(c.id) || this.running.has(c.id)) return;
    if (c.authored || c.pic.rgb || this.images.touched(c.slot, c.pic)) {
      this.done.add(c.id);
      return;
    }
    const shown = c.layer.channels.filter((ch) => ch.visible);
    if (shown.length === 0) return;
    const level = c.pic.levels.length - 1;
    const last = c.pic.levels[level] as TiledPicture["levels"][number];
    const geometry = { width: last.width, height: last.height, tileW: last.tile_w, tileH: last.tile_h };
    const { cols, rows } = tileGrid(geometry);
    const keys: TileKey[] = [];
    for (const ch of shown) for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) keys.push({ level, x, y, z: c.layer.plane.z, t: c.layer.plane.t, channel: ch.index });
    if (!keys.every((k) => c.has(k))) return;
    this.running.add(c.id);
    void this.decide(c, shown, keys, geometry, cols);
  }

  private async decide(c: OrientCandidate, shown: TileLayer["channels"], keys: TileKey[], geometry: { width: number; height: number; tileW: number; tileH: number }, cols: number): Promise<void> {
    try {
      const tiles = await Promise.all(keys.map((k) => c.decoded(k)));
      const per = tiles.length / shown.length;
      const grid = brightnessGrid(
        geometry,
        shown.map((ch, s) => ({
          window: [ch.min, ch.max] as const,
          tileAt: (x: number, y: number): GridTile | null => tiles[s * per + y * cols + x] ?? null,
        })),
      );
      const verdict = grid === null ? null : matchOrientation(c.cells, c.pic.affine as unknown as [number, number, number, number, number, number], c.pic.width, c.pic.height, grid);
      // the user may have moved the picture while the tiles were read: then it is theirs
      if (!c.live() || this.images.touched(c.slot, c.pic)) return;
      if (verdict !== null && verdict.confident && verdict.best !== "none") {
        this.flipped.set(c.id, { flipX: verdict.flipX, flipY: verdict.flipY });
        this.images.setAlignAt(c.slot, c.pic, { flipX: verdict.flipX, flipY: verdict.flipY });
        this.changed();
      }
    } catch {
      // a tile that cannot be read leaves the picture as the author placed it
    } finally {
      this.running.delete(c.id);
      this.done.add(c.id);
    }
  }

  /** The flips a picture was given by the guess, or `undefined` when it was not flipped. */
  guess(id: string): { flipX: boolean; flipY: boolean } | undefined {
    return this.flipped.get(id);
  }

  /** What the page says of a picture it flipped: while its flips are still the guess's (the user has not changed them). */
  said(id: string, slot: string, pic: TiledPicture): string | null {
    const g = this.flipped.get(id);
    if (g === undefined) return null;
    const now: ImageAlign = this.images.alignAt(slot, pic);
    if (now.flipX !== g.flipX || now.flipY !== g.flipY) return null;
    return `${pic.label} was flipped ${flipText(g)} to match the cells; undo it under Pictures.`;
  }
}
