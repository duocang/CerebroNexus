// Picking on screen positions (spec 8.5): which points are inside a lasso or a
// box, and which one is under the pointer. Pure functions on typed arrays, so
// the worker, the tests and a main-thread fallback run the same code.

/** Even-odd test of one point against a polygon (`x0, y0, x1, y1, ...`). The reference the fast path must equal. */
export function pointInPolygon(x: number, y: number, poly: ArrayLike<number>): boolean {
  const m = poly.length / 2;
  let inside = false;
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const x1 = poly[j * 2] as number;
    const y1 = poly[j * 2 + 1] as number;
    const x2 = poly[i * 2] as number;
    const y2 = poly[i * 2 + 1] as number;
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}

function newBitmap(total: number): Uint32Array {
  return new Uint32Array(Math.ceil(total / 32));
}

/** Rows set in a bitmap of `total` rows; the points are the rows `rows[i]` (or `i`). */
function setBit(words: Uint32Array, row: number): void {
  words[row >> 5] = (words[row >> 5] as number) | (1 << (row & 31));
}

export interface PickResult {
  words: Uint32Array;
  count: number;
}

export interface PointSet {
  /** x, y of each point on the screen, CSS pixels. */
  screen: Float32Array;
  /** 1 for a point that is not drawn and so not picked; `null` for none. */
  skip: Uint8Array | null;
  /** The row of the data set of each point; `null` when point `i` is row `i`. */
  rows: Uint32Array | null;
  /** Rows in the data set (the length of the bitmap in bits). */
  total: number;
}

/**
 * The points inside the polygon. The polygon's edges are sorted into
 * horizontal bands so a point is only tested against the edges that can cross
 * its row; the answer is the one `pointInPolygon` gives.
 */
export function lassoBitmap(set: PointSet, poly: Float32Array): PickResult {
  const words = newBitmap(set.total);
  const m = poly.length / 2;
  if (m < 3) return { words, count: 0 };
  let ymin = Infinity;
  let ymax = -Infinity;
  let xmin = Infinity;
  let xmax = -Infinity;
  for (let i = 0; i < m; i++) {
    const x = poly[i * 2] as number;
    const y = poly[i * 2 + 1] as number;
    if (y < ymin) ymin = y;
    if (y > ymax) ymax = y;
    if (x < xmin) xmin = x;
    if (x > xmax) xmax = x;
  }
  // On large point sets the cost is dominated by per-point edge tests.
  // Finer bands discard more irrelevant edges without changing the crossing test.
  const bands = set.screen.length >= 100000 ? 1024 : Math.max(1, Math.min(1024, m));
  const bh = (ymax - ymin) / bands || 1;
  const band = (y: number): number => Math.min(bands - 1, Math.max(0, Math.floor((y - ymin) / bh)));
  // edges of each band, as a compressed list
  const counts = new Uint32Array(bands + 1);
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const a = band(poly[j * 2 + 1] as number);
    const b = band(poly[i * 2 + 1] as number);
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) counts[k + 1] = (counts[k + 1] as number) + 1;
  }
  for (let k = 0; k < bands; k++) counts[k + 1] = (counts[k + 1] as number) + (counts[k] as number);
  const fill = counts.slice(0, bands);
  const edges = new Uint32Array(counts[bands] as number);
  for (let i = 0, j = m - 1; i < m; j = i++) {
    const a = band(poly[j * 2 + 1] as number);
    const b = band(poly[i * 2 + 1] as number);
    for (let k = Math.min(a, b); k <= Math.max(a, b); k++) {
      edges[fill[k] as number] = i;
      fill[k] = (fill[k] as number) + 1;
    }
  }
  const { screen, skip, rows } = set;
  const n = screen.length / 2;
  let count = 0;
  for (let p = 0; p < n; p++) {
    const x = screen[p * 2] as number;
    const y = screen[p * 2 + 1] as number;
    if (!(x >= xmin && x <= xmax && y >= ymin && y <= ymax)) continue;
    if (skip !== null && skip[p] === 1) continue;
    const k = band(y);
    let inside = false;
    for (let e = counts[k] as number, end = counts[k + 1] as number; e < end; e++) {
      const i = edges[e] as number;
      const j = i === 0 ? m - 1 : i - 1;
      const x1 = poly[j * 2] as number;
      const y1 = poly[j * 2 + 1] as number;
      const x2 = poly[i * 2] as number;
      const y2 = poly[i * 2 + 1] as number;
      if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
    }
    if (inside) {
      setBit(words, rows === null ? p : (rows[p] as number));
      count++;
    }
  }
  return { words, count };
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The points inside the box (the corners in any order; the edges count). */
export function boxBitmap(set: PointSet, box: Box): PickResult {
  const words = newBitmap(set.total);
  const xa = Math.min(box.x0, box.x1);
  const xb = Math.max(box.x0, box.x1);
  const ya = Math.min(box.y0, box.y1);
  const yb = Math.max(box.y0, box.y1);
  const { screen, skip, rows } = set;
  const n = screen.length / 2;
  let count = 0;
  for (let p = 0; p < n; p++) {
    const x = screen[p * 2] as number;
    const y = screen[p * 2 + 1] as number;
    if (x < xa || x > xb || y < ya || y > yb) continue;
    if (skip !== null && skip[p] === 1) continue;
    setBit(words, rows === null ? p : (rows[p] as number));
    count++;
  }
  return { words, count };
}

/** Points sorted into square cells, to find the one under the pointer without looking at all of them. */
export interface Grid {
  cell: number;
  nx: number;
  ny: number;
  /** `items[start[c] .. start[c + 1]]` are the points of cell `c`, in point order. */
  start: Uint32Array;
  items: Uint32Array;
}

export function buildGrid(screen: Float32Array, skip: Uint8Array | null, width: number, height: number, cell: number): Grid {
  const nx = Math.max(1, Math.ceil(width / cell));
  const ny = Math.max(1, Math.ceil(height / cell));
  const n = screen.length / 2;
  const start = new Uint32Array(nx * ny + 1);
  const cellOf = (p: number): number => {
    const x = screen[p * 2] as number;
    const y = screen[p * 2 + 1] as number;
    if (!(x >= 0 && x < width && y >= 0 && y < height)) return -1;
    if (skip !== null && skip[p] === 1) return -1;
    return Math.floor(y / cell) * nx + Math.floor(x / cell);
  };
  for (let p = 0; p < n; p++) {
    const c = cellOf(p);
    if (c >= 0) start[c + 1] = (start[c + 1] as number) + 1;
  }
  for (let c = 0; c < nx * ny; c++) start[c + 1] = (start[c + 1] as number) + (start[c] as number);
  const fill = start.slice(0, nx * ny);
  const items = new Uint32Array(start[nx * ny] as number);
  for (let p = 0; p < n; p++) {
    const c = cellOf(p);
    if (c >= 0) {
      items[fill[c] as number] = p;
      fill[c] = (fill[c] as number) + 1;
    }
  }
  return { cell, nx, ny, start, items };
}

/**
 * The point nearest to `(x, y)` within `radius` pixels (`radius` at most the
 * cell size), as an index into the points, or -1. Of equal distances the point
 * drawn last (the highest index) wins, as it is the one on top.
 */
export function nearest(grid: Grid, screen: Float32Array, x: number, y: number, radius: number): number {
  const cx = Math.floor(x / grid.cell);
  const cy = Math.floor(y / grid.cell);
  let best = -1;
  let bestD = radius * radius;
  for (let gy = Math.max(0, cy - 1); gy <= Math.min(grid.ny - 1, cy + 1); gy++) {
    for (let gx = Math.max(0, cx - 1); gx <= Math.min(grid.nx - 1, cx + 1); gx++) {
      const c = gy * grid.nx + gx;
      for (let k = grid.start[c] as number, end = grid.start[c + 1] as number; k < end; k++) {
        const p = grid.items[k] as number;
        const dx = (screen[p * 2] as number) - x;
        const dy = (screen[p * 2 + 1] as number) - y;
        const d = dx * dx + dy * dy;
        if (d < bestD || (d === bestD && best >= 0 && p > best)) {
          best = p;
          bestD = d;
        }
      }
    }
  }
  return best;
}

/** A hover grid already contains every visible point in the viewport. Only
 * use it for an in-bounds polygon. Edges clipped to each row mark a
 * conservative set of boundary cells. Elsewhere parity is constant, so a
 * single test per square is enough. Cells touching an edge test each point. */
export function lassoGrid(set: PointSet, poly: Float32Array, grid: Grid, width: number, height: number): PickResult {
  const { nx, ny, cell, start, items } = grid;
  if (!Number.isInteger(cell) || poly.length < 6 || poly.length > 256 || items.length < 50000) return lassoBitmap(set, poly);
  for (let i = 0; i < poly.length; i += 2) {
    if (!(poly[i]! >= 0 && poly[i]! < width && poly[i + 1]! >= 0 && poly[i + 1]! < height)) return lassoBitmap(set, poly);
  }
  const boundary = new Uint8Array(nx * ny);
  for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
    const x = poly[i]!;
    const y = poly[i + 1]!;
    const px = poly[j]!;
    const py = poly[j + 1]!;
    const low = Math.min(y, py);
    const high = Math.max(y, py);
    // Same expression and edge direction as pointInPolygon. The crossing
    // moves monotonically between the two clipped ends of each grid row.
    const at = (v: number) => ((x - px) * (v - py)) / (y - py) + px;
    for (let row = Math.floor(low / cell); row <= Math.floor(high / cell); row++) {
      const left = y === py ? px : at(Math.max(low, row * cell));
      const right = y === py ? x : at(Math.min(high, (row + 1) * cell));
      const first = Math.max(0, Math.floor(Math.min(left, right) / cell));
      const last = Math.min(nx - 1, Math.floor(Math.max(left, right) / cell));
      boundary.fill(1, row * nx + first, row * nx + last + 1);
    }
  }
  const words = newBitmap(set.total);
  const { screen, rows } = set;
  let count = 0;
  for (let c = 0; c < boundary.length; c++) {
    const end = start[c + 1]!;
    if (start[c] === end) continue;
    const mixed = boundary[c] === 1;
    if (!mixed && !pointInPolygon((c % nx + 0.5) * cell, (Math.floor(c / nx) + 0.5) * cell, poly)) continue;
    for (let i = start[c]!; i < end; i++) {
      const p = items[i]!;
      if (mixed && !pointInPolygon(screen[p * 2]!, screen[p * 2 + 1]!, poly)) continue;
      setBit(words, rows === null ? p : rows[p]!);
      count++;
    }
  }
  return { words, count };
}
