// VIV-19: large tiled pictures on the Linked views page. The real session over the sample data set with a tiled picture put
// into its manifest and a tile store that counts: the section panel asks for the tiles of the picture it shows, a saved
// view read back in a new session gives the same channels and plane (and so the same layer), a plane or channel the picture
// lacks is refused with the name of the field, and a data set that is left drops its requests.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { PanelSpec, SpaceInput } from "@cnx/render";
import { imageViewKey, setChannel, setPlane, setSplit } from "@cnx/state";
import { createPicker } from "@cnx/interact";
import type { Picker } from "@cnx/interact";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { LinkedSession } from "../src/pages/linked/session";
import type { LinkedRenderer } from "../src/pages/linked/session";
import { parseView, viewText } from "../src/pages/linked/view";
import { factsOf, loadView, viewOf } from "../src/pages/linked/viewapply";
import { fakeTiles } from "./helpers/tile-port";
import type { FakeTiles } from "./helpers/tile-port";
import { settle, tiled, TileStore, until } from "./helpers/tiled-picture";
import { pickWorkerFactory } from "./helpers/pick-harness";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";

let server: Server;
let factory: Awaited<ReturnType<typeof nodeWorkerFactory>>;
let store: Store;
let pickers: Awaited<ReturnType<typeof pickWorkerFactory>>;
beforeAll(async () => {
  server = await startServer();
  factory = await nodeWorkerFactory();
  store = createStore({ createWorker: factory.create, workers: 2, maxBytes: 64 * 1024 * 1024 });
  pickers = await pickWorkerFactory();
}, 60_000);
afterAll(async () => {
  store.close();
  factory.cleanup();
  pickers.cleanup();
  await server.close();
});
const open: Picker[] = [];
afterAll(() => open.forEach((p) => p.close()));

interface Rig {
  ds: Dataset;
  session: LinkedSession;
  panels: Record<string, PanelSpec>;
  tiles: FakeTiles;
  tileStore: TileStore;
}

let serial = 0;
/** The sample data set with a tiled picture on its first section. */
async function rig(fingerprint = `cnx1-lv19${(serial++).toString(16)}`, hold = false): Promise<Rig> {
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "tiny", label: "Tiny", fingerprint, base_url: `${server.url}/tiny.cnx` }]);
  const ds = catalog.select("tiny");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const tileStore = new TileStore();
  tileStore.held = hold;
  Object.defineProperty(ds, "tileStore", { value: tileStore });
  ds.tileUrl = (section, image, q) => `http://tiles/${section}/${image}?l=${q.level}&x=${q.x}&y=${q.y}&c=${q.channels.join(",")}${q.z === undefined ? "" : `&z=${q.z}`}${q.t === undefined ? "" : `&t=${q.t}`}`;
  const manifest = await ds.manifest();
  const sections = manifest.spatial?.sections;
  if (sections?.[0] === undefined) throw new Error("the sample has no sections");
  manifest.spatial = { ...manifest.spatial, sections: sections.map((s, i) => (i === 0 ? { ...s, images: [tiled("t000", { width: 2048, height: 1024 })] } : s)) } as NonNullable<typeof manifest.spatial>;
  const panels: Record<string, PanelSpec> = {};
  const tiles = fakeTiles();
  const port: LinkedRenderer = {
    addSpace: (_id: string, _input: SpaceInput) => undefined,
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
  const session = new LinkedSession(ds, manifest, port, picker);
  session.resize({ width: 800, height: 400 });
  await session.open();
  await until(() => tileStore.urls.length > 0);
  await settle();
  return { ds, session, panels, tiles, tileStore };
}

const KEY = imageViewKey("000", "t000");
const sectionPanel = (r: Rig): PanelSpec | undefined => Object.entries(r.panels).find(([id]) => !id.endsWith("-overview") && id.startsWith("lk:sec:"))?.[1];

describe("the section panel of the Linked views page", () => {
  it("asks for the tiles of its picture, and of no other section", async () => {
    const r = await rig();
    expect(r.tileStore.urls.length).toBeGreaterThan(0);
    expect(r.tileStore.sections()).toEqual(["000"]);
    expect(sectionPanel(r)?.tiles?.channels).toHaveLength(3);
    expect(Object.entries(r.panels).filter(([id, p]) => !id.endsWith("-overview") && p.tiles !== undefined)).toHaveLength(1);
    expect(r.tiles.held.size).toBe(1);
  });

  it("draws the channels and the plane of the view state", async () => {
    const r = await rig();
    const asked = r.tileStore.urls.length;
    r.session.state.value = setChannel(r.session.state.value, KEY, 1, { visible: false });
    r.session.push();
    await settle();
    expect(sectionPanel(r)?.tiles?.channels.map((c) => c.visible)).toEqual([true, false, true]);
    expect(r.tileStore.urls.length).toBe(asked);
    r.session.state.value = setPlane(r.session.state.value, KEY, { z: 2 });
    r.session.push();
    await settle();
    expect(sectionPanel(r)?.tiles?.plane).toEqual({ z: 2, t: 0 });
    expect(r.tileStore.of("000").slice(asked).every((q) => q.get("z") === "2")).toBe(true);
  });
});

describe("the saved view with a tiled picture", () => {
  it("is read back in a new session with the same channels, the same plane and so the same layer", async () => {
    const a = await rig();
    let s = setChannel(a.session.state.value, KEY, 0, { color: "#ffff00", window: [5, 400] });
    s = setChannel(s, KEY, 2, { visible: false });
    s = setPlane(s, KEY, { z: 1 });
    s = setSplit(s, KEY, true);
    a.session.state.value = s;
    a.session.push();
    await settle();
    const text = viewText(viewOf(a.session), true);
    expect(text).toContain("imageViews");
    const b = await rig(a.session.fingerprint);
    await loadView(b.session, text);
    await settle();
    expect(b.session.state.value.imageViews).toEqual(a.session.state.value.imageViews);
    const la = sectionPanel(a)?.tiles;
    const lb = sectionPanel(b)?.tiles;
    expect(lb).toBeDefined();
    expect(lb?.channels).toEqual(la?.channels);
    expect(lb?.plane).toEqual(la?.plane);
    expect(lb?.plane).toEqual({ z: 1, t: 0 });
    expect(lb?.split).toEqual(la?.split);
    // and writing it again says the same
    expect(viewText(viewOf(b.session), true)).toBe(text);
  });

  it("is refused with the name of the field when the plane or the channel is not the picture's, and nothing changes", async () => {
    const a = await rig();
    const text = viewText(viewOf(a.session), false);
    const facts = factsOf(a.session);
    const refuse = (view: unknown): string => {
      const copy = JSON.parse(text) as { state: { imageViews: Record<string, unknown> } };
      copy.state.imageViews = { [KEY]: view };
      try {
        parseView(JSON.stringify(copy), facts);
      } catch (e) {
        return (e as Error).message;
      }
      return "";
    };
    expect(refuse({ channels: {}, z: 3 })).toMatch(/\$\.state\.imageViews\.000\/t000.*z/);
    expect(refuse({ channels: {}, t: 1 })).toMatch(/\$\.state\.imageViews\.000\/t000.*t/);
    expect(refuse({ channels: { 5: { visible: false } } })).toMatch(/\$\.state\.imageViews\.000\/t000/);
    expect(refuse({ channels: {}, z: 2 })).toBe("");
    const before = a.session.state.value.imageViews;
    await expect(loadView(a.session, text.replace(/"imageViews":\s*\{\}/, `"imageViews":{"${KEY}":{"channels":{},"z":9}}`))).rejects.toThrow();
    expect(a.session.state.value.imageViews).toEqual(before);
  });
});

describe("a data set that is left", () => {
  it("takes its requests back and drops what arrives late", async () => {
    const r = await rig(undefined, true);
    expect(r.tileStore.urls.length).toBeGreaterThan(0);
    const puts = r.tiles.puts.length;
    r.session.dispose();
    r.ds.close();
    await settle();
    expect(r.tileStore.aborted.length).toBe(r.tileStore.urls.length);
    r.tileStore.release();
    await settle();
    expect(r.tiles.puts.length).toBe(puts);
    expect(r.session.error.value).toBeNull();
  });
});
