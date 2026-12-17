// One data set: its manifest, the addresses of its resources and its arrays,
// fetched through the store. Everything it asks for is tied to its own
// controller, so closing it (a switch to another data set) cancels what is
// still on its way (spec 8.2).
import { checkManifest, chunkPath, geneIndexOf, isDtype, ProtocolError } from "@cnx/protocol";
import type { DatasetEntry, Dtype, GeneIndex, GeneRecord, Manifest, PackedPart, TypedArray, TypedArrayOf } from "@cnx/protocol";
import type { Store } from "@cnx/store";

/** What a resource description in the manifest says, as far as fetching goes. */
export interface ResourceRef {
  path: string;
  dtype: string;
  codec: "none" | "gzip";
  parts?: readonly PackedPart[];
}

type ExpressionSpace = Manifest["expression"][number];

export class Dataset {
  private readonly controller = new AbortController();
  private manifestPromise: Promise<Manifest> | undefined;
  private readonly memo = new Map<string, Promise<unknown>>();

  constructor(
    readonly entry: DatasetEntry,
    private readonly store: Store,
  ) {}

  get key(): string {
    return this.entry.key;
  }

  get fingerprint(): string {
    return this.entry.fingerprint;
  }

  /** True once the data set was closed. */
  get closed(): boolean {
    return this.controller.signal.aborted;
  }

  /** Cancelled with the data set: pass it to anything else that fetches for it. */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /**
   * Where tile requests go: the tile scheduler (`pages/spatial/tilesource.ts`) asks the store itself, because each of its
   * requests has an abort signal of its own (a tile that is no longer wanted is taken back alone), and every one of them
   * also ends with the data set (`signal`).
   */
  get tileStore(): Pick<Store, "get"> {
    return this.store;
  }

  staticTiles(section: string, image: string): boolean {
    return this.entry.static_tiles?.includes(`${section}/${image}`) === true;
  }

  /** The address of a resource; a path that is already a whole address (a derived value's) stays as it is. */
  url(res: { path: string }): string {
    if (/^(?:[a-z][a-z0-9+.-]*:)?\/\//i.test(res.path) || res.path.startsWith("/")) return res.path;
    return `${this.entry.base_url}/${res.path}`;
  }

  /**
   * The address of one tile of a large picture (docs/rebuild/tile-service.md): the route sits beside the data set's
   * folder, `<prefix>/tile/<fingerprint>/<section>/<picture>`. `z` and `t` are left out when not given.
   */
  tileUrl(section: string, image: string, q: { level: number; x: number; y: number; channels: readonly number[]; z?: number; t?: number }): string {
    const tail = `/${this.entry.fingerprint}`;
    if (!this.entry.base_url.endsWith(tail)) throw new ProtocolError(`${this.entry.base_url} does not end with the fingerprint ${this.entry.fingerprint}: the tile route cannot be found`);
    if (q.channels.length === 0) throw new ProtocolError("a tile request names at least one channel");
    if (q.channels.length === 1 && this.staticTiles(section, image)) {
      return `${this.entry.base_url.slice(0, -tail.length)}/cnx-tiles-v1/${this.entry.fingerprint}/${section}/${image}/${q.level}-${q.z ?? 0}-${q.t ?? 0}/${q.x}-${q.y}-${q.channels[0]}.bin`;
    }
    const query = [`l=${q.level}`, `x=${q.x}`, `y=${q.y}`, `c=${q.channels.join(",")}`];
    if (q.z !== undefined) query.push(`z=${q.z}`);
    if (q.t !== undefined) query.push(`t=${q.t}`);
    return `${this.entry.base_url.slice(0, -tail.length)}/tile/${this.entry.fingerprint}/${encodeURIComponent(section)}/${encodeURIComponent(image)}?${query.join("&")}`;
  }

  /** Cancels everything on its way. Answers already in the store stay there. */
  close(): void {
    this.controller.abort();
  }

  /** The manifest; a data set of another version is refused. */
  manifest(): Promise<Manifest> {
    this.manifestPromise ??= this.store
      .get({ kind: "json", url: `${this.entry.base_url}/manifest.json`, codec: "none" }, { signal: this.signal })
      .then(checkManifest);
    return this.manifestPromise;
  }

  array<D extends Dtype>(res: ResourceRef & { dtype: D }): Promise<TypedArrayOf[D]>;
  array(res: ResourceRef): Promise<TypedArray>;
  array(res: ResourceRef): Promise<TypedArray> {
    if (!isDtype(res.dtype)) {
      return Promise.reject(new ProtocolError(`${res.path} is not an array (${res.dtype})`));
    }
    return this.store.get(
      { kind: "array", url: this.url(res), dtype: res.dtype, codec: res.codec },
      { signal: this.signal },
    );
  }

  /** A plain array file at an absolute address, such as a derived value R made (spec 9.3). */
  file(url: string, dtype: Dtype): Promise<TypedArray> {
    return this.store.get({ kind: "array", url, dtype, codec: "none" }, { signal: this.signal });
  }

  /** A picture of the data set (a level of the image of a section), decoded. */
  image(res: { path: string }): Promise<ImageBitmap> {
    return this.store.get({ kind: "image", url: this.url(res) }, { signal: this.signal });
  }

  text(res: ResourceRef): Promise<string[]> {
    return this.store.get({ kind: "text", url: this.url(res), codec: res.codec }, { signal: this.signal });
  }

  json(res: ResourceRef): Promise<unknown> {
    return this.store.get({ kind: "json", url: this.url(res), codec: res.codec }, { signal: this.signal });
  }

  packed(res: ResourceRef): Promise<Record<string, TypedArray>> {
    if (res.parts === undefined) {
      return Promise.reject(new ProtocolError(`${res.path} is not a packed file`));
    }
    return this.store.get(
      { kind: "packed", url: this.url(res), codec: res.codec, parts: [...res.parts] },
      { signal: this.signal },
    );
  }

  /** The cell names, in row order. */
  async cellNames(): Promise<string[]> {
    return this.text((await this.manifest()).cells.names);
  }

  private space(m: Manifest, id: string): ExpressionSpace {
    const e = m.expression.find((x) => x.id === id);
    if (e === undefined) throw new ProtocolError(`the data set has no feature space ${id}`);
    return e;
  }

  /** Gene names of a feature space, in gene order. */
  async geneNames(id: string): Promise<string[]> {
    return this.text(this.space(await this.manifest(), id).genes);
  }

  /** The gene index of a feature space (chunk, offset, number of cells, max, mean). */
  geneIndex(id: string): Promise<GeneIndex> {
    const key = `index|${id}`;
    let p = this.memo.get(key) as Promise<GeneIndex> | undefined;
    if (p === undefined) {
      p = this.manifest().then(async (m) => {
        const e = this.space(m, id);
        return geneIndexOf(await this.packed({ ...e.index, parts: e.index.parts as PackedPart[] }));
      });
      this.memo.set(key, p);
      p.catch(() => this.memo.delete(key));
    }
    return p;
  }

  /** The rows and values of gene number `gene` (0-based) of a feature space. */
  async geneRecord(id: string, gene: number): Promise<GeneRecord> {
    const m = await this.manifest();
    const e = this.space(m, id);
    const index = await this.geneIndex(id);
    const nnz = index.nnz[gene];
    const chunk = index.chunk[gene];
    const offset = index.offset[gene];
    if (nnz === undefined || chunk === undefined || offset === undefined) {
      throw new ProtocolError(`feature space ${id} has no gene number ${gene}`);
    }
    if (nnz === 0) return { rows: new Uint32Array(0), values: new Float32Array(0) };
    const url = this.url({ path: chunkPath(e.chunk_path, chunk) });
    return this.store.get({ kind: "gene", url, offset, nnz }, { signal: this.signal });
  }
}
