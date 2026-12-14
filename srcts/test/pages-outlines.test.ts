// VIV-16: the outlines of the cells as a layer of a panel: when the file is asked for (never while the button is off, the
// section is over the limit, or no cell could be wide enough), what the layer holds in each state of the button, the
// faint cells outside the selection, the rings of the pointer's cell and the picked one, and the cell a click means. The
// polygons are those of the tiny sample's `bounds.bin`, cut by the layout (spec 4.8), so a cell the click finds is
// compared with the row the file itself holds.
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Dataset } from "@cnx/dataset";
import { rampColor } from "@cnx/render";
import type { Coloring } from "@cnx/render";
import { fitCamera, fitScale } from "@cnx/state";
import type { Bounds } from "@cnx/state";
import type { OutlineView } from "@cnx/derive";
import type { SectionData } from "../src/pages/spatial/data";
import { CellOutlines, MODE_LABEL, NEXT_MODE, OUTLINE_STYLE } from "../src/pages/spatial/outlines";
import type { OutlineMode, OutlineRequest } from "../src/pages/spatial/outlines";
import { hexOf, pointColor } from "../src/pages/spatial/outlinecolors";
import { SAMPLES } from "./helpers/store-harness";

const TINY = path.join(SAMPLES, "tiny.cnx");
const MANIFEST = path.join(TINY, "manifest.json");
const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
  spatial: { sections: Array<{ id: string; name: string; bounds: Bounds; n: number; boundaries: { n_polygons: number; n_vertices: number } | null }> };
};
const sec0 = manifest.spatial.sections[0] as (typeof manifest.spatial.sections)[number];
const POLYGONS = sec0.boundaries?.n_polygons ?? 0;
const VERTICES = sec0.boundaries?.n_vertices ?? 0;

const raw = readFileSync(path.join(TINY, "spatial/000/bounds.bin"));
const bytes = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
const FILE = {
  cell: new Uint32Array(bytes, 0, POLYGONS),
  start: new Uint32Array(bytes, POLYGONS * 4, POLYGONS + 1),
  xy: new Float32Array(bytes, (2 * POLYGONS + 1) * 4, VERTICES * 2),
};

const SIZE = { width: 400, height: 300 };
const BOUNDS = sec0.bounds;

/** A section as the page holds it, whose `rows` are the cells of the polygons (and a few more). */
function section(extra: Partial<SectionData> = {}, vertices = VERTICES): SectionData {
  const rows = Uint32Array.from([...new Set(FILE.cell)].sort((a, b) => a - b));
  return {
    id: sec0.id,
    name: sec0.name,
    exprId: "",
    n: rows.length,
    rows,
    xy: new Float32Array(rows.length * 2),
    bounds: BOUNDS,
    pointSize: 1,
    images: [],
    presets: null,
    boundaries: { res: { path: "spatial/000/bounds.bin", parts: [] }, n_polygons: POLYGONS, n_vertices: vertices },
    molecules: null,
    rank: new Uint32Array(rows.length),
    ...extra,
  } as unknown as SectionData;
}

function fake(): { dataset: Dataset; packed: ReturnType<typeof vi.fn> } {
  const packed = vi.fn(async () => ({ cell: FILE.cell, start: FILE.start, xy: FILE.xy }));
  return { dataset: { packed } as unknown as Dataset, packed };
}

function outlines(): { o: CellOutlines; packed: ReturnType<typeof vi.fn>; changed: ReturnType<typeof vi.fn>; failed: ReturnType<typeof vi.fn> } {
  const { dataset, packed } = fake();
  const changed = vi.fn();
  const failed = vi.fn();
  return { o: new CellOutlines(dataset, { changed, failed, live: () => true }), packed, changed, failed };
}

const flush = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** The typical polygon of the file is this wide (the units of the section): the camera zooms until it is 40 pixels. */
const ctr = (p: number): [number, number] => {
  let x = 0;
  let y = 0;
  const lo = FILE.start[p] as number;
  const hi = FILE.start[p + 1] as number;
  for (let k = lo; k < hi; k++) {
    x += FILE.xy[2 * k] as number;
    y += FILE.xy[2 * k + 1] as number;
  }
  return [x / (hi - lo), y / (hi - lo)];
};
const typical = ((): number => {
  const w = Array.from({ length: POLYGONS }, (_, p) => {
    const lo = FILE.start[p] as number;
    const hi = FILE.start[p + 1] as number;
    const xs = Array.from({ length: hi - lo }, (_, k) => FILE.xy[2 * (lo + k)] as number);
    const ys = Array.from({ length: hi - lo }, (_, k) => FILE.xy[2 * (lo + k) + 1] as number);
    return (Math.max(...xs) - Math.min(...xs) + Math.max(...ys) - Math.min(...ys)) / 2;
  }).sort((a, b) => a - b);
  return w[w.length >> 1] as number;
})();

/** A view where the typical polygon is `pixels` wide and polygon `p` is at the middle of the panel. */
function viewAt(p: number, pixels: number): OutlineView {
  const [cx, cy] = ctr(p);
  const zoom = pixels / typical / fitScale(BOUNDS, SIZE);
  return { camera: { ...fitCamera(BOUNDS), cx, cy, zoom }, bounds: BOUNDS, size: SIZE, yDown: true };
}

const EVERY = new Uint8Array(Math.max(...FILE.cell) + 1).fill(1);
const BLUE = (): number => 0x336699;
const SECTION = section();
const request = (view: OutlineView, extra: Partial<OutlineRequest> = {}, sec: SectionData = SECTION): OutlineRequest => ({
  sec,
  view,
  shown: EVERY,
  colorAt: BLUE,
  focus: null,
  hover: -1,
  picked: -1,
  ...extra,
});

describe("the polygons of the sample", () => {
  it("are 21 triangles of 63 vertices of 20 cells, one of them in two parts, as the file's own counts say", () => {
    expect([POLYGONS, VERTICES]).toEqual([21, 63]);
    expect(new Set(FILE.cell).size).toBe(20);
  });
});

describe("the button", () => {
  it("goes outlines, filled, off and round again, with the words of the old one", () => {
    const { o, changed } = outlines();
    const seen: OutlineMode[] = [o.mode.value];
    for (let i = 0; i < 3; i++) seen.push(o.cycle());
    expect(seen).toEqual(["outline", "fill", "off", "outline"]);
    expect(changed).toHaveBeenCalledTimes(3);
    expect(MODE_LABEL).toEqual({ outline: "Cells: outlines", fill: "Cells: filled", off: "Cells: off" });
    expect(NEXT_MODE.off).toBe("outline");
  });

  it("is offered for a section that has outlines and for no other", () => {
    const { o } = outlines();
    expect(o.has(section())).toBe(true);
    expect(o.has(section({ boundaries: null }))).toBe(false);
    expect(o.layer(request(viewAt(0, 40), {}, section({ boundaries: null })))).toBeUndefined();
    expect(o.drawn.get(sec0.id)?.status).toBe("none");
  });
});

describe("when the file is asked for (VIV-405)", () => {
  it("is not while the button is off", async () => {
    const { o, packed } = outlines();
    o.setMode("off");
    expect(o.layer(request(viewAt(0, 40)))).toBeUndefined();
    await flush();
    expect(packed).not.toHaveBeenCalled();
    expect(o.drawn.get(sec0.id)?.status).toBe("off");
  });

  it("is not while no cell could be wide enough, and is once one could, and only once", async () => {
    const { o, packed, changed } = outlines();
    // all of the section on show, a section of 100,000 cells in a space this size: a cell is under a pixel
    const far = { camera: fitCamera(BOUNDS), bounds: BOUNDS, size: SIZE, yDown: true };
    const crowded = section();
    crowded.boundaries = { ...(crowded.boundaries as NonNullable<SectionData["boundaries"]>), n_polygons: 100_000 };
    expect(o.layer(request(far, {}, crowded))).toBeUndefined();
    expect(o.drawn.get(sec0.id)?.status).toBe("idle");
    expect(packed).not.toHaveBeenCalled();
    expect(o.requests).toBe(0);
    // zoomed in: the file is asked for, and not again by the next draw
    expect(o.layer(request(viewAt(3, 40)))).toBeUndefined();
    expect(o.drawn.get(sec0.id)?.status).toBe("reading");
    expect(o.layer(request(viewAt(3, 40)))).toBeUndefined();
    expect(packed).toHaveBeenCalledTimes(1);
    await flush();
    expect(changed).toHaveBeenCalled();
    expect(o.layer(request(viewAt(3, 40)))).toBeDefined();
    expect(o.drawn.get(sec0.id)?.status).toBe("ready");
    expect(packed).toHaveBeenCalledTimes(1);
    // zoomed out again, the polygons stay (they are not asked for again) and are not drawn
    expect(o.layer(request(viewAt(3, 1)))).toBeUndefined();
    expect(o.drawn.get(sec0.id)?.status).toBe("small");
    expect(packed).toHaveBeenCalledTimes(1);
  });

  it("is never for a section over three million vertices, which says why", async () => {
    const { o, packed } = outlines();
    const big = section({}, 3_000_001);
    expect(o.layer(request(viewAt(3, 40), {}, big))).toBeUndefined();
    await flush();
    expect(packed).not.toHaveBeenCalled();
    expect(o.drawn.get(sec0.id)?.status).toBe("limit");
    expect(o.notice.value).toContain("3,000,001");
  });

  it("reports a failed read and asks again at the next draw", async () => {
    const { dataset } = fake();
    const bad = vi.fn().mockRejectedValueOnce(new Error("gone")).mockResolvedValue({ cell: FILE.cell, start: FILE.start, xy: FILE.xy });
    const failed = vi.fn();
    const o = new CellOutlines({ packed: bad } as unknown as Dataset, { changed: vi.fn(), failed, live: () => true });
    void dataset;
    o.layer(request(viewAt(3, 40)));
    await flush();
    expect(failed).toHaveBeenCalledTimes(1);
    o.layer(request(viewAt(3, 40)));
    await flush();
    expect(bad).toHaveBeenCalledTimes(2);
    expect(o.layer(request(viewAt(3, 40)))).toBeDefined();
  });

  it("refuses a file that does not agree with the manifest", async () => {
    const { o, failed } = outlines();
    o.layer(request(viewAt(3, 40), {}, section({}, VERTICES + 1)));
    await flush();
    expect(failed).toHaveBeenCalledTimes(1);
    expect(String((failed.mock.calls[0] as [Error])[0].message)).toMatch(/manifest/);
  });
});

async function ready(o: CellOutlines, view: OutlineView): Promise<void> {
  o.layer(request(view));
  await flush();
}

describe("the layer", () => {
  const view = viewAt(3, 40);

  it("is a halo and an outline in the colour of each group, under the points (VIV-401)", async () => {
    const { o } = outlines();
    await ready(o, view);
    const cells = o.layer(request(view, { colorAt: (i) => (i % 2 === 0 ? 0xff0000 : 0x00ff00) }));
    const under = cells?.under ?? [];
    expect(under[0]).toMatchObject({ color: OUTLINE_STYLE.halo.color, opacity: OUTLINE_STYLE.halo.opacity, width: OUTLINE_STYLE.halo.width });
    const strokes = under.slice(1);
    expect(strokes.map((p) => p.color).sort()).toEqual(["#00ff00", "#ff0000"]);
    expect(strokes.every((p) => p.triangles === undefined && p.opacity === OUTLINE_STYLE.stroke.opacity && p.width === OUTLINE_STYLE.stroke.width)).toBe(true);
    // every polygon of the file in view is drawn: 3 sides each
    const sides = (under[0]?.segments?.length ?? 0) / 2;
    expect(sides).toBe(o.drawn.get(sec0.id)?.vertices);
    expect(cells?.xy).toBe(o.setOf(section())?.xy);
  });

  it("is a fill as well in the filled state, one triangle for each triangle of the file", async () => {
    const { o } = outlines();
    o.setMode("fill");
    await ready(o, view);
    const cells = o.layer(request(view));
    const fills = (cells?.under ?? []).filter((p) => p.triangles !== undefined);
    expect(fills).toHaveLength(1);
    expect(fills[0]?.opacity).toBe(OUTLINE_STYLE.fill.opacity);
    const polygons = o.drawn.get(sec0.id)?.polygons ?? 0;
    expect((fills[0]?.triangles?.length ?? 0) / 3).toBe(polygons);
    expect(polygons).toBeGreaterThan(0);
  });

  it("draws the cells outside the selection faint and gives them no halo", async () => {
    const { o } = outlines();
    await ready(o, view);
    const keep = FILE.cell[3] as number;
    const cells = o.layer(request(view, { focus: (row) => row === keep }));
    const under = cells?.under ?? [];
    const faint = under.filter((p) => p.opacity === OUTLINE_STYLE.stroke.dim);
    const lit = under.filter((p) => p.opacity === OUTLINE_STYLE.stroke.opacity);
    expect(faint).toHaveLength(1);
    expect(lit).toHaveLength(1);
    // the halo is of the lit one only: its sides are the lit stroke's sides
    expect(under[0]?.segments?.length).toBe(lit[0]?.segments?.length);
    expect(o.drawn.get(sec0.id)?.polygons).toBeGreaterThan(1);
  });

  it("leaves out the cells that are hidden, and draws the rings of the pointer's cell and the picked one over the points", async () => {
    const { o } = outlines();
    await ready(o, view);
    const hidden = FILE.cell[5] as number;
    const shown = new Uint8Array(Math.max(...FILE.cell) + 1).fill(1);
    shown[hidden] = 0;
    const hover = FILE.cell[3] as number;
    const cells = o.layer(request(view, { shown, hover, picked: hidden }));
    const polygons = (cells?.under[0]?.segments?.length ?? 0) / 2 / 3;
    expect(polygons).toBe(o.drawn.get(sec0.id)?.polygons);
    // the picked cell is hidden, so only the pointer's cell has a ring
    expect(cells?.over).toHaveLength(1);
    expect(cells?.over?.[0]).toMatchObject({ color: OUTLINE_STYLE.hover.color, width: OUTLINE_STYLE.hover.width, opacity: 1 });
    expect(cells?.over?.[0]?.segments).toHaveLength(6);
    const both = o.layer(request(view, { hover, picked: FILE.cell[4] as number }));
    expect(both?.over?.map((p) => p.color)).toEqual([OUTLINE_STYLE.hover.color, OUTLINE_STYLE.picked.color]);
  });

  it("gives the same arrays for the same inputs, so that a redraw sends nothing to the GPU", async () => {
    const { o } = outlines();
    await ready(o, view);
    const a = o.layer(request(view));
    const b = o.layer(request(view));
    expect(b).toBe(a);
    expect(o.layer(request(view, { hover: FILE.cell[1] as number }))).not.toBe(a);
  });

  it("holds only the cells a view of a section holds (a ROI)", async () => {
    const { o } = outlines();
    const rows = Uint32Array.from([FILE.cell[3] as number, FILE.cell[4] as number]).sort();
    const sub = section({ id: `${sec0.id}/roi`, base: sec0.id, rows, n: 2 });
    o.layer(request(view, {}, sub));
    await flush();
    o.layer(request(view, {}, sub));
    expect(o.drawn.get(sub.id)?.polygons).toBeLessThanOrEqual(2);
    expect(o.drawn.get(sub.id)?.polygons).toBeGreaterThan(0);
  });
});

describe("the click (VIV-404)", () => {
  it("finds the row the file holds for the polygon, for each polygon of the file", async () => {
    const { o } = outlines();
    await ready(o, viewAt(0, 40));
    let found = 0;
    for (let p = 0; p < POLYGONS; p++) {
      const view = viewAt(p, 40);
      const hit = o.hit(request(view), SIZE.width / 2, SIZE.height / 2);
      // a triangle's centroid is in its polygon; another polygon that holds the same place comes first in file order
      expect(hit).toBeGreaterThanOrEqual(0);
      if (hit === FILE.cell[p]) found++;
    }
    expect(found).toBe(POLYGONS);
  });

  it("finds nothing outside every polygon, with the button off, on a hidden cell, or while the cells are too small", async () => {
    const { o } = outlines();
    const view = viewAt(3, 40);
    await ready(o, view);
    expect(o.hit(request(view), 2, 2)).toBe(-1);
    const shown = new Uint8Array(Math.max(...FILE.cell) + 1).fill(1);
    shown[FILE.cell[3] as number] = 0;
    expect(o.hit(request(view, { shown }), SIZE.width / 2, SIZE.height / 2)).not.toBe(FILE.cell[3]);
    expect(o.hit(request(viewAt(3, 1)), SIZE.width / 2, SIZE.height / 2)).toBe(-1);
    o.setMode("off");
    expect(o.hit(request(view), SIZE.width / 2, SIZE.height / 2)).toBe(-1);
  });

  it("finds nothing before the file is here", () => {
    const { o } = outlines();
    expect(o.hit(request(viewAt(3, 40)), SIZE.width / 2, SIZE.height / 2)).toBe(-1);
  });
});

describe("the colour of an outline is the colour of its point", () => {
  it("for each colouring, by the bytes the renderer is given", () => {
    const cat: Coloring = { kind: "cat", codes: Uint8Array.of(0, 2, 1), colors: ["#ff0000", "#00ff00", "#0000ff"] };
    const f = pointColor(cat);
    expect([f(0), f(1), f(2)].map(hexOf)).toEqual(["#ff0000", "#0000ff", "#00ff00"]);
    const num: Coloring = { kind: "num", values: Float32Array.of(0, 5, 10, 20, -3), ramp: "viridis", min: 0, max: 10 };
    const g = pointColor(num);
    for (let i = 0; i < 5; i++) expect(hexOf(g(i))).toBe(rampColor("viridis", (num.values as Float32Array)[i] as number, 0, 10));
    const rgb: Coloring = { kind: "rgb", values: [Float32Array.of(0, 4), Float32Array.of(2, 4), Float32Array.of(8, 0)], max: [4, 4, 8] };
    expect([0, 1].map((i) => hexOf(pointColor(rgb)(i)))).toEqual(["#0080ff", "#ffff00"]);
    expect(hexOf(pointColor({ kind: "none", color: "#123456" })(0))).toBe("#123456");
  });
});
