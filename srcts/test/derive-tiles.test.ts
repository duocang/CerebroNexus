// VIV-13b: which level and which tiles a panel needs. The property tests compare `visibleTiles` with a brute force that
// shares no code with it: it takes every tile of the level, maps the four corners of its cut-off box through the
// state's `dataToPanel` and asks a separating-axis question of the panel; production runs the panel's corners the other
// way through the inverse and scans row by row.
import { describe, expect, it } from "vitest";
import { ancestorsOf, chooseTileLevel, tileBox, tileGrid, tileKey, TilesError, visibleTiles } from "@cnx/derive";
import type { TileLevel, TileRef, TileView, VisibleTilesInput } from "@cnx/derive";
import { dataToPanel } from "@cnx/state";
import type { Bounds, Camera2D } from "@cnx/state";

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const deepFreeze = <T>(x: T): T => {
  if (x && typeof x === "object" && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
};

const camera = (o: Partial<Camera2D> = {}): Camera2D => ({ kind: "2d", cx: 0, cy: 0, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false, ...o });
const IDENTITY = [1, 0, 0, 1, 0, 0] as const;

/** A pyramid that halves, rounding up, as far as `n` levels. */
function pyramid(w: number, h: number, tile: number, n: number): TileLevel[] {
  const out: TileLevel[] = [];
  for (let i = 0; i < n; i++) {
    out.push({ width: Math.ceil(w / 2 ** i), height: Math.ceil(h / 2 ** i), tileW: tile, tileH: tile });
  }
  return out;
}

// ---- the brute force -------------------------------------------------------------------------------------------------

/** Level pixel to the panel's CSS pixels, by the state's own forward map. */
function forward(v: TileView, i: number, u: number, w: number): [number, number] {
  const l0 = v.levels[0] as TileLevel;
  const li = v.levels[i] as TileLevel;
  const [a, b, c, d, e, f] = v.matrix;
  const x0 = (u * l0.width) / li.width;
  const y0 = (w * l0.height) / li.height;
  return dataToPanel(v.camera, v.bounds, v.rect, v.yDown, a * x0 + c * y0 + e, b * x0 + d * y0 + f);
}

/** The panel and the tile, both convex: do they have an area in common? */
function overlaps(quad: [number, number][], W: number, H: number): boolean {
  const axes: [number, number][] = [
    [1, 0],
    [0, 1],
  ];
  for (const k of [0, 1]) {
    const [p, q] = [quad[k] as [number, number], quad[k + 1] as [number, number]];
    axes.push([-(q[1] - p[1]), q[0] - p[0]]);
  }
  const rect: [number, number][] = [
    [0, 0],
    [W, 0],
    [W, H],
    [0, H],
  ];
  for (const [ax, ay] of axes) {
    const pa = quad.map(([x, y]) => x * ax + y * ay);
    const pb = rect.map(([x, y]) => x * ax + y * ay);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}

function brute(v: TileView, i: number): { tile: TileRef; dist: number }[] {
  const level = v.levels[i] as TileLevel;
  const { cols, rows } = tileGrid(level);
  const out: { tile: TileRef; dist: number }[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const b = tileBox(level, x, y);
      const quad = [forward(v, i, b.x0, b.y0), forward(v, i, b.x1, b.y0), forward(v, i, b.x1, b.y1), forward(v, i, b.x0, b.y1)];
      if (!overlaps(quad, v.rect.width, v.rect.height)) continue;
      const [cx, cy] = forward(v, i, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
      out.push({ tile: { level: i, x, y }, dist: Math.hypot(cx - v.rect.width / 2, cy - v.rect.height / 2) });
    }
  }
  return out;
}

/** The longest stretch of a pixel of level `i`, in device pixels, from the forward map and the eigenvalues of M'M. */
function stretch(v: TileView, i: number): number {
  const o = forward(v, i, 0, 0);
  const u = forward(v, i, 1, 0);
  const w = forward(v, i, 0, 1);
  const m = [u[0] - o[0], w[0] - o[0], u[1] - o[1], w[1] - o[1]].map((x) => x * v.dpr);
  const [p, q, r, s] = m as [number, number, number, number];
  const A = p * p + r * r;
  const B = p * q + r * s;
  const C = q * q + s * s;
  const tr = A + C;
  const dt = A * C - B * B;
  return Math.sqrt((tr + Math.sqrt(Math.max(0, tr * tr - 4 * dt))) / 2);
}

function bruteLevel(v: TileView): number {
  for (let i = v.levels.length - 1; i > 0; i--) if (stretch(v, i) <= 1) return i;
  return 0;
}

// ---- random cases ----------------------------------------------------------------------------------------------------

function randomCase(rnd: () => number): VisibleTilesInput {
  const u = (a: number, b: number) => a + (b - a) * rnd();
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)] as T;
  const w = Math.floor(u(300, 20000));
  const h = Math.floor(u(300, 20000));
  const factor = pick([2, 2, 4]);
  const strip = rnd() < 0.2;
  const tw = pick([64, 128, 256, 512]);
  const th = pick([64, 128, 256, 512]);
  const levels: TileLevel[] = [];
  for (let i = 0; i < 6; i++) {
    const lw = Math.ceil(w / factor ** i);
    const lh = Math.ceil(h / factor ** i);
    levels.push({ width: lw, height: lh, tileW: strip ? lw : tw, tileH: th });
    if (Math.max(lw, lh) <= 300) break;
  }
  // t = R (diag(sx fx, sy fy) with a shear k in the second column)
  const s = Math.exp(u(-3, 3));
  const sy = s * Math.exp(u(-0.7, 0.7));
  const k = rnd() < 0.5 ? 0 : u(-1, 1);
  const th0 = rnd() < 0.4 ? 0 : u(0, 2 * Math.PI);
  const fx = rnd() < 0.3 ? -1 : 1;
  const fy = rnd() < 0.3 ? -1 : 1;
  const [cs, sn] = [Math.cos(th0), Math.sin(th0)];
  const c1: [number, number] = [s * fx, 0];
  const c2: [number, number] = [k * sy, sy * fy];
  const matrix = [cs * c1[0] - sn * c1[1], sn * c1[0] + cs * c1[1], cs * c2[0] - sn * c2[1], sn * c2[0] + cs * c2[1], u(-500, 500), u(-500, 500)] as const;
  // the bounds are the box of the picture's corners, so the camera at zoom 1 sees about the picture
  const xs = [0, w, w, 0].map((x, j) => matrix[0] * x + matrix[2] * [0, 0, h, h][j]! + matrix[4]);
  const ys = [0, w, w, 0].map((x, j) => matrix[1] * x + matrix[3] * [0, 0, h, h][j]! + matrix[5]);
  const bounds: Bounds = [
    [Math.min(...xs), Math.max(...xs)],
    [Math.min(...ys), Math.max(...ys)],
  ];
  const cam = camera({
    cx: u(bounds[0][0], bounds[0][1]),
    cy: u(bounds[1][0], bounds[1][1]),
    zoom: Math.exp(u(Math.log(0.2), Math.log(300))),
    rotation_degrees: rnd() < 0.4 ? 0 : u(-360, 360),
    flip_x: rnd() < 0.3,
    flip_y: rnd() < 0.3,
  });
  return {
    matrix,
    levels,
    camera: cam,
    bounds,
    rect: { width: Math.floor(u(50, 900)), height: Math.floor(u(50, 900)) },
    yDown: rnd() < 0.5,
    dpr: pick([1, 2]),
    maxTiles: pick([256, 256, 256, 16, 4]),
  };
}

describe("chooseTileLevel", () => {
  const base: TileView = { matrix: IDENTITY, levels: pyramid(4096, 4096, 256, 5), camera: camera({ cx: 2048, cy: 2048 }), bounds: [[0, 4096], [0, 4096]], rect: { width: 512, height: 512 }, yDown: true, dpr: 1 };

  it("takes the coarsest level whose pixel is not larger than a device pixel", () => {
    // fit scale = 512 * 0.9 / 4096 = 0.1125 px per level-0 pixel: level 3 pixels are 0.9 px, level 4 pixels 1.8 px
    expect(chooseTileLevel(base)).toBe(3);
    // zoom 1.2: level 3 pixels are 1.08 px, so level 2 (0.54)
    expect(chooseTileLevel({ ...base, camera: camera({ cx: 2048, cy: 2048, zoom: 1.2 }) })).toBe(2);
  });

  it("uses device pixels, so a screen of density 2 gets a finer level", () => {
    expect(chooseTileLevel({ ...base, dpr: 2 })).toBe(2);
  });

  it("falls back to level 0 when even that is larger than a device pixel", () => {
    expect(chooseTileLevel({ ...base, camera: camera({ cx: 2048, cy: 2048, zoom: 100 }) })).toBe(0);
  });

  it("goes by the larger stretch of a sheared pixel", () => {
    // fit scale 0.9 (bounds 512, panel 512). Without shear a level-1 pixel (2 x 0.5 x 0.9) is 0.9 px: level 1.
    // Shear k = 1 makes the longest stretch (k + sqrt(k^2 + 4)) / 2 = 1.618 times larger: 1.456 px, so level 0.
    const flat = { ...base, levels: pyramid(4096, 4096, 256, 2), bounds: [[0, 512], [0, 512]] as Bounds, camera: camera({ cx: 256, cy: 256 }) };
    expect(chooseTileLevel({ ...flat, matrix: [0.5, 0, 0, 0.5, 0, 0] })).toBe(1);
    expect(chooseTileLevel({ ...flat, matrix: [0.5, 0, 0.5, 0.5, 0, 0] })).toBe(0);
    // a quarter turn does not change the stretch
    expect(chooseTileLevel({ ...flat, matrix: [0, 0.5, -0.5, 0, 0, 0] })).toBe(1);
  });

  it("rejects inputs that are not a picture", () => {
    expect(() => chooseTileLevel({ ...base, levels: [] })).toThrow(TilesError);
    expect(() => chooseTileLevel({ ...base, dpr: 0 })).toThrow(/dpr/);
    expect(() => chooseTileLevel({ ...base, rect: { width: 0, height: 10 } })).toThrow(/rect/);
    expect(() => chooseTileLevel({ ...base, matrix: [1, 0, 0, NaN, 0, 0] })).toThrow(/matrix/);
    expect(() => chooseTileLevel({ ...base, levels: [{ width: 10, height: 10, tileW: 0, tileH: 4 }] })).toThrow(/tileW/);
  });
});

describe("visibleTiles, by hand", () => {
  const levels: TileLevel[] = [
    { width: 1000, height: 600, tileW: 256, tileH: 256 },
    { width: 500, height: 300, tileW: 256, tileH: 256 },
  ];
  const view = (o: Partial<VisibleTilesInput> = {}): VisibleTilesInput => ({
    matrix: IDENTITY,
    levels,
    camera: camera({ cx: 500, cy: 300 }),
    bounds: [[0, 1000], [0, 600]],
    rect: { width: 1000, height: 600 },
    yDown: true,
    dpr: 1,
    maxTiles: 256,
    ...o,
  });

  it("lists the edge tiles of level 0 that are cut at the picture's edge", () => {
    // fit scale 0.9: zoom 3 shows 1000/2.7 = 370 by 222 pixels around (500, 300): x 315 to 685, y 189 to 411
    const r = visibleTiles(view({ camera: camera({ cx: 500, cy: 300, zoom: 3 }) }));
    expect(r.level).toBe(0);
    expect(r.tiles.map((t) => `${t.x},${t.y}`).sort()).toEqual(["1,0", "1,1", "2,0", "2,1"]);
    expect(r.truncated).toBe(false);
    // the tile in the middle row is nearest first: (1,0), (1,1), (2,0), (2,1) all have a centre 0 or 1 tile from the middle
    expect(r.coarse.map(tileKey).sort()).toEqual(["1/0/0", "1/0/1", "1/1/0", "1/1/1"]);
  });

  it("does not draw tiles that only touch the panel", () => {
    // the panel shows exactly x 256 to 512 of level 0: scale 1, zoom * 0.9 = 1 -> zoom 1/0.9
    const r = visibleTiles(view({ rect: { width: 256, height: 256 }, bounds: [[0, 256], [0, 256]], camera: camera({ cx: 384, cy: 128, zoom: 1 / 0.9 }), levels: [levels[0] as TileLevel] }));
    // fit scale = min(256/256, 256/256) * 0.9 = 0.9, zoom 1/0.9 -> 1 pixel per unit; x 256 to 512, y 0 to 256
    expect(r.tiles.map((t) => `${t.x},${t.y}`)).toEqual(["1,0"]);
  });

  it("has nothing for a panel that looks past the picture", () => {
    const r = visibleTiles(view({ camera: camera({ cx: 5000, cy: 300, zoom: 3 }) }));
    expect(r.tiles).toEqual([]);
    expect(r.coarse).toEqual([]);
    expect(r.truncated).toBe(false);
  });

  it("has no coarse tiles when the level is the coarsest", () => {
    const r = visibleTiles(view({ levels: [levels[1] as TileLevel], matrix: [2, 0, 0, 2, 0, 0] }));
    expect(r.level).toBe(0);
    expect(r.coarse).toEqual([]);
    expect(r.tiles.length).toBeGreaterThan(0);
  });

  it("goes one level coarser when a draw would need more than maxTiles", () => {
    const fine = pyramid(8192, 8192, 128, 4);
    const v = (m: number): VisibleTilesInput => ({
      matrix: IDENTITY,
      levels: fine,
      camera: camera({ cx: 4096, cy: 4096, zoom: 8 }),
      bounds: [[0, 8192], [0, 8192]],
      rect: { width: 900, height: 900 },
      yDown: true,
      dpr: 1,
      maxTiles: m,
    });
    // zoom 8 about 0.099 * 8 = 0.79 px per pixel: level 0 is the one by size; it shows ~ 1140 pixels = 9 or 10 tiles a side
    const a = visibleTiles(v(256));
    expect(a.level).toBe(0);
    expect(a.tiles.length).toBeGreaterThan(64);
    const b = visibleTiles(v(64));
    expect(b.level).toBeGreaterThan(0);
    expect(b.tiles.length).toBeLessThanOrEqual(64);
  });

  it("cuts to the nearest tiles when even the coarsest level is too much", () => {
    const r = visibleTiles(view({ maxTiles: 3, levels: [{ width: 1000, height: 600, tileW: 100, tileH: 100 }] }));
    expect(r.truncated).toBe(true);
    expect(r.tiles).toHaveLength(3);
    // the middle of the panel is (500, 300): the nearest centres are at x 450 and 550 in rows 2 and 3
    for (const t of r.tiles) expect([4, 5]).toContain(t.x);
  });

  it("puts a strip level into one column", () => {
    const strip: TileLevel[] = [{ width: 3000, height: 5000, tileW: 3000, tileH: 256 }];
    const r = visibleTiles({
      matrix: IDENTITY,
      levels: strip,
      camera: camera({ cx: 1500, cy: 2500, zoom: 2 }),
      bounds: [[0, 3000], [0, 5000]],
      rect: { width: 800, height: 800 },
      yDown: true,
      dpr: 1,
      maxTiles: 256,
    });
    expect(r.tiles.length).toBeGreaterThan(1);
    for (const t of r.tiles) expect(t.x).toBe(0);
    expect(tileBox(strip[0] as TileLevel, 0, 19)).toEqual({ x0: 0, y0: 4864, x1: 3000, y1: 5000 });
  });

  it("gives nothing for a flat matrix", () => {
    expect(visibleTiles(view({ matrix: [1, 1, 2, 2, 0, 0] })).tiles).toEqual([]);
  });

  it("rejects a maxTiles that is not a count", () => {
    expect(() => visibleTiles(view({ maxTiles: 0 }))).toThrow(/maxTiles/);
    expect(() => visibleTiles(view({ maxTiles: 1.5 }))).toThrow(/maxTiles/);
  });

  it("leaves frozen inputs as they were", () => {
    const v = deepFreeze(view({ camera: camera({ cx: 500, cy: 300, zoom: 3, rotation_degrees: 30 }) }));
    const before = JSON.stringify(v);
    visibleTiles(v);
    chooseTileLevel(v);
    expect(JSON.stringify(v)).toBe(before);
  });
});

describe("tileBox, tileKey, ancestorsOf", () => {
  const levels = pyramid(1000, 600, 256, 3); // 1000x600, 500x300, 250x150
  it("cuts the edge tiles at the level's size", () => {
    expect(tileGrid(levels[0] as TileLevel)).toEqual({ cols: 4, rows: 3 });
    expect(tileBox(levels[0] as TileLevel, 3, 2)).toEqual({ x0: 768, y0: 512, x1: 1000, y1: 600 });
    expect(() => tileBox(levels[0] as TileLevel, 4, 0)).toThrow(TilesError);
    expect(tileKey({ level: 2, x: 3, y: 4 })).toBe("2/3/4");
  });

  it("finds the tile under a tile, and the ones across an edge", () => {
    // a tile (1, 1) of level 0 is x 256 to 512: level 1 x 128 to 256 is the tile 0; level 2 x 64 to 128 also
    expect(ancestorsOf(levels, { level: 0, x: 1, y: 1 }, 1)).toEqual([{ level: 1, x: 0, y: 0 }]);
    expect(ancestorsOf(levels, { level: 0, x: 1, y: 1 }, 2)).toEqual([{ level: 2, x: 0, y: 0 }]);
    // level 0 tile (3, 0) x 768 to 1000 -> level 1 x 384 to 500: tile 1 only
    expect(ancestorsOf(levels, { level: 0, x: 3, y: 0 }, 1)).toEqual([{ level: 1, x: 1, y: 0 }]);
    // levels that are not halvings: 1000 -> 700 wide with tiles of 256: tile 1 (256..512) -> 179.2..358.4: tiles 0 and 1
    const odd: TileLevel[] = [
      { width: 1000, height: 1000, tileW: 256, tileH: 256 },
      { width: 700, height: 1000, tileW: 256, tileH: 256 },
    ];
    expect(ancestorsOf(odd, { level: 0, x: 1, y: 0 }, 1).map((t) => t.x)).toEqual([0, 1]);
  });

  it("refuses a level that is not coarser", () => {
    expect(() => ancestorsOf(levels, { level: 1, x: 0, y: 0 }, 1)).toThrow(/coarser/);
    expect(() => ancestorsOf(levels, { level: 1, x: 0, y: 0 }, 5)).toThrow(TilesError);
  });

  it("the tiles of a coarser level cover the tile, at random", () => {
    const rnd = rng(7);
    for (let n = 0; n < 200; n++) {
      const w = 300 + Math.floor(rnd() * 5000);
      const h = 300 + Math.floor(rnd() * 5000);
      const lv: TileLevel[] = [];
      for (let i = 0; i < 4; i++) lv.push({ width: Math.ceil(w / 2 ** i), height: Math.ceil(h / 2 ** i), tileW: 64 + Math.floor(rnd() * 400), tileH: 64 + Math.floor(rnd() * 400) });
      const a = Math.floor(rnd() * 3);
      const b = a + 1 + Math.floor(rnd() * (3 - a));
      const grid = tileGrid(lv[a] as TileLevel);
      const t = { level: a, x: Math.floor(rnd() * grid.cols), y: Math.floor(rnd() * grid.rows) };
      const got = ancestorsOf(lv, t, b).map(tileKey).sort();
      // brute force: every tile of level b whose box (in level a's pixels) has an area in common with t's box
      const from = lv[a] as TileLevel;
      const to = lv[b] as TileLevel;
      const tb = tileBox(from, t.x, t.y);
      const want: string[] = [];
      const g2 = tileGrid(to);
      for (let y = 0; y < g2.rows; y++) {
        for (let x = 0; x < g2.cols; x++) {
          const q = tileBox(to, x, y);
          const sx = from.width / to.width;
          const sy = from.height / to.height;
          if (q.x0 * sx < tb.x1 && q.x1 * sx > tb.x0 && q.y0 * sy < tb.y1 && q.y1 * sy > tb.y0) want.push(tileKey({ level: b, x, y }));
        }
      }
      expect(got).toEqual(want.sort());
    }
  });
});

describe("visibleTiles against the brute force", () => {
  const N = 500;
  const cases: VisibleTilesInput[] = [];
  const rnd = rng(20261214);
  for (let i = 0; i < N; i++) cases.push(randomCase(rnd));

  it("gives exactly the tiles the brute force finds, at the level the brute force picks", () => {
    let withTiles = 0;
    let deeper = 0;
    let cut = 0;
    let strips = 0;
    const levelsSeen = new Set<number>();
    cases.forEach((c, n) => {
      const got = visibleTiles(c);
      // the level: the stretch rule, then a coarser one while the cap is exceeded
      let level = bruteLevel(c);
      expect(chooseTileLevel(c), `case ${n} level`).toBe(level);
      let all = brute(c, level);
      while (all.length > c.maxTiles && level < c.levels.length - 1) all = brute(c, ++level);
      expect(got.level, `case ${n} level after the cap`).toBe(level);
      if (level > bruteLevel(c)) deeper++;
      levelsSeen.add(level);
      all.sort((p, q) => p.dist - q.dist);
      expect(got.truncated, `case ${n} truncated`).toBe(all.length > c.maxTiles);
      if (got.truncated) cut++;
      if ((c.levels[0] as TileLevel).tileW === (c.levels[0] as TileLevel).width) strips++;
      if (all.length > 0) withTiles++;

      if (!got.truncated) {
        expect(got.tiles.map(tileKey).sort(), `case ${n} tiles`).toEqual(all.map((a) => tileKey(a.tile)).sort());
      } else {
        // the nearest maxTiles: all of them are tiles that show, and none that was left out is nearer than one that stayed
        expect(got.tiles).toHaveLength(c.maxTiles);
        const shown = new Map(all.map((a) => [tileKey(a.tile), a.dist]));
        const kept = new Set(got.tiles.map(tileKey));
        let far = 0;
        for (const t of got.tiles) {
          expect(shown.has(tileKey(t)), `case ${n} kept ${tileKey(t)}`).toBe(true);
          far = Math.max(far, shown.get(tileKey(t)) as number);
        }
        for (const a of all) if (!kept.has(tileKey(a.tile))) expect(a.dist).toBeGreaterThanOrEqual(far - 1e-6);
      }
      // nearest first, within rounding
      const d = new Map(all.map((a) => [tileKey(a.tile), a.dist]));
      const order = got.tiles.map((t) => d.get(tileKey(t)) as number);
      for (let k = 1; k < order.length; k++) expect(order[k]).toBeGreaterThanOrEqual((order[k - 1] as number) - 1e-6);

      // the coarse tiles: all of the coarsest level, unless nothing shows or the level already is the coarsest
      const last = c.levels.length - 1;
      if (got.tiles.length === 0 || level === last) {
        expect(got.coarse, `case ${n} coarse`).toEqual([]);
      } else {
        const g = tileGrid(c.levels[last] as TileLevel);
        expect(got.coarse.length).toBe(g.cols * g.rows);
        expect(new Set(got.coarse.map(tileKey)).size).toBe(got.coarse.length);
        for (const t of got.coarse) expect(t.level).toBe(last);
      }
      // a strip level is one column
      if ((c.levels[level] as TileLevel).tileW === (c.levels[level] as TileLevel).width) for (const t of got.tiles) expect(t.x).toBe(0);
      // never more than the cap
      expect(got.tiles.length).toBeLessThanOrEqual(c.maxTiles);
    });
    // the cases are not all easy: tiles, several levels, the cap in use, the cut, strips
    expect(withTiles).toBeGreaterThan(N * 0.6);
    expect(levelsSeen.size).toBeGreaterThanOrEqual(3);
    expect(deeper).toBeGreaterThan(10);
    expect(cut).toBeGreaterThan(0);
    expect(strips).toBeGreaterThan(30);
  });

  it("is the same as counting a rectangle when nothing turns", () => {
    const rnd2 = rng(99);
    let n = 0;
    for (let i = 0; i < 400; i++) {
      const c = randomCase(rnd2);
      // a diagonal matrix with a plain camera (flips are fine)
      const sx = Math.exp(-2 + 3 * rnd2()) * (rnd2() < 0.3 ? -1 : 1);
      const sy = Math.exp(-2 + 3 * rnd2()) * (rnd2() < 0.3 ? -1 : 1);
      const v: VisibleTilesInput = { ...c, matrix: [sx, 0, 0, sy, c.matrix[4], c.matrix[5]], camera: { ...c.camera, rotation_degrees: 0 }, maxTiles: 1e9 };
      const got = visibleTiles(v);
      const level = got.level;
      const l = v.levels[level] as TileLevel;
      const l0 = v.levels[0] as TileLevel;
      // the panel in section coordinates, by the camera's own inverse (pixels per unit and the flips)
      const w = v.bounds[0][1] - v.bounds[0][0];
      const h = v.bounds[1][1] - v.bounds[1][0];
      const s = Math.min(v.rect.width / Math.max(w, Number.EPSILON), v.rect.height / Math.max(h, Number.EPSILON)) * 0.9 * v.camera.zoom;
      const fx = v.camera.flip_x ? -1 : 1;
      const fy = (v.camera.flip_y ? -1 : 1) * (v.yDown ? -1 : 1);
      // panel pixel (X, Y) <-> section: X = W/2 + fx s (x - cx); Y = H/2 - fy s (y - cy)
      const xa = v.camera.cx + (0 - v.rect.width / 2) / (fx * s);
      const xb = v.camera.cx + (v.rect.width - v.rect.width / 2) / (fx * s);
      const ya = v.camera.cy - (0 - v.rect.height / 2) / (fy * s);
      const yb = v.camera.cy - (v.rect.height - v.rect.height / 2) / (fy * s);
      // section -> level pixel
      const px = (x: number) => ((x - v.matrix[4]) / sx / l0.width) * l.width;
      const py = (y: number) => ((y - v.matrix[5]) / sy / l0.height) * l.height;
      const [ux0, ux1] = [px(xa), px(xb)].sort((p, q) => p - q) as [number, number];
      const [uy0, uy1] = [py(ya), py(yb)].sort((p, q) => p - q) as [number, number];
      const cols = Math.max(0, Math.ceil(Math.min(ux1, l.width) / l.tileW) - Math.floor(Math.max(ux0, 0) / l.tileW));
      const rows = Math.max(0, Math.ceil(Math.min(uy1, l.height) / l.tileH) - Math.floor(Math.max(uy0, 0) / l.tileH));
      const want = Math.min(ux1, l.width) > Math.max(ux0, 0) && Math.min(uy1, l.height) > Math.max(uy0, 0) ? cols * rows : 0;
      expect(got.tiles.length, `case ${i}`).toBe(want);
      if (want > 0) n++;
    }
    expect(n).toBeGreaterThan(150);
  });

  it("only goes to coarser levels as the view zooms out", () => {
    const rnd3 = rng(5);
    for (let i = 0; i < 200; i++) {
      const c = randomCase(rnd3);
      let prev = -1;
      let prevChosen = -1;
      for (const z of [64, 32, 16, 8, 4, 2, 1, 0.5]) {
        const v = { ...c, camera: { ...c.camera, zoom: c.camera.zoom * z / 64 } };
        const lv = visibleTiles(v).level;
        const chosen = chooseTileLevel(v);
        expect(lv, `case ${i} zoom ${z}`).toBeGreaterThanOrEqual(prev);
        expect(chosen).toBeGreaterThanOrEqual(prevChosen);
        prev = lv;
        prevChosen = chosen;
      }
    }
  });

  it("never needs more than maxTiles for a draw (the coarsest level aside) and is cheap at 256 tiles", () => {
    const levels = pyramid(20000, 20000, 144, 6);
    const v: VisibleTilesInput = {
      matrix: [1, 0, 0, 1, 0, 0],
      levels,
      camera: camera({ cx: 10000, cy: 10000, zoom: 14, rotation_degrees: 27 }),
      bounds: [[0, 20000], [0, 20000]],
      rect: { width: 1100, height: 900 },
      yDown: true,
      dpr: 1,
      maxTiles: 256,
    };
    let r = visibleTiles(v);
    expect(r.tiles.length).toBeGreaterThan(150);
    expect(r.tiles.length).toBeLessThanOrEqual(256);
    const runs: number[] = [];
    for (let i = 0; i < 40; i++) {
      const t0 = performance.now();
      r = visibleTiles(v);
      runs.push(performance.now() - t0);
    }
    runs.sort((a, b) => a - b);
    const median = runs[runs.length >> 1] as number;
    console.info(`visibleTiles: ${r.tiles.length} tiles at level ${r.level}, median ${median.toFixed(3)} ms of ${runs.length} runs, max ${(runs.at(-1) as number).toFixed(3)} ms`);
    expect(median).toBeLessThan(20);
  });
});
