// What a panel draws under and over its points on a 2D canvas (spec 8.7, FP-11): the picture behind them, the lines and
// polygons of an overlay, and its points. The same inputs as the WebGL2 path, in the same order.
import { axes2d } from "@cnx/state";
import type { Axes, Bounds } from "@cnx/state";
import { parseColor } from "./palette";
import type { Ctx } from "./canvas2dpoints";
import type { CellPass, ImageLayer, OverlayLayer, PanelSpec } from "./renderer";

const TAU = 2 * Math.PI;

/** A picture the renderer keeps: anything `drawImage` takes. */
export interface Picture {
  source: CanvasImageSource;
  width: number;
  height: number;
}

/** `#rrggbb[aa]` and an opacity as a CSS colour. */
function cssColor(color: string, opacity: number): string {
  const [r, g, b, a] = parseColor(color);
  return `rgba(${r},${g},${b},${((a / 255) * opacity).toFixed(3)})`;
}

/** The picture of a panel, placed by its affine matrix in the panel's own view (the camera of a 2D space only). */
export function drawPicture(g: Ctx, spec: PanelSpec, bounds: Bounds, yDown: boolean, layer: ImageLayer, picture: Picture, dpr: number): void {
  const camera = spec.camera;
  if (camera.kind !== "2d") return;
  const v = axes2d(camera, bounds, spec.rect, yDown);
  const [a, b, c, d, e, f] = layer.matrix;
  const ex = e - camera.cx;
  const ey = f - camera.cy;
  // the picture's pixel (x, y) is at the data point (a x + c y + e, b x + d y + f); the panel's own view takes that to the canvas
  const m = [v.ux * a + v.uy * b, -(v.vx * a + v.vy * b), v.ux * c + v.uy * d, -(v.vx * c + v.vy * d)] as const;
  g.save();
  g.globalAlpha = layer.opacity;
  g.imageSmoothingEnabled = true;
  // a picture shown larger than it is is stretched (the GPU's linear filter); a smaller one is averaged
  g.imageSmoothingQuality = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) * dpr >= 1 ? "low" : "high";
  g.transform(m[0], m[1], m[2], m[3], spec.rect.x + spec.rect.width / 2 + v.ux * ex + v.uy * ey, spec.rect.y + spec.rect.height / 2 - (v.vx * ex + v.vy * ey));
  g.drawImage(picture.source, 0, 0, picture.width, picture.height);
  g.restore();
}

// Chrome can antialias the fractional edges of a horizontal fillRect
// beyond the panel's clip. At a cut end, paint at most two partial device
// rows and one solid band, retaining the exact coverage of each row.
function horizontalLine(g: Ctx, spec: PanelSpec, x: number, x2: number, y: number, width: number, dpr: number): void {
  const left = Math.round(spec.rect.x * dpr);
  const right = left + Math.round(spec.rect.width * dpr);
  const start = Math.min(x, x2), end = Math.max(x, x2);
  if (start * dpr > left && end * dpr < right) {
    g.fillRect(x, y - width / 2, x2 - x, width);
    return;
  }
  const x0 = Math.max(left / dpr, start);
  const w = Math.min(right / dpr, end) - x0;
  if (w <= 0) return;
  const panelTop = Math.round(spec.rect.y * dpr);
  const top = Math.max(panelTop, (y - width / 2) * dpr);
  const bottom = Math.min(panelTop + Math.round(spec.rect.height * dpr), (y + width / 2) * dpr);
  if (!(bottom > top)) return;
  const alpha = g.globalAlpha;
  const first = Math.floor(top);
  const last = Math.ceil(bottom) - 1;
  if (last > first + 1) g.fillRect(x0, (first + 1) / dpr, w, (last - first - 1) / dpr);
  g.globalAlpha = alpha * (Math.min(first + 1, bottom) - top);
  g.fillRect(x0, first / dpr, w, 1 / dpr);
  if (last > first) {
    g.globalAlpha = alpha * (bottom - last);
    g.fillRect(x0, last / dpr, w, 1 / dpr);
  }
  g.globalAlpha = alpha;
}

function lines(g: Ctx, v: Axes, spec: PanelSpec, cx: number, cy: number, xy: Float32Array, segments: Uint32Array, color: string, opacity: number, width: number, dpr: number): void {
  if (segments.length === 0) return;
  const ox = spec.rect.x + spec.rect.width / 2;
  const oy = spec.rect.y + spec.rect.height / 2;
  g.beginPath();
  for (let k = 0; k + 1 < segments.length; k += 2) {
    const a = (segments[k] as number) * 2;
    const b = (segments[k + 1] as number) * 2;
    const ax = (xy[a] as number) - cx;
    const ay = (xy[a + 1] as number) - cy;
    const bx = (xy[b] as number) - cx;
    const by = (xy[b + 1] as number) - cy;
    const x = ox + v.ux * ax + v.uy * ay;
    const y = oy - (v.vx * ax + v.vy * ay);
    const x2 = ox + v.ux * bx + v.uy * by;
    const y2 = oy - (v.vx * bx + v.vy * by);
    // Chrome can rasterize a clipped stroke differently after another panel.
    // A single axis-aligned butt stroke is exactly a rectangle. Keep multiple
    // segments in one path so translucent joins are only painted once.
    if (segments.length === 2 && (x === x2 || y === y2)) {
      g.fillStyle = cssColor(color, opacity);
      if (y === y2) horizontalLine(g, spec, x, x2, y, width, dpr);
      else g.fillRect(x - width / 2, y, width, y2 - y);
      return;
    }
    g.moveTo(x, y);
    g.lineTo(x2, y2);
  }
  g.strokeStyle = cssColor(color, opacity);
  g.lineWidth = width;
  g.lineCap = "butt";
  g.stroke();
}

/** The fills (one path of all the triangles, so the seams between them show nothing) and outlines of the cells' polygons. */
function cellPasses(g: Ctx, v: Axes, spec: PanelSpec, cx: number, cy: number, xy: Float32Array, passes: readonly CellPass[], dpr: number): void {
  const ox = spec.rect.x + spec.rect.width / 2;
  const oy = spec.rect.y + spec.rect.height / 2;
  for (const pass of passes) {
    const t = pass.triangles;
    if (t !== undefined && t.length > 0) {
      g.beginPath();
      for (let k = 0; k + 2 < t.length; k += 3) {
        for (let c = 0; c < 3; c++) {
          const a = (t[k + c] as number) * 2;
          const dx = (xy[a] as number) - cx;
          const dy = (xy[a + 1] as number) - cy;
          const x = ox + v.ux * dx + v.uy * dy;
          const y = oy - (v.vx * dx + v.vy * dy);
          if (c === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.closePath();
      }
      g.fillStyle = cssColor(pass.color, pass.opacity);
      g.fill();
    }
    if (pass.segments !== undefined) lines(g, v, spec, cx, cy, xy, pass.segments, pass.color, pass.opacity, pass.width ?? 1, dpr);
  }
}

/**
 * The lines and polygons meant to lie under the points (`below`), or, with `below` false, the rest: the lines that go
 * over the points and the points of the overlay.
 */
export function drawOverlay(g: Ctx, spec: PanelSpec, bounds: Bounds, yDown: boolean, below: boolean, dpr: number): void {
  const layer: OverlayLayer | undefined = spec.overlay;
  const camera = spec.camera;
  if (layer === undefined || camera.kind !== "2d") return;
  const v = axes2d(camera, bounds, spec.rect, yDown);
  const ox = spec.rect.x + spec.rect.width / 2;
  const oy = spec.rect.y + spec.rect.height / 2;
  const cells = layer.cells;
  if (cells !== undefined) cellPasses(g, v, spec, camera.cx, camera.cy, cells.xy, below ? cells.under : (cells.over ?? []), dpr);
  if (below) {
    for (const p of layer.polygons ?? []) {
      if (p.xy.length < 6) continue;
      g.beginPath();
      for (let k = 0; k < p.xy.length; k += 2) {
        const dx = (p.xy[k] as number) - camera.cx;
        const dy = (p.xy[k + 1] as number) - camera.cy;
        const x = ox + v.ux * dx + v.uy * dy;
        const y = oy - (v.vx * dx + v.vy * dy);
        if (k === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.closePath();
      g.fillStyle = cssColor(p.fill, p.fillOpacity);
      g.fill();
      lines(g, v, spec, camera.cx, camera.cy, p.xy, p.ring, p.line, p.lineOpacity, p.lineWidth, dpr);
    }
  }
  const l = layer.lines;
  if (l !== undefined && (l.below === true) === below) lines(g, v, spec, camera.cx, camera.cy, l.xy, l.segments, l.color, l.opacity, l.width ?? 1, dpr);
  const pts = layer.points;
  if (!below && pts !== undefined && pts.xy.length > 0) {
    const r = Math.max(pts.size, 1 / dpr) / 2;
    const opaque = pts.opacity >= 0.999 && parseColor(pts.color)[3] === 255;
    g.fillStyle = cssColor(pts.color, pts.opacity);
    // points that are not opaque add up where they overlap, which one path would not do
    if (opaque) g.beginPath();
    for (let k = 0; k < pts.xy.length; k += 2) {
      const dx = (pts.xy[k] as number) - camera.cx;
      const dy = (pts.xy[k + 1] as number) - camera.cy;
      const x = ox + v.ux * dx + v.uy * dy;
      const y = oy - (v.vx * dx + v.vy * dy);
      if (!opaque) g.beginPath();
      g.moveTo(x + r, y);
      g.arc(x, y, r, 0, TAU);
      if (!opaque) g.fill();
    }
    if (opaque) g.fill();
  }
}
