// SP-05: the outlines of the cells and the molecule points of a section. The expected values are read from the
// sample's files by cutting the packed layout of spec 4.8 here, not by the code under test.
import { readFileSync } from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import type { PanelSpec } from "@cnx/render";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { checkBoundaries, checkMolecules, moleculePoints, outlineOf, visiblePolygons } from "../src/pages/spatial/overlaydata";
import type { MoleculeData } from "../src/pages/spatial/overlaydata";
import { SpatialSession } from "../src/pages/spatial/session";
import type { SpatialRenderer } from "../src/pages/spatial/session";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, SAMPLES, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { fakeTiles } from "./helpers/tile-port";

const TINY = path.join(SAMPLES, "tiny.cnx");
const MANIFEST = path.join(TINY, "manifest.json");
const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
  spatial: { sections: Array<{ boundaries: { n_polygons: number; n_vertices: number } | null; molecules: { n: number; total_count: number; truncated: boolean } | null }> };
};

/** The three arrays of a packed file, cut by the layout alone: u32, u32, f32. */
function cut(file: string, a: number, b: number, c: number): { a: Uint32Array; b: Uint32Array; c: Float32Array } {
  const raw = readFileSync(file);
  const bytes = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
  expect(bytes.byteLength).toBe(a * 4 + b * 4 + c * 4);
  return { a: new Uint32Array(bytes, 0, a), b: new Uint32Array(bytes, a * 4, b), c: new Float32Array(bytes, (a + b) * 4, c) };
}

const sec0 = manifest.spatial.sections[0] as (typeof manifest.spatial.sections)[number];
const nPolygons = sec0.boundaries?.n_polygons ?? 0;
const nVertices = sec0.boundaries?.n_vertices ?? 0;
const nMolecules = sec0.molecules?.n ?? 0;
const dictionary = gunzipSync(readFileSync(path.join(TINY, "spatial/000/mol.genes.txt.gz"))).toString("utf8").split("\n").filter((l) => l !== "");
const refBounds = cut(path.join(TINY, "spatial/000/bounds.bin"), nPolygons, nPolygons + 1, nVertices * 2);
const refMol = cut(path.join(TINY, "spatial/000/mol.bin"), nMolecules, dictionary.length + 1, nMolecules * 2);
const cellType = new Uint8Array(readFileSync(path.join(TINY, "meta/002.u8")));

describe("the sample's own numbers", () => {
  it("are 21 polygons of 63 vertices and 400 molecule points of 10 genes, a sample of 5,000", () => {
    expect([nPolygons, nVertices, nMolecules, dictionary.length]).toEqual([21, 63, 400, 10]);
    expect(sec0.molecules?.total_count).toBe(5000);
    expect(sec0.molecules?.truncated).toBe(true);
    expect(manifest.spatial.sections[1]?.boundaries).toBeNull();
    expect(manifest.spatial.sections[1]?.molecules).toBeNull();
    // the file is what the layout says: the starts close at the total
    expect(refBounds.b[nPolygons]).toBe(nVertices);
    expect(refMol.b[dictionary.length]).toBe(nMolecules);
  });
});

describe("the arrays of boundaries and molecules", () => {
  it("are read as the parts they are, and a file that disagrees with the manifest is refused", () => {
    const ok = checkBoundaries({ cell: refBounds.a, start: refBounds.b, xy: refBounds.c }, 21, 63);
    expect(ok.xy).toHaveLength(126);
    expect(() => checkBoundaries({ cell: refBounds.a, start: refBounds.b, xy: refBounds.c }, 21, 62)).toThrow(/manifest/);
    expect(() => checkBoundaries({ cell: refBounds.a, start: refBounds.b }, 21, 63)).toThrow(/xy/);
    const bad = Uint32Array.from(refBounds.b);
    bad[3] = 99;
    expect(() => checkBoundaries({ cell: refBounds.a, start: bad, xy: refBounds.c }, 21, 63)).toThrow(/start/);
    expect(() => checkMolecules({ gene: refMol.a, start: refMol.b, xy: refMol.c }, 400, 9)).toThrow(/manifest/);
  });

  it("outline the polygons of the cells that are drawn, each closed on its first vertex", () => {
    // two triangles of cell 0 and one of cell 1
    const b = { cell: Uint32Array.from([0, 0, 1]), start: Uint32Array.from([0, 3, 6, 9]), xy: new Float32Array(18) };
    const all = outlineOf(b, visiblePolygons(b, Uint8Array.from([1, 1])));
    expect([all.polygons, all.vertices]).toEqual([3, 9]);
    expect(Array.from(all.segments.subarray(0, 6))).toEqual([0, 1, 1, 2, 2, 0]);
    expect(Array.from(all.segments.subarray(6, 12))).toEqual([3, 4, 4, 5, 5, 3]);
    const some = outlineOf(b, visiblePolygons(b, Uint8Array.from([0, 1])));
    expect([some.polygons, some.vertices]).toEqual([1, 3]);
    expect(Array.from(some.segments)).toEqual([6, 7, 7, 8, 8, 6]);
  });

  it("cut the points of one gene out of the file without copying, and of several as one array in gene order, up to a limit", () => {
    const m: MoleculeData = {
      gene: Uint32Array.from([0, 0, 1, 2, 2, 2]),
      start: Uint32Array.from([0, 2, 3, 6]),
      xy: Float32Array.from([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]),
    };
    const one = moleculePoints(m, [2]);
    expect(one.points).toBe(3);
    expect(Array.from(one.xy)).toEqual([3, 3, 4, 4, 5, 5]);
    expect(one.xy.buffer).toBe(m.xy.buffer);
    const two = moleculePoints(m, [0, 2]);
    expect(Array.from(two.xy)).toEqual([0, 0, 1, 1, 3, 3, 4, 4, 5, 5]);
    expect(moleculePoints(m, [0, 1, 2], 4).points).toBe(4);
    expect(moleculePoints(m, [5]).points).toBe(0);
  });
});

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const open: Picker[] = [];
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  open.forEach((p) => p.close());
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});

const settle = () => new Promise((r) => setTimeout(r, 200));
const hits = (rel: string) => server.hits.get(`/tiny.cnx/${rel}`) ?? 0;

async function opened(): Promise<{ session: SpatialSession; panels: Record<string, PanelSpec> }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-0f0f", base_url: `${server.url}/tiny.cnx` }]);
  const ds: Dataset = catalog.select("tiny");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const panels: Record<string, PanelSpec> = {};
  const images = new Set<string>();
  const port: SpatialRenderer = {
    addSpace: () => undefined,
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (id, spec) => void (panels[id] = spec),
    removePanel: () => undefined,
    invalidate: () => undefined,
    addImage: (id) => void images.add(id),
    hasImage: (id) => images.has(id),
    removeImage: () => undefined,
    ...fakeTiles(),
  };
  const picker = createPicker(pickers.create());
  open.push(picker);
  const session = new SpatialSession(ds, await ds.manifest(), port, picker);
  session.resize({ width: 600, height: 400 });
  await session.open();
  await settle();
  return { session, panels };
}

/** The vertices of the polygons of one cell, as the outline of its panel gives them: x, y of each vertex, polygon after polygon. */
function drawnVertices(spec: PanelSpec, cell: number): number[][] {
  const lines = spec.overlay?.lines;
  if (lines === undefined) return [];
  const out: number[][] = [];
  for (let p = 0; p < nPolygons; p++) {
    if (refBounds.a[p] !== cell) continue;
    const from = refBounds.b[p] as number;
    const to = refBounds.b[p + 1] as number;
    // the segments that start at the vertices of this polygon, in order
    const mine: number[] = [];
    for (let k = 0; k < lines.segments.length; k += 2) {
      const v = lines.segments[k] as number;
      if (v >= from && v < to) mine.push(lines.xy[v * 2] as number, lines.xy[v * 2 + 1] as number);
    }
    if (mine.length > 0) out.push(mine);
  }
  return out;
}

describe("the cell boundaries of a section (SPT-901)", () => {
  it("are neither asked for nor drawn until the switch is on, and then the file is read once", async () => {
    const { session, panels } = await opened();
    const before = hits("spatial/000/bounds.bin");
    expect(session.overlays.hasBoundaries.value).toBe(true);
    expect(panels["sec:000"]?.overlay).toBeUndefined();
    expect(session.report().panels()[0]?.overlays?.boundaries).toEqual({ available: true, on: false, polygons: 0, vertices: 0 });
    session.overlays.setBoundaries(true);
    await settle();
    session.setAppearance({ pointSize: 2 });
    session.zoom("000", 2);
    await settle();
    expect(hits("spatial/000/bounds.bin") - before).toBeLessThanOrEqual(1);
    expect(hits("spatial/001/bounds.bin")).toBe(0);
    expect(panels["sec:000"]?.overlay?.lines).toBeDefined();
    expect(panels["sec:001"]?.overlay).toBeUndefined();
  });

  it("have the vertices of the file, and the cell known by its row draws the polygons the file gives it", async () => {
    const { session, panels } = await opened();
    session.overlays.setBoundaries(true);
    await settle();
    const spec = panels["sec:000"] as PanelSpec;
    const lines = spec.overlay?.lines;
    expect(lines?.xy).toEqual(refBounds.c);
    // every vertex of every polygon is the start of one segment, and the last one is joined to the first
    expect(lines?.segments).toHaveLength(nVertices * 2);
    // cell 0 has two polygons, written in the file as the triangles (40, 0) (70, 0) (55, 30) and (500, 500) (530, 500) (515, 530)
    const cell0 = drawnVertices(spec, 0);
    expect(cell0).toEqual([
      [40, 0, 70, 0, 55, 30],
      [500, 500, 530, 500, 515, 530],
    ]);
    // another cell, by the file's own numbers
    const p = refBounds.a.indexOf(7);
    expect(p).toBeGreaterThan(1);
    const from = refBounds.b[p] as number;
    const want = Array.from(refBounds.c.subarray(from * 2, (refBounds.b[p + 1] as number) * 2));
    expect(drawnVertices(spec, 7)).toEqual([want]);
    // the probe counts what is drawn
    const o = session.report().panels();
    expect(o[0]?.overlays?.boundaries).toEqual({ available: true, on: true, polygons: 21, vertices: 63 });
    expect(o[1]?.overlays?.boundaries).toEqual({ available: false, on: true, polygons: 0, vertices: 0 });
    expect(session.report().controls().boundaries).toBe(true);
  });

  it("leave out the cells that are hidden or filtered away, and come back with them", async () => {
    const { session, panels } = await opened();
    session.overlays.setBoundaries(true);
    await settle();
    // the cells of the first level of the colour column are hidden
    const hiddenCell = (c: number) => cellType[c] === 0;
    const kept = Array.from(refBounds.a).filter((c) => !hiddenCell(c));
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.length).toBeLessThan(nPolygons);
    session.toggleLevel(0);
    await settle();
    const want = Array.from({ length: nPolygons }, (_, p) => p).filter((p) => !hiddenCell(refBounds.a[p] as number));
    const vertices = want.reduce((a, p) => a + (refBounds.b[p + 1] as number) - (refBounds.b[p] as number), 0);
    expect(session.report().panels()[0]?.overlays?.boundaries).toMatchObject({ polygons: want.length, vertices });
    const spec = panels["sec:000"] as PanelSpec;
    expect(spec.overlay?.lines?.segments).toHaveLength(vertices * 2);
    // a hidden cell has no segment, a drawn one has
    const starts = new Set(Array.from(spec.overlay?.lines?.segments ?? []));
    for (let p = 0; p < nPolygons; p++) expect(starts.has(refBounds.b[p] as number)).toBe(!hiddenCell(refBounds.a[p] as number));
    session.toggleLevel(0);
    await settle();
    expect(session.report().panels()[0]?.overlays?.boundaries).toMatchObject({ polygons: 21, vertices: 63 });
    // a filter on a column works the same way
    await session.addFilter("sample");
    await session.changeFilter({ kind: "categorical", column: "sample", levels: [0] });
    await settle();
    const rows = new Set(session.report().drawnRows(0));
    const left = Array.from(refBounds.a).filter((c) => rows.has(c)).length;
    expect(session.report().panels()[0]?.overlays?.boundaries.polygons).toBe(left);
  });

  it("are not drawn once the switch is turned off again", async () => {
    const { session, panels } = await opened();
    session.overlays.setBoundaries(true);
    await settle();
    expect(panels["sec:000"]?.overlay?.lines).toBeDefined();
    session.overlays.setBoundaries(false);
    expect(panels["sec:000"]?.overlay).toBeUndefined();
    expect(session.report().panels()[0]?.overlays?.boundaries).toMatchObject({ on: false, polygons: 0 });
  });
});

describe("the molecules of a section (SPT-902)", () => {
  const points = (spec: PanelSpec | undefined): Float32Array => spec?.overlay?.points?.xy ?? new Float32Array(0);
  const geneSlice = (g: number): Float32Array => refMol.c.subarray((refMol.b[g] as number) * 2, (refMol.b[g + 1] as number) * 2);

  it("are neither read nor offered until the switch is on, then offer the genes of the dictionary, and draw nothing before one is chosen", async () => {
    const { session, panels } = await opened();
    expect(session.overlays.hasMolecules.value).toBe(true);
    expect(session.overlays.names.value).toBeNull();
    expect(session.report().panels()[0]?.overlays?.molecules).toEqual({ available: true, on: false, genes: [], points: 0, truncated: true });
    const before = hits("spatial/000/mol.bin");
    session.overlays.setMolecules(true);
    await settle();
    expect(session.overlays.names.value?.names).toEqual(dictionary);
    expect(hits("spatial/000/mol.bin")).toBe(before);
    expect(panels["sec:000"]?.overlay).toBeUndefined();
    expect(session.report().panels()[0]?.overlays?.molecules).toEqual({ available: true, on: true, genes: [], points: 0, truncated: true });
    expect(session.overlays.sample.value).toContain("400 of 5,000");
  });

  it("draw the points of the chosen genes: as many as the file's start gives, at the file's coordinates", async () => {
    const { session, panels } = await opened();
    session.overlays.setMolecules(true);
    await settle();
    session.overlays.addText("g003");
    await settle();
    expect(session.overlays.genes.value).toEqual(["G003"]);
    // switched off, nothing is drawn and the choice stays
    session.overlays.setMolecules(false);
    expect(panels["sec:000"]?.overlay).toBeUndefined();
    expect(session.report().panels()[0]?.overlays?.molecules).toMatchObject({ on: false, genes: [], points: 0 });
    session.overlays.setMolecules(true);
    await settle();
    const one = points(panels["sec:000"]);
    const n3 = (refMol.b[3] as number) - (refMol.b[2] as number);
    expect(n3).toBeGreaterThan(0);
    expect(one).toHaveLength(n3 * 2);
    expect(Array.from(one)).toEqual(Array.from(geneSlice(2)));
    // every point of the slice belongs to the gene the file says
    for (let i = refMol.b[2] as number; i < (refMol.b[3] as number); i++) expect(refMol.a[i]).toBe(2);
    expect(session.report().panels()[0]?.overlays?.molecules).toEqual({ available: true, on: true, genes: ["G003"], points: n3, truncated: true });
    expect(panels["sec:000"]?.overlay?.points?.size).toBeLessThan(session.base.pointSize);
    // two genes: the points of both, in the order of the gene codes
    session.overlays.toggle("G008");
    session.overlays.toggle("G003");
    session.overlays.toggle("G003");
    await settle();
    const both = points(panels["sec:000"]);
    expect(Array.from(both)).toEqual([...geneSlice(2), ...geneSlice(7)]);
    expect(session.report().panels()[0]?.overlays?.molecules.points).toBe(n3 + (refMol.b[8] as number) - (refMol.b[7] as number));
    // the section without molecules has none
    expect(session.report().panels()[1]?.overlays?.molecules).toEqual({ available: false, on: true, genes: [], points: 0, truncated: false });
    expect(panels["sec:001"]?.overlay).toBeUndefined();
  });

  it("read the file once however often the genes change, and take a gene away", async () => {
    const { session, panels } = await opened();
    session.overlays.setMolecules(true);
    await settle();
    const before = hits("spatial/000/mol.bin");
    for (const g of ["G001", "G005", "G010", "G002"]) {
      session.overlays.addText(g);
      await settle();
    }
    expect(hits("spatial/000/mol.bin") - before).toBeLessThanOrEqual(1);
    expect(hits("spatial/000/mol.genes.txt.gz")).toBeLessThanOrEqual(2);
    session.overlays.toggle("G001");
    session.overlays.toggle("G005");
    session.overlays.toggle("G010");
    await settle();
    expect(Array.from(points(panels["sec:000"]))).toEqual(Array.from(geneSlice(1)));
    session.overlays.clear();
    expect(panels["sec:000"]?.overlay).toBeUndefined();
    expect(session.report().panels()[0]?.overlays?.molecules.points).toBe(0);
    expect(hits("spatial/000/mol.bin") - before).toBeLessThanOrEqual(1);
  });

  it("tell a gene that no section has, and keep the ones chosen", async () => {
    const { session } = await opened();
    session.overlays.setMolecules(true);
    await settle();
    session.overlays.addText("G004");
    session.overlays.addText("NOPE G006");
    expect(session.overlays.missing.value).toEqual(["NOPE"]);
    expect(session.overlays.genes.value).toEqual(["G004", "G006"]);
  });

  it("go with the outlines on one panel, over the points", async () => {
    const { session, panels } = await opened();
    session.overlays.setMolecules(true);
    session.overlays.setBoundaries(true);
    await settle();
    session.overlays.addText("G002");
    await settle();
    const layer = panels["sec:000"]?.overlay;
    expect(layer?.lines?.segments.length).toBe(126);
    expect(layer?.points?.xy.length).toBe(((refMol.b[2] as number) - (refMol.b[1] as number)) * 2);
    expect(session.status.value).toBe("ready");
    expect(session.report().errors()).toEqual([]);
  });
});
