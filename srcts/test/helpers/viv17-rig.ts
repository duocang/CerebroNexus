// The rig of the VIV-17 page tests: the real Spatial session over the sample data set's second section (150 cells in two ROIs,
// `r2` for its first 50 points and `r3` for the other 100), with tiled pictures put into its manifest and a tile store that makes
// the tiles' samples from a function. Nothing is drawn: the renderer is a port that remembers the panels, the spaces and the tiles.
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { Manifest } from "@cnx/protocol";
import type { DecodedTile, PanelSpec, SpaceInput } from "@cnx/render";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { SpatialSession } from "../../src/pages/spatial/session";
import type { SpatialRenderer } from "../../src/pages/spatial/session";
import type { TiledPicture } from "../../src/pages/spatial/tilesource";
import { fakeTiles } from "./tile-port";
import type { FakeTiles } from "./tile-port";
import { pickWorkerFactory } from "./pick-harness";
import { nodeWorkerFactory, startServer } from "./store-harness";
import type { Server } from "./store-harness";
import { settle, until } from "./tiled-picture";

/** The samples of a tile: of level `level`, the pixel `(x, y)` of the level, of one channel. */
export type SampleAt = (level: number, x: number, y: number, channel: number) => number;

/** A tile store that makes each tile from `sample`; it can hold its answers back until `release()`. */
export class MadeTiles {
  readonly urls: string[] = [];
  held = false;
  private readonly waiting: (() => void)[] = [];
  constructor(
    private readonly picture: () => TiledPicture,
    private readonly sample: SampleAt,
  ) {}
  get = ((task: { url: string }) => {
    this.urls.push(task.url);
    const q = new URL(task.url).searchParams;
    const [level, tx, ty] = [Number(q.get("l")), Number(q.get("x")), Number(q.get("y"))];
    const lv = this.picture().levels[level] as { width: number; height: number; tile_w: number; tile_h: number };
    const w = Math.min(lv.tile_w, lv.width - tx * lv.tile_w);
    const h = Math.min(lv.tile_h, lv.height - ty * lv.tile_h);
    const answer = (): DecodedTile[] =>
      (q.get("c") ?? "").split(",").map((c) => {
        const data = new Uint16Array(w * h);
        for (let r = 0; r < h; r++) for (let k = 0; k < w; k++) data[r * w + k] = this.sample(level, tx * lv.tile_w + k, ty * lv.tile_h + r, Number(c));
        return { width: w, height: h, samples: 1, data };
      });
    if (!this.held) return Promise.resolve(answer());
    return new Promise<DecodedTile[]>((resolve) => this.waiting.push(() => resolve(answer())));
  }) as Store["get"];
  release(): void {
    this.held = false;
    for (const f of this.waiting.splice(0)) f();
  }
}

export interface Harness {
  start(): Promise<void>;
  stop(): Promise<void>;
}

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const open: Picker[] = [];

/** Call in `beforeAll` and `afterAll` of the test file. */
export const harness: Harness = {
  async start() {
    server = await startServer();
    factory = await nodeWorkerFactory();
    store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
    pickers = await pickWorkerFactory();
  },
  async stop() {
    open.forEach((p) => p.close());
    store.close();
    factory.cleanup();
    pickers.cleanup();
    await server.close();
  },
};

export interface Rig {
  ds: Dataset;
  session: SpatialSession;
  panels: Record<string, PanelSpec>;
  spaces: Record<string, SpaceInput>;
  tiles: FakeTiles;
  made: MadeTiles;
  manifest: Manifest;
  /** The section's points: x, y interleaved. */
  xy: Float32Array;
}

let serial = 0;
export interface RigOptions {
  pictures: TiledPicture[];
  /** What the tiles hold; a tile of zeros when not given. */
  sample?: SampleAt;
  /** The section's `presets`. */
  presets?: Record<string, unknown> | null;
  /** Whether the ROI column is declared (the two ROIs of the section); the sample column never is. */
  roi?: boolean;
  hold?: boolean;
  size?: { width: number; height: number };
}

export async function rig(opts: RigOptions): Promise<Rig> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: `cnx1-v17${(serial++).toString(16)}`, base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const made = new MadeTiles(
    () => opts.pictures[0] as TiledPicture,
    opts.sample ?? (() => 0),
  );
  made.held = opts.hold === true;
  Object.defineProperty(ds, "tileStore", { value: made });
  ds.tileUrl = (section, image, q) => `http://tiles/${section}/${image}?l=${q.level}&x=${q.x}&y=${q.y}&c=${q.channels.join(",")}${q.z === undefined ? "" : `&z=${q.z}`}${q.t === undefined ? "" : `&t=${q.t}`}`;
  const manifest = await ds.manifest();
  const sections = manifest.spatial?.sections;
  if (sections?.[1] === undefined) throw new Error("the sample has no second section");
  const second = sections[1];
  manifest.spatial = {
    ...manifest.spatial,
    sample_column: null,
    roi_column: opts.roi === true ? "roi" : null,
    sections: [{ ...second, images: opts.pictures, presets: opts.presets ?? null } as (typeof sections)[number]],
  } as NonNullable<Manifest["spatial"]>;
  const panels: Record<string, PanelSpec> = {};
  const spaces: Record<string, SpaceInput> = {};
  const tiles = fakeTiles();
  const port: SpatialRenderer = {
    addSpace: (id: string, input: SpaceInput) => void (spaces[id] = input),
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (id, spec) => void (panels[id] = spec),
    removePanel: (id) => void delete panels[id],
    invalidate: () => undefined,
    addImage: () => undefined,
    hasImage: () => false,
    removeImage: () => undefined,
    ...tiles,
  };
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new SpatialSession(ds, manifest, port, picker);
  session.resize(opts.size ?? { width: 600, height: 400 });
  await session.open();
  const xy = (await ds.array((manifest.spatial.sections[0] as { xy: never }).xy)) as Float32Array;
  if (opts.hold !== true && opts.pictures.length > 0) await until(() => made.urls.length > 0);
  await settle();
  return { ds, session, panels, spaces, tiles, made, manifest, xy };
}

/** The panels that are not overviews. */
export const mainPanels = (r: Pick<Rig, "panels">): [string, PanelSpec][] => Object.entries(r.panels).filter(([k]) => !k.endsWith("-overview"));
