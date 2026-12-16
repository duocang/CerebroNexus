// VIV-17: where a large picture lies on the Spatial page. The real session over the sample data set's second section, with
// tiled pictures put into its manifest: a picture with a shear lies where its `affine` puts it (a marker of the picture is
// under the cell it was made for, by the pixels the reference composition gives for the layer the page handed the renderer);
// the user's alignment lies over it without touching the shear; a picture of a region is on the panel of that ROI and on no
// other; an unaligned picture is flipped once to match the cells, unless the author oriented the section, and the user can undo it.
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { alignMatrix, insidePicture, pictureMiddle } from "@cnx/derive";
import type { Affine } from "@cnx/derive";
import type { DecodedTile, PanelSpec, TileKey, TileLayer } from "@cnx/render";
import { dataToPanel } from "@cnx/state";
import type { Bounds } from "@cnx/state";
import { imageMatrix, NO_ALIGN } from "../src/pages/spatial/data";
import type { ImageAlign } from "../src/pages/spatial/data";
import { AutoOrient, authorOriented } from "../src/pages/spatial/orient";
import type { OrientCandidate } from "../src/pages/spatial/orient";
import { picturesOfRoi } from "../src/pages/spatial/regions";
import type { TiledPicture } from "../src/pages/spatial/tilesource";
import { level, settle, tiled, until } from "./helpers/tiled-picture";
import { harness, mainPanels, rig } from "./helpers/viv17-rig";
import type { Rig, SampleAt } from "./helpers/viv17-rig";
import { invert, pixelOf, renderReference } from "./helpers/tile-reference";
import type { Affine as RefAffine, TileLookup } from "./helpers/tile-reference";

beforeAll(() => harness.start(), 60_000);
afterAll(() => harness.stop());

const SECTION = "001";
const W = 1024;
const H = 512;
/** One white channel with the window 0 to 1000. */
const WHITE = [{ name: "w", color: "#ffffff", visible: true, min: 0, max: 1000, colormap: null }] as TiledPicture["channels"];
const picture = (id: string, over: Partial<TiledPicture> = {}): TiledPicture => tiled(id, { channels: WHITE, size_z: 1, ...over });

/** The extent of the points, `[x0, x1, y0, y1]`, of the points `from` to `to`. */
function boxOf(xy: Float32Array, from = 0, to = xy.length / 2): [number, number, number, number] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (let i = from; i < to; i++) {
    x0 = Math.min(x0, xy[i * 2] as number);
    x1 = Math.max(x1, xy[i * 2] as number);
    y0 = Math.min(y0, xy[i * 2 + 1] as number);
    y1 = Math.max(y1, xy[i * 2 + 1] as number);
  }
  return [x0, x1, y0, y1];
}
/** The picture's pixels placed over a box of the section, both ways stretched (the recipe's `cell_box`). */
const over = (b: [number, number, number, number], w = W, h = H): TiledPicture["affine"] => [(b[1] - b[0]) / w, 0, 0, (b[3] - b[2]) / h, b[0], b[2]];

/** What the page gave the renderer for the only panel: the layer, and where a point of the section lands in it (CSS pixels). */
function panelOf(r: Rig, id?: string): { spec: PanelSpec; layer: TileLayer; at: (x: number, y: number) => [number, number] } {
  const [key, spec] = id === undefined ? (mainPanels(r)[0] as [string, PanelSpec]) : ([id, r.panels[id] as PanelSpec] as const);
  if (spec.tiles === undefined) throw new Error(`panel ${key} has no tiles`);
  const space = r.spaces[spec.space];
  if (spec.camera.kind !== "2d" || space === undefined) throw new Error(`panel ${key} is not a flat panel`);
  const camera = spec.camera;
  const bounds = space.bounds as Bounds;
  return { spec, layer: spec.tiles, at: (x, y) => dataToPanel(camera, bounds, spec.rect, space.yDown ?? true, x, y) };
}

/** The reference's picture of a panel: the pixels the layer shows, the panel's own size, one device pixel to a CSS pixel. */
function reference(p: ReturnType<typeof panelOf>, tile: TileLookup): Uint8Array {
  const o = p.at(0, 0);
  const x = p.at(1, 0);
  const y = p.at(0, 1);
  const m: RefAffine = [x[0] - o[0], x[1] - o[1], y[0] - o[0], y[1] - o[1], o[0], o[1]];
  return renderReference(p.layer, tile, { width: Math.round(p.spec.rect.width), height: Math.round(p.spec.rect.height), panelFromSpace: m, levels: [0] });
}

/** A tile of a picture made from a sample function, as the reference looks it up. */
function tilesOf(f: SampleAt, pic: TiledPicture): TileLookup {
  // The reference looks up one pixel at a time. Generate each immutable
  // fixture tile once per picture, without sharing it between test cases.
  const generated = new Map<string, DecodedTile>();
  return (k: TileKey): DecodedTile => {
    const key = [k.level, k.channel, k.x, k.y].join(":");
    const existing = generated.get(key);
    if (existing !== undefined) return existing;
    const lv = pic.levels[k.level] as { width: number; height: number; tile_w: number; tile_h: number };
    const w = Math.min(lv.tile_w, lv.width - k.x * lv.tile_w);
    const h = Math.min(lv.tile_h, lv.height - k.y * lv.tile_h);
    const data = new Uint16Array(w * h);
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) data[r * w + c] = f(k.level, k.x * lv.tile_w + c, k.y * lv.tile_h + r, k.channel);
    const tile: DecodedTile = { width: w, height: h, samples: 1, data };
    generated.set(key, tile);
    return tile;
  };
}

describe("a picture with a shear", () => {
  // the picture's matrix: its pixels are taller than wide and lean, so b and c are not zero
  const SHEAR: TiledPicture["affine"] = [0.06, 0.012, 0.02, 0.1, 5, -62];
  const pic = picture("sh", { affine: SHEAR });
  /** The marker: the pixel of the picture that lies under cell `k` by the matrix, a white block of 24 pixels about it. */
  async function marked() {
    const probe = await rig({ pictures: [pic] });
    const k = Array.from({ length: probe.xy.length / 2 }, (_, i) => i).find((i) => {
      const [a, b, c, d, e, f] = SHEAR;
      const x = (probe.xy[i * 2] as number) - e;
      const y = (probe.xy[i * 2 + 1] as number) - f;
      const det = a * d - b * c;
      const u = (d * x - c * y) / det;
      const v = (-b * x + a * y) / det;
      return u > 60 && u < W - 60 && v > 60 && v < H - 60;
    });
    if (k === undefined) throw new Error("no cell lies well inside the picture");
    const cell: [number, number] = [probe.xy[k * 2] as number, probe.xy[k * 2 + 1] as number];
    const inv = invert(SHEAR as RefAffine);
    const mark: [number, number] = [inv[0] * cell[0] + inv[2] * cell[1] + inv[4], inv[1] * cell[0] + inv[3] * cell[1] + inv[5]];
    const sample: SampleAt = (lv, x, y) => {
      const f = lv === 0 ? 1 : 2;
      return Math.abs(x * f + (f - 1) / 2 - mark[0]) <= 12 && Math.abs(y * f + (f - 1) / 2 - mark[1]) <= 12 ? 1000 : 0;
    };
    return { cell, mark, sample };
  }

  it("has its marker under the cell it was made for, in the picture the page hands the renderer", async () => {
    const { cell, mark, sample } = await marked();
    const r = await rig({ pictures: [pic], sample });
    const p = panelOf(r);
    expect(p.layer.matrix).toEqual(SHEAR);
    const px = reference(p, tilesOf(sample, pic));
    const width = Math.round(p.spec.rect.width);
    const [cx, cy] = p.at(cell[0], cell[1]);
    expect(pixelOf(px, width, Math.floor(cx), Math.floor(cy))).toEqual([255, 255, 255, 255]);
    // the marker is where the matrix says, and a place 60 CSS pixels away from it, still on the picture, is dark
    const [mx, my] = [SHEAR[0] * mark[0] + SHEAR[2] * mark[1] + SHEAR[4], SHEAR[1] * mark[0] + SHEAR[3] * mark[1] + SHEAR[5]];
    expect(Math.hypot(mx - cell[0], my - cell[1])).toBeLessThan(1e-10);
    const away = pixelOf(px, width, Math.floor(cx) - 60 < 0 ? Math.floor(cx) + 60 : Math.floor(cx) - 60, Math.floor(cy));
    expect(away[0]).not.toBe(255);
  });

  it("keeps its shear when the user aligns it: the alignment turns and scales the whole picture and the marker goes with it", async () => {
    const { mark, sample } = await marked();
    const r = await rig({ pictures: [pic], sample });
    const align: Partial<ImageAlign> = { rotation: 25, sx: 1.2, sy: 0.8, dx: 2, dy: -1.5, flipX: false };
    r.session.images.setAlignAt(SECTION, pic, align);
    await settle();
    const p = panelOf(r);
    const want = imageMatrix(pic, 0, { ...NO_ALIGN, ...align });
    expect(p.layer.matrix).toEqual(want);
    // the linear part of the result is the alignment's turn and scale times the picture's own: no shear was added or taken away
    const [a, b, c, d] = SHEAR;
    const det = a * d - b * c;
    const L = p.layer.matrix;
    // A = L' L^-1
    const A = [
      (L[0] * d - L[2] * b) / det, // a11
      (L[1] * d - L[3] * b) / det, // a21
      (-L[0] * c + L[2] * a) / det, // a12
      (-L[1] * c + L[3] * a) / det, // a22
    ] as const;
    // the columns of A are perpendicular and have the lengths 1.2 and 0.8
    expect(A[0] * A[2] + A[1] * A[3]).toBeCloseTo(0, 12);
    expect(Math.hypot(A[0], A[1])).toBeCloseTo(1.2, 12);
    expect(Math.hypot(A[2], A[3])).toBeCloseTo(0.8, 12);
    // Undo the user's rotation and scale: both off-diagonal entries must survive.
    const theta = 25 * Math.PI / 180;
    expect((-Math.sin(theta) * L[0] + Math.cos(theta) * L[1]) / 0.8).toBeCloseTo(b, 12);
    expect((Math.cos(theta) * L[2] + Math.sin(theta) * L[3]) / 1.2).toBeCloseTo(c, 12);
    // the marker moved with the picture: it is white where the aligned matrix puts it
    const px = reference(p, tilesOf(sample, pic));
    const width = Math.round(p.spec.rect.width);
    const [x, y] = p.at(want[0] * mark[0] + want[2] * mark[1] + want[4], want[1] * mark[0] + want[3] * mark[1] + want[5]);
    expect(pixelOf(px, width, Math.floor(x), Math.floor(y))).toEqual([255, 255, 255, 255]);
  });

  it("goes back to the author's matrix on a reset, and the controls have nothing that changes a shear", async () => {
    const r = await rig({ pictures: [pic] });
    r.session.images.setAlignAt(SECTION, pic, { rotation: 40, flipY: true });
    await settle();
    expect(panelOf(r).layer.matrix).not.toEqual(SHEAR);
    const sec = r.session.section(mainPanels(r)[0]?.[0].slice(4) as string);
    r.session.images.reset(sec as NonNullable<typeof sec>);
    await settle();
    expect(panelOf(r).layer.matrix).toEqual(SHEAR);
    // what an alignment is made of: no field of it is a shear
    expect(Object.keys(NO_ALIGN).sort()).toEqual(["dx", "dy", "flipX", "flipY", "opacity", "rotation", "shown", "sx", "sy"]);
  });
});

describe("a picture of one region", () => {
  /** The cells of the section: the first 50 are in the ROI r2, the other 100 in r3. */
  const pics = (xy: Float32Array): TiledPicture[] => [
    picture("a", { region: "r2", affine: over(boxOf(xy, 0, 50)) }),
    picture("b", { region: "r3", affine: over(boxOf(xy, 50, 150)) }),
    picture("c", { affine: over(boxOf(xy)) }),
  ];
  const asked = (r: Rig): string[] => [...new Set(r.made.urls.map((u) => new URL(u).pathname.split("/")[2] as string))].sort();

  it("is drawn on the panel of its own ROI only, each ROI with the picture made for it, and lies over that ROI's cells", async () => {
    const probe = await rig({ pictures: [picture("p")] });
    const set = pics(probe.xy);
    const r = await rig({ pictures: set, roi: true });
    expect(r.session.scope.rois.value.map((l) => l.name)).toEqual(["r2", "r3"]);
    await r.session.setRoi("separate");
    await settle();
    const panels = mainPanels(r);
    expect(panels).toHaveLength(2);
    // the picture of each panel: made for its ROI, and the one made for none is left out
    expect(panels.map(([, s]) => s.tiles?.id.split(":").pop())).toEqual(["a", "b"]);
    expect(asked(r)).toEqual(["a", "b"]);
    // each picture lies over the cells of its own ROI: all of them are inside it
    const ranges: [number, number][] = [[0, 50], [50, 150]];
    panels.forEach(([, s], i) => {
      const pic = set[i] as TiledPicture;
      expect(s.tiles?.matrix).toEqual(pic.affine);
      const [from, to] = ranges[i] as [number, number];
      for (let k = from; k < to; k++) expect(insidePicture(pic.affine as unknown as Affine, W, H, r.xy[k * 2] as number, r.xy[k * 2 + 1] as number)).toBe(true);
    });
  });

  it("is not drawn on the panel of every ROI together, which has the picture made for no ROI in particular", async () => {
    const probe = await rig({ pictures: [picture("p")] });
    const r = await rig({ pictures: pics(probe.xy), roi: true });
    await r.session.setRoi("all");
    await settle();
    expect(mainPanels(r).map(([, s]) => s.tiles?.id.split(":").pop())).toEqual(["c"]);
    // one ROI by itself: its own picture
    await r.session.setRoi(r.session.scope.rois.value[1]?.code as number);
    await settle();
    expect(mainPanels(r).map(([, s]) => s.tiles?.id.split(":").pop())).toEqual(["b"]);
  });

  it("is chosen by the old rule: made for the ROI first, the ones made for none only when it has no own", () => {
    const xy = new Float32Array(300).map((_, i) => i);
    const [a, b, c] = pics(xy) as [TiledPicture, TiledPicture, TiledPicture];
    const ids = (l: ReadonlyArray<{ id: string }>): string[] => l.map((p) => p.id);
    expect(ids(picturesOfRoi([c, a, b], [0, 0], "r2"))).toEqual(["a"]);
    expect(ids(picturesOfRoi([c, a, b], [0, 0], "r3"))).toEqual(["b"]);
    expect(ids(picturesOfRoi([c, a, b], [0, 0], "r9"))).toEqual(["c"]);
    expect(ids(picturesOfRoi([c, a, b], null, null))).toEqual(["c"]);
    // a small picture keeps its own rule (its box holds the middle of the ROI's cells) and comes after the ones made for the ROI
    const small = { id: "s", kind: "rgb", roi: [0, 10, 0, 10] } as never;
    expect(ids(picturesOfRoi([small, a, c], [5, 5], "r2"))).toEqual(["a", "s"]);
    expect(ids(picturesOfRoi([small, a, c], [50, 5], "r2"))).toEqual(["a"]);
  });
});

describe("a picture nobody has aligned", () => {
  /** The density of the cells over a 48 by 48 grid of the picture (`over` the cells' box), the picture mirrored as `flip` says. */
  function brightness(xy: Float32Array, flipX: boolean, flipY: boolean): SampleAt {
    const [x0, x1, y0, y1] = boxOf(xy);
    const n = 48;
    const grid = new Uint8Array(n * n);
    for (let i = 0; i < xy.length / 2; i++) {
      const u = Math.min(n - 1, Math.floor((((xy[i * 2] as number) - x0) / (x1 - x0)) * n));
      const v = Math.min(n - 1, Math.floor((((xy[i * 2 + 1] as number) - y0) / (y1 - y0)) * n));
      grid[v * n + u]!++;
    }
    return (lv, x, y) => {
      const f = lv === 0 ? 1 : 2;
      let u = (x * f + 0.5) / W;
      let v = (y * f + 0.5) / H;
      if (flipX) u = 1 - u;
      if (flipY) v = 1 - v;
      return Math.min(1000, (grid[Math.min(n - 1, Math.floor(v * n)) * n + Math.min(n - 1, Math.floor(u * n))] as number) * 500);
    };
  }
  const flipped = async (flipX: boolean, flipY: boolean, extra: { presets?: Record<string, unknown> | null; hold?: boolean } = {}) => {
    const probe = await rig({ pictures: [picture("p")] });
    const pic = picture("o", { affine: over(boxOf(probe.xy)) });
    const r = await rig({ pictures: [pic], sample: brightness(probe.xy, flipX, flipY), ...extra });
    return { r, pic };
  };

  it.each([
    ["is left as it lies when the bright parts are already under the cells", false, false],
    ["is flipped across when it lies mirrored left to right", true, false],
    ["is flipped up and down when it lies upside down", false, true],
    ["is flipped both ways when it lies turned half way round", true, true],
  ])("%s", async (_name, flipX, flipY) => {
    const { r, pic } = await flipped(flipX, flipY);
    await until(() => r.session.images.touched(SECTION, pic) || !(flipX || flipY));
    await settle();
    const al = r.session.images.alignAt(SECTION, pic);
    expect([al.flipX, al.flipY]).toEqual([flipX, flipY]);
    const mid = pictureMiddle(pic.affine as unknown as Affine, W, H);
    expect(panelOf(r).layer.matrix).toEqual(alignMatrix(pic.affine as unknown as Affine, mid, { dx: 0, dy: 0, sx: 1, sy: 1, rotation: 0, flipX, flipY }));
    expect(r.session.images.touched(SECTION, pic)).toBe(flipX || flipY);
    const say = r.session.tiles.notice.value;
    if (flipX || flipY) expect(say).toMatch(new RegExp(`flipped ${flipX && flipY ? "horizontally and vertically" : flipX ? "horizontally" : "vertically"} to match the cells`));
    else expect(say).toBeNull();
  });

  it("is not flipped when the author oriented the section, however it lies", async () => {
    for (const presets of [{ flip_x: false }, { rotation_degrees: 0 }, { flip_y: true }]) {
      const { r, pic } = await flipped(true, false, { presets });
      await settle();
      expect(r.session.images.touched(SECTION, pic)).toBe(false);
      expect(panelOf(r).layer.matrix).toEqual(pic.affine);
    }
    expect(authorOriented(null)).toBe(false);
    expect(authorOriented({ point_size: 3 } as never)).toBe(false);
    expect(authorOriented({ rois: { r1: { rotation_degrees: 10 } } } as never)).toBe(true);
  });

  it("is not flipped when the user moved it before the tiles came, and the user's change stays", async () => {
    const { r, pic } = await flipped(true, false, { hold: true });
    r.session.images.setAlignAt(SECTION, pic, { opacity: 0.6 });
    r.made.release();
    await settle();
    await settle();
    const al = r.session.images.alignAt(SECTION, pic);
    expect([al.flipX, al.flipY, al.opacity]).toEqual([false, false, 0.6]);
  });

  it("can be undone with the Pictures controls, and is not flipped a second time", async () => {
    const { r, pic } = await flipped(true, false);
    await until(() => r.session.images.touched(SECTION, pic));
    await settle();
    expect(r.session.images.alignAt(SECTION, pic).flipX).toBe(true);
    r.session.images.setAlignAt(SECTION, pic, { flipX: false });
    await settle();
    expect(panelOf(r).layer.matrix).toEqual(pic.affine);
    // the page says nothing of a flip that is not there any more
    expect(r.session.tiles.notice.value).toBeNull();
    // more tiles come (another plane's would, a bigger view's do): the picture is not looked at again
    const sec = r.session.section(mainPanels(r)[0]?.[0].slice(4) as string);
    r.session.images.reset(sec as NonNullable<typeof sec>);
    r.session.tiles.retry();
    r.session.push();
    await settle();
    expect(r.session.images.touched(SECTION, pic)).toBe(false);
    expect(r.session.images.alignAt(SECTION, pic).flipX).toBe(false);
  });
});

describe("the choice, once for each picture", () => {
  const pic = picture("u");
  /** A picture 1024 x 512 with a bright block in its top left, in the tiles the coarsest level (512 x 256, two tiles) holds. */
  const tileOf = (k: TileKey): DecodedTile => ({ width: 256, height: 256, samples: 1, data: Uint16Array.from({ length: 256 * 256 }, (_, i) => (k.x === 0 && i % 256 < 100 && Math.floor(i / 256) < 100 ? 1000 : 0)) });
  const layerOf = (): TileLayer => ({ id: "x", matrix: [1, 0, 0, 1, 0, 0], opacity: 1, width: W, height: H, dtype: "u16", rgb: false, levels: [{ width: W, height: H, tileW: 256, tileH: 256 }, { width: 512, height: 256, tileW: 256, tileH: 256 }], channels: [{ index: 0, visible: true, color: "#fff", min: 0, max: 1000, colormap: null, side: "both" }], plane: { z: 0, t: 0 } });
  /** Cells that lie under the bottom of the picture: it is upside down. */
  const cells = (): number[] => {
    const out: number[] = [];
    for (let k = 0; k < 400; k++) out.push(((k * 37) % 101) * 1.9, 511 - ((k * 53) % 103) * 1.9);
    return out;
  };
  function make(over: Partial<OrientCandidate> = {}, touched = false) {
    const align = new Map<string, ImageAlign>();
    const port = {
      touched: vi.fn(() => touched),
      alignAt: vi.fn((_k: string, _p: unknown): ImageAlign => ({ ...NO_ALIGN })),
      setAlignAt: vi.fn((k: string, p: { id: string }, patch: Partial<ImageAlign>) => void align.set(`${k}/${p.id}`, { ...NO_ALIGN, ...patch })),
    };
    const changed = vi.fn();
    const orient = new AutoOrient(port, changed);
    const have = { value: true };
    const decoded = vi.fn((k: TileKey) => Promise.resolve(tileOf(k)));
    const c: OrientCandidate = { slot: SECTION, cells: cells(), authored: false, id: "x", pic: { ...pic, affine: [1, 0, 0, 1, 0, 0] } as TiledPicture, layer: layerOf(), has: () => have.value, decoded, live: () => true, ...over };
    return { orient, port, changed, c, have, decoded, align };
  }
  const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 5));

  it("waits until every tile of the coarsest level of every shown channel is held", async () => {
    const t = make();
    t.have.value = false;
    t.orient.consider(t.c);
    await flush();
    expect(t.decoded).not.toHaveBeenCalled();
    t.have.value = true;
    t.orient.consider(t.c);
    await flush();
    expect(t.decoded).toHaveBeenCalledTimes(2);
  });

  it("flips a picture that lies upside down, once, and says which way", async () => {
    const t = make();
    t.orient.consider(t.c);
    await flush();
    expect(t.port.setAlignAt).toHaveBeenCalledTimes(1);
    expect(t.port.setAlignAt).toHaveBeenCalledWith(SECTION, t.c.pic, { flipX: false, flipY: true });
    expect(t.changed).toHaveBeenCalledTimes(1);
    expect(t.orient.guess("x")).toEqual({ flipX: false, flipY: true });
    // asked again, with the picture back as it was: it is not looked at again
    t.orient.consider(t.c);
    t.orient.consider(t.c);
    await flush();
    expect(t.port.setAlignAt).toHaveBeenCalledTimes(1);
    expect(t.decoded).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["the author oriented the section", { authored: true }],
    ["the picture is a colour picture", { pic: { ...pic, rgb: true } as TiledPicture }],
    ["no channel is shown", { layer: { ...layerOf(), channels: [{ index: 0, visible: false, color: "#fff", min: 0, max: 1000, colormap: null, side: "both" as const }] } }],
  ])("does not look at a picture when %s", async (_why, over) => {
    const t = make(over);
    t.orient.consider(t.c);
    await flush();
    expect(t.port.setAlignAt).not.toHaveBeenCalled();
    expect(t.decoded).not.toHaveBeenCalled();
  });

  it("does not flip a picture the user changed, before or while its tiles were read", async () => {
    const before = make({}, true);
    before.orient.consider(before.c);
    await flush();
    expect(before.port.setAlignAt).not.toHaveBeenCalled();
    const during = make();
    let touched = false;
    during.port.touched.mockImplementation(() => touched);
    during.orient.consider(during.c);
    touched = true;
    await flush();
    expect(during.port.setAlignAt).not.toHaveBeenCalled();
  });

  it("does not flip when the page is gone, when a tile cannot be read, or when the cells say nothing", async () => {
    const gone = make({ live: () => false });
    gone.orient.consider(gone.c);
    await flush();
    expect(gone.port.setAlignAt).not.toHaveBeenCalled();
    const broken = make({ decoded: () => Promise.reject(new Error("x")) });
    broken.orient.consider(broken.c);
    await flush();
    expect(broken.port.setAlignAt).not.toHaveBeenCalled();
    // and it is not tried again, nor does it throw
    broken.orient.consider(broken.c);
    await flush();
    const spread = [] as number[];
    for (let k = 0; k < 2000; k++) spread.push(((k * 7919) % 1021) / 1021 * W, ((k * 104729) % 1019) / 1019 * H);
    const nothing = make({ cells: spread });
    nothing.orient.consider(nothing.c);
    await flush();
    expect(nothing.port.setAlignAt).not.toHaveBeenCalled();
  });
});

// keep the line of a test that needs a level of its own off the unused list
void level;
