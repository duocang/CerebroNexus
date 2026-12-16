// TRK-001 to TRK-015, TRK-017 and TRK-C-02 to TRK-C-08 without a browser: the nuclei of the Trekker demo (1,000 real
// nuclei, written to fixture-trekker.cnx by make-trekker.R) against the reference counted from the source object, the
// transition's coordinates and that it sends nothing to the GPU, the colour ranges, the dissolve, the inspector and the QC
// numbers.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Bridge } from "@cnx/bridge";
import { Catalog } from "@cnx/dataset";
import { createPicker } from "@cnx/interact";
import { rampColor } from "@cnx/render";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { DEFAULT_TOKENS } from "@cnx/ui";
import { fadedCat, fadedValues, leastConfident, MARKERS, metaChoices, rangeOf, suggestedGenes, CLUSTER, GENE, META, TYPE } from "../src/pages/trekker/colouring";
import { boundsOf, laidInto, placement } from "../src/pages/trekker/data";
import { externalImage, parseExternal } from "../src/pages/trekker/external";
import { CloneIndex, neighbourhood, NICHE } from "../src/pages/trekker/neighbours";
import { moranRows, positionRows, provenanceRows, rangeNote, salvageNote, statCards } from "../src/pages/trekker/insights";
import { TrekkerSession, TRANSITION_LABEL, TRANSITION_SLIDER, VIEWS } from "../src/pages/trekker/session";
import type { ScatterRenderer } from "../src/pages/scatter/session";
import type { ImagePort } from "../src/pages/spatial/images";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

const HERE = import.meta.dirname;
const FIXTURES = path.resolve(HERE, "..", "..", "tests", "specialist-fixtures");
type Pair = [number, number];
/** What make-trekker.R counted from the source object. */
interface Reference {
  n: number;
  barcodes_first: string[];
  rows: number[];
  xy: Pair[];
  umap: Pair[];
  xy_bounds: [Pair, Pair];
  umap_bounds: [Pair, Pair];
  cell_types: string[];
  type_counts: Record<string, number>;
  clusters: string[];
  type_of_first: string[];
  gene: string;
  gene_range: Pair;
  gene_first: number[];
  fields: Array<{ name: string; min: number; max: number }>;
  conf_first: Record<string, number[]>;
  conf_top_all: number[];
  meta_numeric: string[];
  myelination_range: Pair;
  qc: Record<string, number>;
  moran: Array<{ rank: number; gene: string; I: number }>;
  evidence_n: number;
  examples: Array<{ class: string; n: number }>;
  provenance: Array<{ label: string; value: string }>;
}
const pair = (a: Pair[], k: number): Pair => a[k] as Pair;
const REFERENCE = path.join(FIXTURES, "trekker-reference.json");
const ref = JSON.parse(readFileSync(REFERENCE, "utf8")) as Reference;

describe("the transition's frame (TRK-004)", () => {
  it("lays the UMAP into the tissue's frame with one scale, middle on middle", () => {
    const tissue = boundsOf(Float32Array.from([0, 0, 100, 50]));
    const umap = boundsOf(Float32Array.from([-1, -1, 1, 3]));
    const p = placement(umap, tissue);
    // the UMAP is 2 wide and 4 high, the tissue 100 by 50: the height decides, 12.5 per unit
    expect(p.scale).toBeCloseTo(12.5, 10);
    const placed = laidInto(Float32Array.from([-1, -1, 1, 3, 0, 1]), p);
    expect(Array.from(placed)).toEqual([37.5, 0, 62.5, 50, 50, 25]);
  });

  it("widens bounds that have no extent, so a camera can fit them", () => {
    expect(boundsOf(Float32Array.from([2, 3, 2, 3]))).toEqual([[2, 3], [3, 4]]);
    expect(boundsOf(new Float32Array(0))).toEqual([[0, 1], [0, 1]]);
  });
});

describe("what the colourings do (TRK-005, TRK-007 to TRK-009, LNK-062)", () => {
  it("offers the numeric metadata columns that are not constant, Myelination first when it is there", () => {
    const m = { meta: [{ name: "a", kind: "numeric", min: 1, max: 1 }, { name: "b", kind: "numeric", min: 0, max: 2 }, { name: "Myelination", kind: "numeric", min: -1, max: 1 }, { name: "c", kind: "categorical" }] };
    expect(metaChoices(m as never)).toEqual({ names: ["b", "Myelination"], first: "Myelination" });
    expect(metaChoices({ meta: [{ name: "x", kind: "numeric", min: 0, max: 1 }] } as never).first).toBe("x");
    expect(metaChoices({ meta: [] } as never)).toEqual({ names: [], first: null });
  });

  it("lists the Moran genes first, then the markers the data set has, once each, in its spelling", () => {
    const has = (g: string): string | null => ({ snap25: "Snap25", plp1: "Plp1", dgkb: "Dgkb" })[g.toLowerCase()] ?? null;
    expect(suggestedGenes(["Dgkb", "PLP1", "nothing"], has)).toEqual(["Dgkb", "Plp1", "Snap25"]);
    expect(MARKERS.length).toBe(13);
  });

  it("dissolves the nuclei under the cut of the lowest share and keeps the rest", () => {
    const conf = Float32Array.from({ length: 100 }, (_, i) => i / 100);
    expect(leastConfident(conf, 0)).toBeNull();
    const mask = leastConfident(conf, 20) as Uint8Array;
    expect(mask.reduce((a, b) => a + b, 0)).toBe(20);
    expect(mask[19]).toBe(1);
    expect(mask[20]).toBe(0);
  });

  it("fades a categorical colouring into a second, see-through copy of every colour; a continuous one loses the values", () => {
    const f = fadedCat({ key: "k", title: "t", codes: Uint8Array.from([0, 1, 1]), levels: ["a", "b"], colors: ["#ff0000", "#00ff00"] }, Uint8Array.from([0, 0, 1]), [1]);
    expect(Array.from(f.codes)).toEqual([0, 1, 3]);
    expect(f.colors).toEqual(["#ff0000", "#00ff00", "#ff000026", "#00ff0026"]);
    expect(f.hidden).toEqual([1, 3]);
    expect(Array.from(fadedValues(Float32Array.from([1, 2, 3]), Uint8Array.from([0, 1, 0]))).map((v) => (Number.isNaN(v) ? "nan" : v))).toEqual([1, "nan", 3]);
  });

  it("takes the range the data set gives for a field, else the finite values", () => {
    expect(rangeOf([1, 5, Number.NaN, 3])).toEqual([1, 5]);
    expect(rangeOf([1, 5], { min: 0, max: 10 })).toEqual([0, 10]);
    expect(rangeOf([1, 5], { min: null, max: null })).toEqual([1, 5]);
    expect(rangeOf([Number.NaN])).toEqual([0, 1]);
  });
});

describe("the numbers of the QC tab (TRK-014, TRK-015)", () => {
  const qc = ref.qc as Record<string, number | string>;

  it("makes the six cards from the data set's numbers, each against the vendor's reference line", () => {
    const cards = statCards(qc) ?? [];
    expect(cards.map((c) => c.label)).toEqual(["Total nuclei", "In Trekker library", "Valid spatial barcodes", "At least 1 location", "Confidently positioned", "2+ locations"]);
    expect(cards[0]?.value).toBe((qc.total_nuclei as number).toLocaleString("en-US"));
    expect(cards[4]?.value).toBe(`${(qc.pct_conf as number).toFixed(2)}%`);
    // 62.4 > 40 passes; 22.6 is not under 20
    expect(cards[4]?.state).toBe("ok");
    expect(cards[5]?.state).toBe("warn");
    expect(cards[0]?.state).toBe("");
  });

  it("says where the nuclei are by number of locations, and how many were salvaged, without judging the sample", () => {
    const rows = positionRows(qc) ?? [];
    expect(rows.map((r) => r.n)).toEqual([qc.n_0, qc.n_1, qc.n_2, qc.n_3, qc.n_4p]);
    expect(rows[1]?.percent).toBe(`${(((qc.n_1 as number) / (qc.total_nuclei as number)) * 100).toFixed(2)}%`);
    expect(rows[0]?.handling).toMatch(/^Excluded/);
    expect(salvageNote(qc)).toMatch(/≠ exactly one location/);
    const note = rangeNote(qc) ?? "";
    expect(note).toMatch(/is above the manual's suggested <20%/);
    expect(note).not.toMatch(/must|should|unusable/);
    expect(rangeNote({ pct_2plus: 5 })).toMatch(/is below the manual's suggested <20%/);
  });

  it("leaves a block out when a number it needs is missing, and the others stay", () => {
    expect(statCards({ total_nuclei: 10 })).toBeNull();
    expect(positionRows({ total_nuclei: 10 })).toBeNull();
    expect(salvageNote({})).toBeNull();
    expect(rangeNote({ pct_conf: 5 })).toBeNull();
    expect(statCards(null)).toBeNull();
    expect(provenanceRows({})).toBeNull();
    // without a list of its own the lines are made from the QC record and the notes, and a line without a source is null
    const made = provenanceRows({ qc: { assay: "A", sample_id: "S", eps: "50", min_sb: "5" }, meta: { unit: "um" }, moran: [{ gene: "G", I: 0.1 }] }, "he.png") ?? [];
    expect(made.map(([k]) => k)).toEqual(["Platform / assay", "Sample ID", "Tile ID", "Pipeline version", "Coordinate source", "Coordinate unit", "DBSCAN eps", "minPts", "Histology image", "Moran's I source"]);
    expect(Object.fromEntries(made)).toMatchObject({ "Platform / assay": "A", "Tile ID": null, "Pipeline version": null, "Coordinate unit": "um", minPts: "5", "Histology image": "he.png", "Moran's I source": "Upstream" });
    expect(moranRows({})).toEqual([]);
    expect(moranRows({ moran: [{ gene: "A", I: 0.12345 }, { gene: "B", I: -0.1 }] })).toEqual([{ rank: 1, gene: "A", value: "0.1235" }, { rank: 2, gene: "B", value: "-0.1000" }]);
  });
});

let fixtures: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
const pickersOpen: Picker[] = [];
beforeAll(async () => {
  fixtures = await startServer(FIXTURES);
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  pickersOpen.forEach((p) => p.close());
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await fixtures.close();
});

interface Spy {
  spaces: string[];
  removed: string[];
  /** The `xy` and `xy2` arrays each space was given. */
  given: Map<string, { xy: Float32Array; xy2: Float32Array | undefined }>;
  mixes: number[];
}

async function opened(tweak?: (m: { trekker: Record<string, unknown> | null }) => void, bridge: Pick<Bridge, "derive"> | null = null): Promise<{ session: TrekkerSession; spy: Spy; ds: Awaited<ReturnType<Catalog["select"]>> }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "k", label: "k", fingerprint: "cnx1-bbbb", base_url: `${fixtures.url}/fixture-trekker.cnx` }]);
  const ds = catalog.select("k");
  const spy: Spy = { spaces: [], removed: [], given: new Map(), mixes: [] };
  const port: ScatterRenderer & ImagePort = {
    addSpace: (id, input) => {
      spy.spaces.push(id);
      spy.given.set(id, { xy: input.xy, xy2: input.xy2 });
    },
    removeSpace: (id) => spy.removed.push(id),
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (_id, spec) => {
      if (spec.mix !== undefined) spy.mixes.push(spec.mix);
    },
    removePanel: () => undefined,
    invalidate: () => undefined,
    addImage: () => undefined,
    removeImage: () => undefined,
    hasImage: () => false,
  };
  const picker = createPicker(pickers.create());
  pickersOpen.push(picker);
  // the data set's own manifest is shared; a test that changes it changes its own copy
  const manifest = structuredClone(await ds.manifest());
  if (tweak !== undefined) tweak(manifest as unknown as { trekker: Record<string, unknown> | null });
  const session = new TrekkerSession(ds, manifest, port, picker, DEFAULT_TOKENS, bridge);
  session.resize({ width: 800, height: 400 });
  await session.open();
  return { session, spy, ds };
}

const near = (a: number, b: number, rel = 1e-5): void => expect(Math.abs(a - b)).toBeLessThanOrEqual(rel * Math.max(1, Math.abs(b)));

describe("the page and its two places (TRK-001 to TRK-003, TRK-006, TRK-017)", () => {
  it("shows both places side by side, the same nuclei in both, by cell type", async () => {
    const { session: s } = await opened();
    expect(s.empty).toBe(false);
    expect(s.status.value).toBe("ready");
    expect(s.view.value).toBe("pair");
    const rep = s.report();
    const [space, umap] = rep.panels();
    expect(rep.panels().length).toBe(2);
    expect(space?.space).toBe("trekker:space");
    expect(umap?.space).toBe("trekker:umap");
    expect(space?.nPoints).toBe(ref.n);
    expect(umap?.nPoints).toBe(ref.n);
    expect(s.panels.value[0]?.label).toBe("Spatial");
    expect(s.panels.value[1]?.label).toBe("UMAP");
    // one nucleus has one cell in both panels
    expect(s.panels.value[0]?.set.rows).toBe(s.panels.value[1]?.set.rows);
    expect(rep.drawnRows(0)).toEqual(rep.drawnRows(1));
    expect(space?.colorBy).toEqual({ kind: "category", column: "cell_type" });
    expect(rep.errors()).toEqual([]);
  });

  it("has the places, the cells and the labels the source object has (barcodes, rows, both coordinates, type by cluster)", async () => {
    const { session: s, ds } = await opened();
    const rep = s.report();
    const names = await ds.cellNames();
    (ref.rows as number[]).forEach((row, k) => {
      expect(names[row]).toBe(ref.barcodes_first[k]);
      const [x, y] = rep.coords(0, [row])[0] as number[];
      near(x as number, pair(ref.xy, k)[0]);
      near(y as number, pair(ref.xy, k)[1]);
      const [u, v] = rep.coords(1, [row])[0] as number[];
      near(u as number, pair(ref.umap, k)[0]);
      near(v as number, pair(ref.umap, k)[1]);
    });
    const legend = rep.legend()[0]?.items ?? [];
    expect(legend.map((i) => i.label).sort()).toEqual([...ref.cell_types].sort());
    // the counts are the source's, one per type name (there are 8 types in 18 clusters)
    for (const item of legend) expect(item.count).toBe(ref.type_counts[item.label]);
    expect(s.data?.cluster.levels.slice().sort()).toEqual([...ref.clusters].sort());
    expect(s.data?.type.levels.length).toBe(ref.cell_types.length);
  });

  it("offers four views and names the transition's panel", () => {
    expect(VIEWS.map((v) => v.label)).toEqual(["Side by side", "Spatial only", "UMAP only", "Transition"]);
    expect(TRANSITION_LABEL).toBe("UMAP → Spatial");
    expect(TRANSITION_SLIDER).toBe("Transition (UMAP → Spatial)");
  });

  it("shows one panel for the spatial view, one for the UMAP view and the transition's for the transition", async () => {
    const { session: s } = await opened();
    s.setView("space");
    expect(s.report().panels().map((p) => p.space)).toEqual(["trekker:space"]);
    s.setView("umap");
    expect(s.report().panels().map((p) => p.space)).toEqual(["trekker:umap"]);
    s.setView("morph");
    expect(s.report().panels().map((p) => p.space)).toEqual(["trekker:transition"]);
    expect(s.panels.value[0]?.label).toBe("UMAP → Spatial");
    s.setView("pair");
    expect(s.report().panels().length).toBe(2);
  });

  it("refuses to draw nuclei whose arrays do not line up (TRK-017)", async () => {
    await expect(
      opened((m) => {
        if (m.trekker !== null) m.trekker.n = 999;
      }),
    ).rejects.toThrow(/Trekker/);
  });
});

describe("a selection in one panel is the selection in both (TRK-003, TRK-C-02)", () => {
  it("selects the nuclei of a box in the UMAP and shows the same count in the tissue panel", async () => {
    const { session: s } = await opened();
    const box = s.panelBox("umap") as { x: number; y: number; width: number; height: number };
    // the middle third of the UMAP panel
    await s.box("umap", { x0: box.width / 3, y0: box.height / 3, x1: (box.width * 2) / 3, y1: (box.height * 2) / 3 });
    const rep = s.report();
    const [space, umap] = rep.panels();
    expect(umap?.nSelected).toBeGreaterThan(0);
    expect(space?.nSelected).toBe(umap?.nSelected);
    expect(rep.selection().n).toBe(umap?.nSelected);
    expect(s.selected.value).toBe(umap?.nSelected);
    // and the other way
    s.clearSelection();
    const sbox = s.panelBox("space") as { x: number; y: number; width: number; height: number };
    await s.box("space", { x0: 0, y0: 0, x1: sbox.width / 2, y1: sbox.height / 2 });
    const again = s.report().panels();
    expect(again[0]?.nSelected).toBe(again[1]?.nSelected);
    expect(again[0]?.nSelected).toBeGreaterThan(0);
  });
});

describe("the transition moves the nuclei by one number (TRK-004, TRK-C-03)", () => {
  it("is at the UMAP places at 0, the tissue's at 1, and in between at the linear mix; nothing goes to the GPU for it", async () => {
    const { session: s, spy } = await opened();
    s.setView("morph");
    const key = s.panels.value[0]?.set.key as string;
    const rep = s.report();
    // the frame is worked out here from the source's bounds: one scale for both axes, the middles together
    const [[ux0, ux1], [uy0, uy1]] = ref.umap_bounds as [[number, number], [number, number]];
    const [[tx0, tx1], [ty0, ty1]] = ref.xy_bounds as [[number, number], [number, number]];
    const scale = Math.min((tx1 - tx0) / (ux1 - ux0), (ty1 - ty0) / (uy1 - uy0));
    const p = { scale, dx: (tx0 + tx1) / 2 - (scale * (ux0 + ux1)) / 2, dy: (ty0 + ty1) / 2 - (scale * (uy0 + uy1)) / 2 };
    const uploaded = [...spy.spaces];
    const given = spy.given.get(key);
    const rows = ref.rows as number[];
    for (const mix of [0, 0.5, 1, 0.25, 0]) {
      s.setMix(mix);
      rows.forEach((row, k) => {
        const [x, y] = rep.coords(0, [row])[0] as number[];
        const ux = (pair(ref.umap, k)[0] as number) * p.scale + p.dx;
        const uy = (pair(ref.umap, k)[1] as number) * p.scale + p.dy;
        near(x as number, ux * (1 - mix) + (pair(ref.xy, k)[0] as number) * mix, 1e-5);
        near(y as number, uy * (1 - mix) + (pair(ref.xy, k)[1] as number) * mix, 1e-5);
      });
    }
    // the same two arrays stayed on the GPU for every mix, and the renderer was told only the number
    expect(spy.spaces).toEqual(uploaded);
    expect(spy.given.get(key)).toBe(given);
    expect(given?.xy2).toBeDefined();
    expect(spy.mixes.slice(-5)).toEqual([0, 0.5, 1, 0.25, 0]);
    expect(rep.errors()).toEqual([]);
  });

  it("clamps the mix into 0 to 1", async () => {
    const { session: s } = await opened();
    s.setMix(2);
    expect(s.mix.value).toBe(1);
    s.setMix(-1);
    expect(s.mix.value).toBe(0);
  });
});

describe("the colourings (TRK-005, TRK-007 to TRK-009, TRK-C-04)", () => {
  it("offers the three fixed choices, the metadata when there is a numeric column, and each field by its label", async () => {
    const { session: s } = await opened();
    expect(s.colourOptions().map((c) => ("group" in c ? c.group : undefined))).toEqual([
      "Grouping variables", "Grouping variables", "Expression and analysis", "Expression and analysis",
      "Positioning metrics", "Positioning metrics", "Positioning metrics",
    ]);
    const labels = s.colourOptions().map((c) => c.label);
    expect(labels).toEqual(["Cell type", "Cluster", "Gene expression", "Meta / analysis field", "Spatial purity", "Cross-space concordance", "Position confidence"]);
    expect(s.metas.names.slice().sort()).toEqual([...ref.meta_numeric].sort());
    expect(s.metas.first).toBe("Myelination");
    expect(s.report().controls()["colourChoices"]).toEqual(expect.arrayContaining([TYPE, CLUSTER, GENE, META]));
  });

  it("colours by cluster in 18 levels, and the types in the 8 the source has", async () => {
    const { session: s } = await opened();
    await s.setColour(CLUSTER);
    expect(s.report().legend()[0]?.items.length).toBe(18);
    await s.setColour(TYPE);
    expect(s.report().legend()[0]?.items.length).toBe(8);
  });

  it("colours by a field with the range the data set declares for it, and by the gene with the range of its values", async () => {
    const { session: s } = await opened();
    for (const f of ref.fields as Array<{ name: string; min: number; max: number }>) {
      const entry = s.manifest.trekker?.fields.find((x) => x.name === f.name);
      await s.setColour(`field:${entry?.id}`);
      const c = s.report().panels()[0]?.color;
      expect(c?.ramp).toBe("viridis");
      near((c?.range as [number, number])[0], f.min);
      near((c?.range as [number, number])[1], f.max);
    }
    await s.setGene(ref.gene);
    expect(s.colour.value).toBe(GENE);
    const p = s.report().panels()[0];
    expect(p?.colorBy).toEqual({ kind: "gene", genes: [ref.gene] });
    near((p?.color?.range as [number, number])[0], ref.gene_range[0]);
    near((p?.color?.range as [number, number])[1], ref.gene_range[1]);
    // the colour each of five nuclei is drawn in is the ramp's colour for the source's own value of the gene
    const range = ref.gene_range as [number, number];
    const drawn = s.report().colorOf(0, ref.rows);
    (ref.gene_first as number[]).forEach((v, k) => expect(drawn[k]).toBe(rampColor("viridis", v, range[0], range[1])));
  });

  it("starts the gene on the first suggestion, the Moran genes first and the markers the data set has after them", async () => {
    const { session: s } = await opened();
    const suggested = ((s.report().stats?.() ?? {})["trekker"] as { suggested: string[] }).suggested;
    expect(suggested.slice(0, ref.moran.length)).toEqual(ref.moran.map((m: { gene: string }) => m.gene).filter((g: string) => suggested.includes(g)));
    expect(s.gene.value).toBe(suggested[0]);
    expect(s.names.value?.search("").slice(0, 3).map((i) => s.names.value?.names[i])).toEqual(suggested.slice(0, 3));
  });

  it("takes any gene of the data set by its name in any case and a name it has not without an error", async () => {
    const { session: s } = await opened();
    await s.setGene(String(ref.gene).toUpperCase());
    expect(s.report().errors()).toEqual([]);
    expect(s.report().panels()[0]?.nPoints).toBe(ref.n);
    await s.setGene("NoSuchGeneAnywhere");
    expect(s.report().errors()).toEqual([]);
    expect(s.status.value).toBe("ready");
  });

  it("colours by a numeric metadata column over the nuclei, Myelination first", async () => {
    const { session: s } = await opened();
    await s.setColour(META);
    const c = s.report().panels()[0]?.color;
    near((c?.range as [number, number])[0], ref.myelination_range[0]);
    near((c?.range as [number, number])[1], ref.myelination_range[1]);
    expect(s.report().panels()[0]?.colorBy).toEqual({ kind: "number", column: "Myelination" });
  });
});

describe("the dissolve and the evidence (LNK-062, TRK-C-07)", () => {
  it("fades the least confident fifth with a lower opacity, and nothing else", async () => {
    const { session: s } = await opened();
    const rows = Array.from({ length: ref.n as number }, (_, i) => i);
    const before = s.report().colorOf(0, rows);
    await s.setDissolve(20);
    const after = s.report().colorOf(0, rows);
    const faded = after.filter((c) => c.length === 9);
    // a fifth of 1,000 nuclei, the ones with the lowest confidence: worked out here from the source's numbers (ties in the order of the nuclei)
    const conf = ref.conf_top_all as number[];
    const order = rows.slice().sort((a, b) => (conf[a] as number) - (conf[b] as number) || a - b);
    const expected = new Set(order.slice(0, 200));
    expect(faded.length).toBe(200);
    rows.forEach((r, i) => expect((after[i] as string).length === 9).toBe(expected.has(r)));
    expect(((s.report().stats?.() ?? {})["trekker"] as { dissolved: number }).dissolved).toBe(faded.length);
    expect(faded.every((c) => c.endsWith("26"))).toBe(true);
    // the others keep their colour
    rows.forEach((r, i) => {
      if ((after[i] as string).length === 7) expect(after[i]).toBe(before[i]);
      else expect((after[i] as string).slice(0, 7)).toBe(before[i]);
    });
    await s.setDissolve(0);
    expect(s.report().colorOf(0, rows).every((c) => c.length === 7)).toBe(true);
  });

  it("marks the nuclei that have evidence, as many as the data set has", async () => {
    const { session: s } = await opened();
    expect(s.hasEvidence()).toBe(true);
    s.setEvidence(true);
    const e = ((s.report().stats?.() ?? {})["trekker"] as { evidence: { on: boolean; nuclei: number } }).evidence;
    expect(e).toEqual({ on: true, nuclei: ref.evidence_n });
  });
});

describe("the inspector (TRK-012, TRK-C-05)", () => {
  it("has the barcode, both places, the fields, the placement numbers and every metadata column of a nucleus, and asks R for none", async () => {
    const { session: s } = await opened();
    const k = 0;
    const row = (ref.rows as number[])[k] as number;
    await s.inspector.show(row, row, null);
    const r = s.inspector.report() as { barcode: string; tissue: Pair; umap: Pair; title: string; meta: Record<string, string>; positioning: Record<string, string> };
    expect(r.barcode).toBe(ref.barcodes_first[k]);
    near(r.tissue[0], pair(ref.xy, k)[0]);
    near(r.umap[1], pair(ref.umap, k)[1]);
    expect(r.title).toBe(ref.type_of_first[k]);
    expect(Object.keys(r.meta)).toEqual(expect.arrayContaining(["cell_type", "cluster", "nUMI", "Myelination"]));
    expect(r.positioning["Spatial purity"]).toBeDefined();
    // as the old card writes them
    expect(r.positioning["positioning evidence"]).toBe("none");
    expect(r.positioning["bead noise"]).toBe(`${Math.round(((ref.conf_first.prop_noise as number[])[k] as number) * 100)}%`);
    expect(r.positioning["spatial barcodes"]).toBe(((ref.conf_first.sb_total as number[])[k] as number).toLocaleString("en-US"));
    expect(s.inspector.open.value).toBe(true);
    expect(s.inspector.tab.value).toBe("cell");
  });

  it("keeps the insights closed until the user opens them", async () => {
    const { session: s } = await opened();
    expect(s.inspector.open.value).toBe(false);
    s.inspector.toggle();
    expect(s.inspector.open.value).toBe(true);
    s.inspector.openTab("moran");
    expect(s.inspector.tab.value).toBe("moran");
  });
});

describe("the QC and Moran tabs from the data set (TRK-014, TRK-015)", () => {
  it("has the cards, the position table, the provenance and the Moran rows the source has, in order", async () => {
    const { session: s } = await opened();
    const info = s.info.value;
    const cards = statCards(info.qc) ?? [];
    expect(cards[0]?.value).toBe((ref.qc.total_nuclei as number).toLocaleString("en-US"));
    expect(cards.map((c) => c.value.replace("%", ""))[1]).toBe((ref.qc.pct_in_lib as number).toFixed(2));
    expect(cards[3]?.value).toBe(`${(ref.qc.pct_positioned as number).toFixed(2)}%`);
    expect(positionRows(info.qc)?.map((r) => r.n)).toEqual([ref.qc.n_0, ref.qc.n_1, ref.qc.n_2, ref.qc.n_3, ref.qc.n_4p]);
    expect(provenanceRows(info)?.map(([k]) => k)).toEqual(ref.provenance.map((p: { label: string }) => p.label));
    const moran = moranRows(info);
    expect(moran.length).toBe(ref.moran.length);
    ref.moran.forEach((m: { rank: number; gene: string; I: number }, i: number) => {
      expect(moran[i]?.gene).toBe(m.gene);
      expect(moran[i]?.rank).toBe(i + 1);
      expect(moran[i]?.value).toBe(m.I.toFixed(4));
    });
    expect(s.examples().map((e) => [e.class, e.n])).toEqual(ref.examples.map((e: { class: string; n: number }) => [e.class, e.n]));
  });

  it("colours by a gene from the Moran table's link", async () => {
    const { session: s } = await opened();
    await s.setGene(moranRows(s.info.value)[0]?.gene ?? null);
    expect(s.report().panels()[0]?.colorBy).toEqual({ kind: "gene", genes: [(ref.moran[0] as { gene: string }).gene] });
  });
});

describe("the picture the app gives instead of the data set's own (TRK-010, FP-06)", () => {
  const answer = { image: true, url: "/cnx-data/derived/fp/trekker-0123456789abcdef.png", width: 600, height: 400, label: "H&E" };
  const asks: Array<{ kind: string; fingerprint: string }> = [];
  const bridge = (res: Record<string, unknown> | Error): Pick<Bridge, "derive"> => ({
    derive: (r) => {
      asks.push({ kind: r.kind, fingerprint: r.fingerprint });
      return res instanceof Error ? Promise.reject(res) : Promise.resolve(res);
    },
  });

  it("reads R's answer: a size and an address, a name, and bounds only when they are sound", () => {
    expect(parseExternal({ image: false })).toBeNull();
    expect(parseExternal(null)).toBeNull();
    expect(parseExternal({ ...answer, width: 0 })).toBeNull();
    expect(parseExternal({ ...answer, url: undefined })).toBeNull();
    expect(parseExternal(answer)).toEqual({ url: answer.url, width: 600, height: 400, label: "H&E", bounds: null });
    expect(parseExternal({ ...answer, bounds: [0, 600, 0, 400] })?.bounds).toEqual([[0, 600], [0, 400]]);
    expect(parseExternal({ ...answer, bounds: [5, 1, 0, 400] })?.bounds).toBeNull();
    expect(parseExternal({ ...answer, bounds: [0, 600, 0] })?.bounds).toBeNull();
    expect(parseExternal({ image: true, url: "u", width: 2, height: 2 })?.label).toBe("Histology image");
  });

  it("puts the picture on the bounds the app gave, first pixel row at the highest y", () => {
    const img = externalImage({ url: "u", width: 600, height: 400, label: "x", bounds: [[100, 700], [50, 450]] }, [[0, 1], [0, 1]]);
    expect(img.affine).toEqual([1, 0, 0, -1, 100, 450]);
    expect(img.levels.length).toBe(1);
    expect(img.levels[0]?.res.path).toBe("u");
  });

  it("keeps the author viewport independent of the tissue placement in y-up coordinates", () => {
    const p = parseExternal({ ...answer, bounds: [0, 600, 0, 400], viewport_bounds: [100, 200, 50, 150],
      align: { dx: 4, dy: 8, scale_x: 2, flip_y: true, opacity: 0.3 } });
    expect(p?.viewport).toEqual([[100, 200], [50, 150]]);
    if (!p) throw new Error("Missing external picture");
    const img = externalImage(p, [[0, 1], [0, 1]]);
    expect(img.affine.map(x => x || 0)).toEqual([2, 0, 0, 1, -296, 8]);
    expect(img.opacity).toBe(0.3);
    const turned = externalImage({ ...p, align: { rotation: 90 } }, [[0, 1], [0, 1]]);
    expect(turned.affine[1]).toBeCloseTo(1);
    expect(turned.affine[4]).toBeCloseTo(100);
    expect(turned.affine[5]).toBeCloseTo(-100);
  });

  it("fits the picture into the nuclei's bounds, keeping its shape, in the middle", () => {
    const img = externalImage({ url: "u", width: 600, height: 400, label: "x", bounds: null }, [[0, 300], [0, 300]]);
    // 300 / 600 = 0.5 is the largest scale that fits; 200 of height is used, 50 is left on each side
    expect(img.affine).toEqual([0.5, 0, 0, -0.5, 0, 250]);
  });

  it("asks R once, for this data set's picture, and shows it before the data set's own", async () => {
    asks.length = 0;
    const { session: s, ds } = await opened(undefined, bridge(answer));
    expect(asks).toEqual([{ kind: "trekker_image", fingerprint: ds.fingerprint }]);
    expect(s.external.value?.label).toBe("H&E");
    expect(s.picture()?.images.map((i) => i.id)).toEqual(["external", ...(s.picture()?.images.slice(1).map((i) => i.id) ?? [])]);
    expect(s.images.current(s.picture() as NonNullable<ReturnType<typeof s.picture>>)?.id).toBe("external");
    expect(s.images.alignOf(s.picture() as NonNullable<ReturnType<typeof s.picture>>, s.images.current(s.picture() as NonNullable<ReturnType<typeof s.picture>>) as never).opacity).toBe(0.5);
    expect(s.controls().picture).toMatchObject({ id: "external", label: "H&E", external: true, opacity: 0.5 });
    // the picture is drawn from the address R gave, not from the data set's folder
    const sec = s.picture() as NonNullable<ReturnType<typeof s.picture>>;
    expect(ds.url(sec.images[0]?.levels[0]?.res as { path: string })).toBe(answer.url);
  });

  it("falls back to the data set's own picture when the app has none or R refuses", async () => {
    for (const b of [bridge({ image: false }), bridge(new Error("no")), null]) {
      const { session: s } = await opened(undefined, b);
      expect(s.external.value).toBeNull();
      expect(s.picture()?.images.every((i) => i.id !== "external") ?? true).toBe(true);
    }
  });
});

describe("the neighbourhood and the clone of a nucleus (FP-06)", () => {
  it("counts the nuclei within the radius by type, most frequent first, the nucleus itself not counted", () => {
    const xy = new Float32Array([0, 0, 3, 4, 6, 8, 100, 100, 1, 1]);
    const codes = [0, 1, 1, 0, 1];
    const r = neighbourhood(xy, 0, 5, codes, ["a", "b"]);
    // (3,4) at exactly 5 and (1,1) count; (0,0) is the nucleus itself and (6,8) is at 10
    expect(r.total).toBe(2);
    expect(r.rows).toEqual([{ label: "b", n: 2, share: 1 }]);
    expect(neighbourhood(xy, 3, 5, codes, ["a", "b"])).toEqual({ radius: 5, total: 0, rows: [] });
  });

  it("offers the radii the old page offers", () => {
    expect([NICHE.min, NICHE.max, NICHE.step, NICHE.initial]).toEqual([50, 500, 25, 250]);
  });

  it("finds the clone of a cell, its size and expansion level, and none for a cell without one", () => {
    const rows = [10, 11, 12, 13, 14, 15, 16];
    // clone 0 has six cells, clone 1 one, the last cell has no clone
    const ids = Int32Array.from([0, 0, 0, 0, 0, 0, 1, -2147483648].slice(0, 7));
    const index = new CloneIndex({ receptor: "TCR", rows, ids, nClones: 2 });
    expect(index.find(10)).toEqual({ receptor: "TCR", clone: "Clone 1", size: 6, level: "Medium" });
    expect(index.find(16)).toEqual({ receptor: "TCR", clone: "Clone 2", size: 1, level: "Single" });
    expect(index.find(99)).toBeNull();
    const without = new CloneIndex({ receptor: "TCR", rows: [1], ids: Int32Array.from([-2147483648]), nClones: 1 });
    expect(without.find(1)).toBeNull();
  });

  it("shows the neighbours of the clicked nucleus as the reference positions give them, and counts again for a new radius", async () => {
    const { session: s } = await opened();
    const k = 3;
    const row = (ref.rows as number[])[k] as number;
    const at = (radius: number): number => {
      // counted from the places of all nuclei; the reference gives the clicked nucleus's own place
      const [x, y] = pair(ref.xy, k);
      const all = s.data?.xy as Float32Array;
      let n = 0;
      for (let j = 0; j < all.length; j += 2) if (Math.hypot((all[j] as number) - x, (all[j + 1] as number) - y) <= radius) n++;
      return n - 1;
    };
    expect(at(250)).toBeGreaterThan(0);
    const nucleus = (s.data?.rows as Uint32Array).indexOf(row);
    await s.inspector.show(row, nucleus, null);
    const first = s.inspector.record.value?.neighbourhood;
    expect(first?.radius).toBe(250);
    expect(first?.total).toBe(at(250));
    expect(first?.rows.reduce((a, r) => a + r.n, 0)).toBe(at(250));
    s.inspector.openTab("qc");
    s.setRadius(100);
    await vi.waitFor(() => expect(s.inspector.record.value?.neighbourhood?.total).toBe(at(100)));
    // counting again does not take the user back to the Cell inspector tab
    expect(s.inspector.tab.value).toBe("qc");
    s.setRadius(10_000);
    expect(s.radius.value).toBe(500);
    expect(s.controls()).toBeDefined();
    expect(s.inspector.report()?.clones).toEqual([]);
  });
});
