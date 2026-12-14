// Helpers of the VIV-19 page tests: a tiled picture for a manifest, and a tile store that records, holds and aborts.
import type { DecodedTile } from "@cnx/render";
import type { Store } from "@cnx/store";
import type { TiledPicture } from "../../src/pages/spatial/tilesource";

export const level = (w: number, h: number) => ({ width: w, height: h, tile_w: 256, tile_h: 256, compression: 1 as const, predictor: 1 as const, photometric: 1, strips: 1, strip_h: 256 });

/** A picture of 1024 x 512 pixels, three channels, three Z planes, placed by `affine`. */
export function tiled(id: string, over: Partial<TiledPicture> = {}): TiledPicture {
  return {
    id,
    label: `picture ${id}`,
    kind: "tiled",
    affine: [1, 0, 0, 1, 0, 0],
    source: { format: "ome-tiff", res: null, url: null, link: null },
    width: 1024,
    height: 512,
    dtype: "u16",
    samples: 1,
    rgb: false,
    byte_order: "little",
    size_z: 3,
    size_t: 1,
    physical_size: { x: 0.5, y: 0.5, z: 2, unit: "µm" },
    channels: [0, 1, 2].map((i) => ({ name: `c${i}`, color: ["#ff0000", "#00ff00", "#0000ff"][i] as string, visible: true, min: 0, max: 1000, colormap: null })) as TiledPicture["channels"],
    levels: [level(1024, 512), level(512, 256)] as TiledPicture["levels"],
    region: null,
    index: null,
    roi: null,
    ...over,
  };
}

export const tick = (ms = 0): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Waits (up to 10 s) until `done()`, then a little more: a slow machine gets the time it needs, a quick one does not wait. */
export async function until(done: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !done(); i++) await tick(50);
  await tick(50);
}
export const settle = (): Promise<void> => tick(200);
export const sample = (c: number): DecodedTile => ({ width: 2, height: 2, samples: 1, data: new Uint16Array([c + 1, c + 1, c + 1, c + 1]) });

/** A tile store: records each request, answers at once or when released, and takes an aborted request back. */
export class TileStore {
  readonly urls: string[] = [];
  readonly aborted: string[] = [];
  held = false;
  private readonly waiting: (() => void)[] = [];
  get = ((task: { url: string }, opts?: { signal?: AbortSignal }) => {
    this.urls.push(task.url);
    const answer = (): DecodedTile[] => (new URL(task.url).searchParams.get("c") ?? "").split(",").map((c) => sample(Number(c)));
    if (!this.held) return Promise.resolve(answer());
    return new Promise<DecodedTile[]>((resolve, reject) => {
      this.waiting.push(() => resolve(answer()));
      opts?.signal?.addEventListener("abort", () => {
        this.aborted.push(task.url);
        reject(new DOMException("aborted", "AbortError"));
      });
    });
  }) as Store["get"];
  release(): void {
    this.held = false;
    for (const f of this.waiting.splice(0)) f();
  }
  /** The sections the requests so far were for, and the images. */
  sections(): string[] {
    return [...new Set(this.urls.map((u) => new URL(u).pathname.split("/")[1] as string))];
  }
  /** The requests' query of a section. */
  of(section: string): URLSearchParams[] {
    return this.urls.filter((u) => new URL(u).pathname.split("/")[1] === section).map((u) => new URL(u).searchParams);
  }
}

