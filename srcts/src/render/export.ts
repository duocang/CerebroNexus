// A picture of a panel for a file (PRJ-133): the drawn points with the legend
// and the extent of the data written on them, the size of the panel in device
// pixels. The text and the colours come from the caller (the page takes them
// from the theme), this module only draws.

export interface ExportLegend {
  title: string;
  items: ReadonlyArray<{ label: string; color: string; count: number; hidden: boolean }>;
}

export interface ExportStyle {
  /** Fills the picture under the points: the panel's own background. */
  background: string;
  text: string;
  muted: string;
  /** The box of the legend: fill and edge. */
  float: string;
  border: string;
  font: string;
}

/** A name written on the picture, at a place of the panel in CSS pixels. */
export interface ExportLabel {
  text: string;
  x: number;
  y: number;
  /** Font size in CSS pixels. */
  size: number;
}

/** What a panel is called, written at its top left, and the colour scale of its values (the Gene expression page's panels). */
export interface ExportKey {
  /** Where the panel is in the picture, in CSS pixels. */
  x: number;
  y: number;
  label: string;
  /** The ends of the scale as they are written, and the colours between them; `null` for a panel with no scale. */
  scale: { min: string; max: string; ramp: readonly string[] } | null;
}

export interface ExportSpec {
  legend: ExportLegend | null;
  /** The name and the colour scale of every panel. */
  keys?: ReadonlyArray<ExportKey>;
  /** Names written over the points (the group names of the Spatial page). */
  labels?: ReadonlyArray<ExportLabel>;
  /** A line at the bottom left: what the axes are and the extent of the data. */
  note: string | null;
  style: ExportStyle;
  /** Device pixels per CSS pixel of the panel. */
  scale: number;
}

/** A canvas to draw on, of this size. */
export type MakeCanvas = (width: number, height: number) => HTMLCanvasElement | OffscreenCanvas;

const DOT = 5;
const PAD = 8;
const SMALL = 12;
const GAP = 6;
const DIM = 0.35;
const BAR_WIDTH = 80;
const BAR_HEIGHT = 8;

const defaultMake: MakeCanvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/** What the legend of the picture draws: the rows that fit, and how many were left out. */
export function legendRows(items: ExportLegend["items"], room: number, rowHeight: number): { shown: ExportLegend["items"]; more: number } {
  const fit = Math.max(0, Math.floor(room / rowHeight));
  if (items.length <= fit) return { shown: items, more: 0 };
  const keep = Math.max(0, fit - 1);
  return { shown: items.slice(0, keep), more: items.length - keep };
}

/** The part of `source` that is `w` x `h` device pixels at (`x`, `y`): one panel of a canvas that holds several. */
export function cropImage(source: HTMLCanvasElement | OffscreenCanvas, x: number, y: number, w: number, h: number, make: MakeCanvas = defaultMake): HTMLCanvasElement | OffscreenCanvas {
  const out = make(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const g = out.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (g === null) throw new Error("this browser cannot draw a picture");
  g.drawImage(source, Math.round(x), Math.round(y), Math.round(w), Math.round(h), 0, 0, out.width, out.height);
  return out;
}

/** The picture: `source` (the points) on the background, then the legend and the note. Same size as `source`. */
export function composeImage(source: HTMLCanvasElement | OffscreenCanvas, spec: ExportSpec, make: MakeCanvas = defaultMake): HTMLCanvasElement | OffscreenCanvas {
  const W = source.width;
  const H = source.height;
  const out = make(W, H);
  const g = out.getContext("2d") as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (g === null) throw new Error("this browser cannot draw a picture");
  const s = spec.scale;
  g.fillStyle = spec.style.background;
  g.fillRect(0, 0, W, H);
  g.drawImage(source, 0, 0);
  const font = (px: number, bold = false) => `${bold ? "bold " : ""}${px * s}px ${spec.style.font}`;
  g.textBaseline = "middle";

  if (spec.labels !== undefined && spec.labels.length > 0) {
    g.textAlign = "center";
    g.lineJoin = "round";
    for (const l of spec.labels) {
      g.font = `600 ${l.size * s}px ${spec.style.font}`;
      g.lineWidth = 3 * s;
      g.strokeStyle = spec.style.background;
      g.strokeText(l.text, l.x * s, l.y * s);
      g.fillStyle = spec.style.text;
      g.fillText(l.text, l.x * s, l.y * s);
    }
  }

  if (spec.legend !== null && spec.legend.items.length > 0) {
    const row = SMALL * 1.5 * s;
    const head = row;
    const { shown, more } = legendRows(spec.legend.items, H - 4 * PAD * s - head, row);
    const lines = shown.length + (more > 0 ? 1 : 0);
    g.font = font(SMALL, true);
    let width = g.measureText(spec.legend.title).width;
    g.font = font(SMALL);
    for (const it of shown) width = Math.max(width, 2 * DOT * s + GAP * s + g.measureText(it.label).width + GAP * 2 * s + g.measureText(it.count.toLocaleString("en-US")).width);
    const w = width + 2 * PAD * s;
    const h = head + lines * row + PAD * s;
    const x0 = W - w - PAD * s;
    const y0 = PAD * s;
    g.fillStyle = spec.style.float;
    g.fillRect(x0, y0, w, h);
    g.strokeStyle = spec.style.border;
    g.lineWidth = s;
    g.strokeRect(x0, y0, w, h);
    g.fillStyle = spec.style.text;
    g.textAlign = "left";
    g.font = font(SMALL, true);
    g.fillText(spec.legend.title, x0 + PAD * s, y0 + head / 2);
    g.font = font(SMALL);
    shown.forEach((it, i) => {
      const y = y0 + head + i * row + row / 2;
      g.globalAlpha = it.hidden ? DIM : 1;
      g.fillStyle = it.color;
      g.beginPath();
      g.arc(x0 + PAD * s + DOT * s, y, DOT * s, 0, 2 * Math.PI);
      g.fill();
      g.fillStyle = spec.style.text;
      g.textAlign = "left";
      g.fillText(it.label, x0 + PAD * s + 2 * DOT * s + GAP * s, y);
      g.fillStyle = spec.style.muted;
      g.textAlign = "right";
      g.fillText(it.count.toLocaleString("en-US"), x0 + w - PAD * s, y);
      g.globalAlpha = 1;
    });
    if (more > 0) {
      g.fillStyle = spec.style.muted;
      g.textAlign = "left";
      g.fillText(`… ${more.toLocaleString("en-US")} more`, x0 + PAD * s, y0 + head + shown.length * row + row / 2);
    }
  }
  for (const k of spec.keys ?? []) {
    const x = (k.x + PAD) * s;
    const y = (k.y + PAD) * s + (SMALL * 0.75 * s);
    g.textAlign = "left";
    g.font = font(SMALL, true);
    g.fillStyle = spec.style.text;
    g.fillText(k.label, x, y);
    if (k.scale === null) continue;
    let at = x + g.measureText(k.label).width + GAP * 2 * s;
    g.font = font(SMALL);
    g.fillStyle = spec.style.muted;
    g.fillText(k.scale.min, at, y);
    at += g.measureText(k.scale.min).width + GAP * s;
    const bar = BAR_WIDTH * s;
    const gradient = g.createLinearGradient(at, 0, at + bar, 0);
    k.scale.ramp.forEach((c, i, all) => gradient.addColorStop(all.length === 1 ? 0 : i / (all.length - 1), c));
    g.fillStyle = gradient;
    g.fillRect(at, y - (BAR_HEIGHT * s) / 2, bar, BAR_HEIGHT * s);
    at += bar + GAP * s;
    g.fillStyle = spec.style.muted;
    g.fillText(k.scale.max, at, y);
  }
  if (spec.note !== null && spec.note !== "") {
    g.font = font(SMALL);
    g.fillStyle = spec.style.muted;
    g.textAlign = "left";
    g.fillText(spec.note, PAD * s, H - PAD * s - (SMALL * s) / 2);
  }
  return out;
}

/** The PNG bytes of a canvas. */
export function pngOf(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob> {
  if ("convertToBlob" in canvas) return canvas.convertToBlob({ type: "image/png" });
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b === null ? reject(new Error("the picture could not be saved")) : resolve(b)), "image/png"));
}
