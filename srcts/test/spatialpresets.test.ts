// SPT-019, B-13c: the author's presets of a section and of a ROI, read from the data set `presets.cnx` the writer made
// (tests/protocol-samples/make-presets.R): the turn, the size and the opacity of the points, and a picture's opacity.
// The sample opens as a grid of three sections: "tuned" (turned 30 degrees, flipped on y, points of 8 at 0.4, and
// ROIs of its own), "plain" (no preset, two pictures) and "partial" (only a point size, and a turned ROI).
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Catalog } from "@cnx/dataset";
import type { Dataset } from "@cnx/dataset";
import type { PanelSpec } from "@cnx/render";
import { createStore } from "@cnx/store";
import type { Store } from "@cnx/store";
import { SpatialSession } from "../src/pages/spatial/session";
import type { SpatialRenderer } from "../src/pages/spatial/session";
import { panelOpacity, withRoi } from "../src/pages/spatial/looks";
import { nodeWorkerFactory, startServer } from "./helpers/store-harness";
import type { Server } from "./helpers/store-harness";
import { fakeTiles } from "./helpers/tile-port";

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

async function until(done: () => boolean): Promise<void> {
  const stop = Date.now() + 60_000;
  while (!done()) {
    if (Date.now() > stop) throw new Error("it did not come");
    await new Promise((r) => setTimeout(r, 20));
  }
}

/** Waits until every panel the session asks for is read and has been handed to the renderer (the machine may be busy). */
async function drawn(session: SpatialSession, panels: Record<string, PanelSpec>): Promise<void> {
  const until = Date.now() + 60_000;
  while (Date.now() < until) {
    const keys = session.panelSections();
    if (keys.length > 0 && session.status.value === "ready" && keys.every((k) => session.loaded.has(session.defOf(k)?.view.key ?? "") && panels[`sec:${k}`] !== undefined)) return;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error("the panels were not drawn");
}

async function opened(file = "presets.cnx"): Promise<{ session: SpatialSession; panels: Record<string, PanelSpec>; ds: Dataset }> {
  const panels: Record<string, PanelSpec> = {};
  const images: string[] = [];
  const port: SpatialRenderer = {
    addSpace: () => undefined,
    removeSpace: () => undefined,
    setFlags: () => undefined,
    setOrder: () => undefined,
    setPanel: (id, spec) => void (panels[id] = spec),
    removePanel: () => undefined,
    invalidate: () => undefined,
    addImage: (id) => void images.push(id),
    hasImage: (id) => images.includes(id),
    removeImage: () => undefined,
    ...fakeTiles(),
  };
  const catalog = new Catalog(store);
  catalog.setEntries([{ key: "p", label: "P", fingerprint: `cnx1-${file}`, base_url: `${server.url}/${file}` }]);
  const ds = catalog.select("p");
  ds.image = () => Promise.resolve({ width: 1, height: 1 } as unknown as ImageBitmap);
  const session = new SpatialSession(ds, await ds.manifest(), port, null);
  session.resize({ width: 600, height: 400 });
  await session.open();
  await drawn(session, panels);
  return { session, panels, ds };
}

/** What each panel of a session is drawn with, by the label of its view or the id of its section. */
function looks(session: SpatialSession, panels: Record<string, PanelSpec>) {
  return session.defs.map((d, i) => {
    const cam = session.state.value.panels[i]?.camera;
    const spec = panels[`sec:${d.key}`] as PanelSpec;
    if (cam === undefined || cam.kind !== "2d") throw new Error("no 2d camera");
    return { key: d.key, label: d.label, turn: cam.rotation_degrees, flipX: cam.flip_x, flipY: cam.flip_y, size: spec.size, opacity: spec.opacity };
  });
}

describe("the presets of a section", () => {
  it("are what each section opens with: its turn, flips, point size and opacity, and the data set's own where it gives none", async () => {
    const { session, panels } = await opened();
    expect(session.status.value).toBe("ready");
    expect(session.chosen.value).toEqual(["000", "001", "002"]);
    expect(looks(session, panels)).toEqual([
      { key: "000", label: "tuned", turn: 30, flipX: false, flipY: true, size: 8, opacity: 0.4 },
      // nothing preset: the data set's point of 4 pixels at 0.8, no turn
      { key: "001", label: "plain", turn: 0, flipX: false, flipY: false, size: 4, opacity: 0.8 },
      // one key preset: the others are the data set's
      { key: "002", label: "partial", turn: 0, flipX: false, flipY: false, size: 2.5, opacity: 0.8 },
    ]);
  });

  it("show the opacity the control would have on the panel it acts on", async () => {
    const { session } = await opened();
    session.focus.value = "000";
    expect(session.looks.shown()).toBe(0.4);
    session.focus.value = "001";
    expect(session.looks.shown()).toBe(0.8);
    session.focus.value = "002";
    expect(session.looks.shown()).toBe(0.8);
  });

  it("give way to the reader: a value the reader sets is drawn on every panel, and putting it back brings the presets back", async () => {
    const { session, panels } = await opened();
    session.setAppearance({ opacity: 0.55 });
    expect(looks(session, panels).map((l) => l.opacity)).toEqual([0.55, 0.55, 0.55]);
    session.focus.value = "000";
    expect(session.looks.shown()).toBe(0.55);
    session.setAppearance({ opacity: 0.8 });
    expect(looks(session, panels).map((l) => l.opacity)).toEqual([0.4, 0.8, 0.8]);
    // the size slider is a factor of the size the panel starts at
    session.setAppearance({ pointSize: 2 });
    expect(looks(session, panels).map((l) => l.size)).toEqual([16, 8, 5]);
    session.setAppearance({ pointSize: 1 });
    expect(looks(session, panels).map((l) => l.size)).toEqual([8, 4, 2.5]);
  });

  it("turn the view back to the preset on a reset of the view", async () => {
    const { session } = await opened();
    session.zoom("000", 2);
    const panel = session.state.value.panels[0]?.camera;
    expect(panel?.kind === "2d" && panel.zoom).toBeGreaterThan(1);
    session.resetView("000");
    const back = session.state.value.panels[0]?.camera;
    expect(back?.kind === "2d" && [back.zoom, back.rotation_degrees, back.flip_y]).toEqual([1, 30, true]);
  });
});

describe("the presets of a ROI", () => {
  it("lie over the section's, one panel for each ROI: what a ROI leaves out is the section's", async () => {
    const { session, panels } = await opened();
    await session.setSections(["000"]);
    await drawn(session, panels);
    expect(session.scope.roi.value).toBe("separate");
    const got = looks(session, panels);
    expect(got.map((l) => l.label)).toEqual(["R1", "R2", "R10"]);
    expect(got.map((l) => l.turn)).toEqual([-45, 30, 30]);
    expect(got.map((l) => l.flipY)).toEqual([true, true, true]);
    expect(got.map((l) => l.size)).toEqual([3, 8, 12]);
    expect(got.map((l) => l.opacity)).toEqual([0.4, 0.9, 0.2]);
  });

  it("turn about the middle of the ROI's own cells", async () => {
    const { session, panels } = await opened();
    await session.setSections(["000"]);
    await drawn(session, panels);
    const centres = session.state.value.panels.map((p) => (p.camera.kind === "2d" ? p.camera.cx : Number.NaN));
    // R1, R2 and R10 lie at x 0 to 4, 30 to 34 and 60 to 64
    expect(centres).toEqual([2, 32, 62]);
  });

  it("are not taken by the whole section, and a ROI of a section with no preset of its own turns it", async () => {
    const { session, panels } = await opened();
    await session.setSections(["000"]);
    await drawn(session, panels);
    await session.setRoi("all");
    await drawn(session, panels);
    expect(looks(session, panels).map((l) => [l.turn, l.size, l.opacity])).toEqual([[30, 8, 0.4]]);
    await session.setSections(["002"]);
    await drawn(session, panels);
    const separate = looks(session, panels);
    // the section has the cells 1 to 30 only: R1 and R2
    expect(separate.map((l) => l.label)).toEqual(["R1", "R2"]);
    expect(separate.map((l) => l.turn)).toEqual([0, 90]);
    expect(separate.map((l) => l.size)).toEqual([2.5, 2.5]);
    await session.setRoi(1);
    await drawn(session, panels);
    expect(looks(session, panels).map((l) => l.turn)).toEqual([90]);
  });

  it("have no say on a section with no ROI preset: the plain section's ROIs open as the section does", async () => {
    const { session, panels } = await opened();
    await session.setSections(["001"]);
    await drawn(session, panels);
    expect(looks(session, panels).map((l) => [l.turn, l.size, l.opacity])).toEqual([
      [0, 4, 0.8],
      [0, 4, 0.8],
      [0, 4, 0.8],
    ]);
  });
});

describe("a picture's opacity", () => {
  it("is where the picture starts, and 'reset' goes back to it", async () => {
    const { session, panels } = await opened();
    const sec = session.section("001");
    expect(sec).toBeDefined();
    if (sec === undefined) return;
    await until(() => (panels["sec:001"] as PanelSpec).image !== undefined);
    expect((panels["sec:001"] as PanelSpec).image?.opacity).toBe(0.6);
    expect(session.report().panels()[1]?.image?.transform.opacity).toBe(0.6);
    session.images.setAlign(sec, { opacity: 0.2, dx: 3 });
    expect((panels["sec:001"] as PanelSpec).image?.opacity).toBe(0.2);
    session.images.reset(sec);
    expect((panels["sec:001"] as PanelSpec).image?.opacity).toBe(0.6);
    // the picture that has none starts opaque
    session.images.choose("001", "001");
    await until(() => (panels["sec:001"] as PanelSpec).image?.id.includes(":001:001:") === true);
    expect((panels["sec:001"] as PanelSpec).image?.opacity).toBe(1);
    session.images.setAlign(sec, { dx: 3 });
    expect((panels["sec:001"] as PanelSpec).image?.opacity).toBe(1);
  });
});

describe("a data set without presets", () => {
  it("opens as it did: the page's size and opacity, no turn", async () => {
    const { session, panels } = await opened("tiny.cnx");
    // tiny's second section has no preset; the data set's defaults are a point of 4 at 0.8
    const got = looks(session, panels);
    const plain = got.find((l) => l.label === "s_b");
    expect(plain).toMatchObject({ turn: 0, flipX: false, flipY: false, size: 4, opacity: 0.8 });
    // its first section was turned and flipped before this task and still is
    expect(got.find((l) => l.label === "s_a")).toMatchObject({ turn: 90, flipX: true, size: 4, opacity: 0.8 });
  });
});

describe("the rules alone", () => {
  const section = { rotation_degrees: 10, flip_x: true, point_size: 6, rois: { A: { rotation_degrees: 20, point_opacity: 0.3 } } };

  it("lay a ROI over its section, and leave the section as it is for a ROI with no preset", () => {
    expect(withRoi(section, "A")).toEqual({ rotation_degrees: 20, flip_x: true, point_size: 6, point_opacity: 0.3 });
    expect(withRoi(section, "B")).toBe(section);
    expect(withRoi(section, null)).toBe(section);
    expect(withRoi(null, "A")).toBeNull();
    expect(section.rois.A).toEqual({ rotation_degrees: 20, point_opacity: 0.3 });
  });

  it("draw the preset only while the page's opacity is the data set's own", () => {
    expect(panelOpacity({ point_opacity: 0 }, 0.8, 0.8)).toBe(0);
    expect(panelOpacity({ point_opacity: 0.3 }, 0.8, 0.8)).toBe(0.3);
    expect(panelOpacity({ point_opacity: 0.3 }, 0.5, 0.8)).toBe(0.5);
    expect(panelOpacity({ point_size: 3 }, 0.8, 0.8)).toBe(0.8);
    expect(panelOpacity(null, 0.8, 0.8)).toBe(0.8);
  });
});
