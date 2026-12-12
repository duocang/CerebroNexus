// P-01: the colours of the levels, the author's starting choices, and the
// page's session: changing what is shown asks the store for what is missing and
// tells the renderer, and nothing else.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import { DEFAULT_PALETTE, extendPalette, levelColors } from "@cnx/derive";
import type { Manifest } from "@cnx/protocol";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { groupNames, initialChoice } from "../src/pages/projection/data";
import { ProjectionSession } from "../src/pages/projection/session";
import type { RendererPort } from "../src/pages/projection/session";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

describe("colours of the levels", () => {
  it("are the built-in palette up to 40, then each the farthest from the others, as the Builder makes them", () => {
    expect(extendPalette(DEFAULT_PALETTE, 3)).toEqual(["#FFC312", "#C4E538", "#12CBC4"]);
    // the values of R's eng_palette_extend(ENG_PALETTE_CEREBRO, 45)
    expect(extendPalette(DEFAULT_PALETTE, 45).slice(40)).toEqual(["#0000FF", "#00FF00", "#FF00FF", "#424D00", "#00FF90"]);
  });

  it("do not change when a level is added", () => {
    const a = extendPalette(DEFAULT_PALETTE, 41);
    const b = extendPalette(DEFAULT_PALETTE, 42);
    expect(b.slice(0, 41)).toEqual(a);
    expect(a).toHaveLength(41);
  });

  it("take the author's colours, then the user's choice, over the built-in ones", () => {
    expect(levelColors(3, null)).toEqual(DEFAULT_PALETTE.slice(0, 3));
    expect(levelColors(3, ["#112233", null, "#445566"])).toEqual(["#112233", DEFAULT_PALETTE[1], "#445566"]);
    expect(levelColors(3, ["#112233", null, "#445566"], ["#000000"])).toEqual(["#000000", DEFAULT_PALETTE[1], "#445566"]);
  });
});

const meta = (name: string, kind: string) => ({ name, kind });
function manifestOf(over: Record<string, unknown>): Manifest {
  return {
    n_cells: 10,
    meta: [meta("cluster", "categorical"), meta("cell_type", "categorical"), meta("nUMI", "numeric")],
    groups: { columns: ["cluster", "cell_type"], main_group: "cluster", cell_cycle: null },
    projections: [
      { id: "000", name: "umap" },
      { id: "001", name: "pca" },
    ],
    defaults: null,
    ...over,
  } as unknown as Manifest;
}

describe("the starting choices", () => {
  it("are the first projection and the main group when the author said nothing", () => {
    expect(initialChoice(manifestOf({}))).toEqual({ projection: "000", group: "cluster" });
  });

  it("are the author's projection and colour column when given", () => {
    const m = manifestOf({ defaults: { projection: "pca", color_by: "cell_type" } });
    expect(initialChoice(m)).toEqual({ projection: "001", group: "cell_type" });
  });

  it("ignore a default that is not there, and offer only grouping columns", () => {
    const m = manifestOf({ defaults: { projection: "nope", color_by: "nUMI" } });
    expect(initialChoice(m)).toEqual({ projection: "000", group: "cluster" });
    expect(groupNames(m)).toEqual(["cluster", "cell_type"]);
    // no registered groups: every categorical column
    expect(groupNames(manifestOf({ groups: { columns: [], main_group: null, cell_cycle: null } }))).toEqual(["cluster", "cell_type"]);
  });

  it("refuse a data set with no projection", () => {
    expect(() => initialChoice(manifestOf({ projections: [] }))).toThrow(/no projection/);
  });
});

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;

beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
}, 60_000);
afterAll(async () => {
  store.close();
  factory.cleanup();
  await server.close();
});

interface Calls {
  spaces: { id: string; input: SpaceInput }[];
  panels: PanelSpec[];
  flags: Uint8Array[];
  invalidated: number;
}
function fakeRenderer(): { port: RendererPort; calls: Calls } {
  const calls: Calls = { spaces: [], panels: [], flags: [], invalidated: 0 };
  const port: RendererPort = {
    addSpace: (id, input) => void calls.spaces.push({ id, input }),
    removeSpace: () => undefined,
    setFlags: (_id, flags) => void calls.flags.push(flags),
    setOrder: () => undefined,
    setPanel: (_id, spec) => void calls.panels.push(spec),
    invalidate: () => void (calls.invalidated += 1),
  };
  return { port, calls };
}

async function opened(): Promise<{ ds: Dataset; session: ProjectionSession; calls: Calls }> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint: "cnx1-aaaa", base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  const { port, calls } = fakeRenderer();
  const session = new ProjectionSession(ds, await ds.manifest(), port);
  session.resize({ width: 600, height: 400 });
  await session.open();
  return { ds, session, calls };
}
const hits = (rel: string) => server.hits.get(`/tiny.cnx/${rel}`) ?? 0;

describe("the page's session", () => {
  it("opens on the author's projection and colour column and draws the cells", async () => {
    const { session, calls } = await opened();
    expect(session.status.value).toBe("ready");
    const panel = session.state.value.panels[0];
    expect(panel?.space).toEqual({ kind: "projection", id: "000" });
    expect(panel?.colorBy).toEqual({ kind: "meta", column: "cell_type" });
    expect(calls.spaces).toHaveLength(1);
    expect(calls.spaces[0]?.input.xy).toHaveLength(600);
    const spec = calls.panels.at(-1) as PanelSpec;
    expect(spec.coloring.kind).toBe("cat");
    expect(spec.size).toBe(4);
    expect(spec.opacity).toBeCloseTo(0.8);
    expect(spec.share).toBe(1);
    // the author's colours for cell_type
    expect(spec.coloring.kind === "cat" && spec.coloring.colors).toEqual(["#d95f02", "#7570b3", "#e7298a", "#1b9e77"]);
    expect(calls.flags.at(-1)?.every((f) => f === 0)).toBe(true);
  });

  it("changes colour column, point size, opacity and share without a new upload or a new request", async () => {
    const { session, calls } = await opened();
    await session.setColumn("sample");
    await session.setColumn("cluster"); // loads one more column
    const before = { sp: calls.spaces.length, h: hits("proj/000.f32") };
    const meta0 = hits("meta/001.u8");
    await session.setColumn("sample");
    session.setAppearance({ pointSize: 2.5 });
    session.setAppearance({ opacity: 0.4 });
    session.setAppearance({ pct: 50 });
    expect(calls.spaces).toHaveLength(before.sp);
    expect(hits("proj/000.f32")).toBe(before.h);
    expect(hits("meta/001.u8")).toBe(meta0);
    const spec = calls.panels.at(-1) as PanelSpec;
    expect(spec.size).toBe(10);
    expect(spec.opacity).toBe(0.4);
    expect(spec.share).toBe(0.5);
    expect(session.pointSize.value).toBe(10);
    expect(spec.coloring.kind === "cat" && spec.coloring.colors).toHaveLength(3);
  });

  it("uploads each projection's coordinates once, and gives a 3D one its z and a 3D camera", async () => {
    const { session, calls } = await opened();
    await session.setProjection("001");
    expect(session.state.value.panels[0]?.camera.kind).toBe("3d");
    expect(calls.spaces.at(-1)?.input.z).toHaveLength(300);
    expect(calls.spaces.at(-1)?.input.xy).toHaveLength(600);
    await session.setProjection("000");
    await session.setProjection("001");
    expect(session.uploads).toEqual(["000", "001"]);
    expect(session.state.value.panels[0]?.camera.kind).toBe("3d");
    await session.setProjection("002");
    expect(session.state.value.panels[0]?.camera.kind).toBe("2d");
  });

  it("keeps the last ask when two come at once, and says what went wrong", async () => {
    const { session } = await opened();
    const first = session.setProjection("002");
    const second = session.setProjection("000");
    await Promise.all([first, second]);
    expect(session.state.value.panels[0]?.space.id).toBe("000");
    expect(session.status.value).toBe("ready");
    await session.setColumn("not_a_column");
    expect(session.status.value).toBe("error");
    expect(session.error.value).toMatch(/not_a_column/);
  });
});

describe("the legend and hiding a level (P-02)", () => {
  const counts = (s: ProjectionSession) => s.legend.value.map((i) => i.count);

  it("counts the cells of each level, as the manifest does", async () => {
    const { session } = await opened();
    expect(session.legend.value.map((i) => i.label)).toEqual(["B cell", "Myeloid", "NK", "T cell"]);
    expect(counts(session)).toEqual([75, 75, 75, 75]);
    expect(session.legend.value.map((i) => i.color)).toEqual(["#d95f02", "#7570b3", "#e7298a", "#1b9e77"]);
    expect(session.shown.value).toBe(300);
  });

  it("hides a level: its points and its count go, the rest stay, and coordinates are not uploaded again", async () => {
    const { session, calls } = await opened();
    const uploads = calls.spaces.length;
    session.toggleLevel(1);
    expect(counts(session)).toEqual([75, 0, 75, 75]);
    expect(session.shown.value).toBe(225);
    expect(session.legend.value[1]?.hidden).toBe(true);
    // the flags of the hidden level's cells say hidden, nothing else does
    const codes = (session.group("cell_type") as { column: { codes: Uint8Array } }).column.codes;
    const flags = calls.flags.at(-1) as Uint8Array;
    for (let i = 0; i < 300; i++) expect(flags[i]).toBe(codes[i] === 1 ? 1 : 0);
    session.toggleLevel(1);
    expect(counts(session)).toEqual([75, 75, 75, 75]);
    expect(calls.spaces).toHaveLength(uploads);
  });

  it("isolates a level, and shows all again when it is already the only one", async () => {
    const { session } = await opened();
    session.isolateLevel(2);
    expect(counts(session)).toEqual([0, 0, 75, 0]);
    expect(session.shown.value).toBe(75);
    session.isolateLevel(2);
    expect(counts(session)).toEqual([75, 75, 75, 75]);
  });

  it("counts only the cells drawn when a share is shown", async () => {
    const { session } = await opened();
    session.setAppearance({ pct: 50 });
    expect(session.shown.value).toBe(150);
    expect(counts(session).reduce((a, b) => a + b, 0)).toBe(150);
    // the same cells stay when the share grows
    const small = [...counts(session)];
    session.setAppearance({ pct: 100 });
    expect(counts(session).every((c, i) => c >= (small[i] as number))).toBe(true);
  });

  it("keeps what is hidden of one column when another column is coloured, and the legend follows the colour column", async () => {
    const { session } = await opened();
    session.toggleLevel(0);
    await session.setColumn("sample");
    // the hidden B cells (a quarter of each sample) stay hidden: they are not drawn under any colouring
    expect(counts(session)).toEqual([75, 75, 75]);
    expect(session.shown.value).toBe(225);
    expect(session.legend.value.map((i) => i.hidden)).toEqual([false, false, false]);
  });
});
