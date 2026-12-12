// What the charts need a canvas for (C-06): painting the points of a scatter
// chart, and turning the SVG picture of a chart into a PNG. The charts never
// touch a canvas themselves; the page hands them `chartHost`.
import { pngOf } from "./export";
import type { MakeCanvas } from "./export";

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Canvas = HTMLCanvasElement | OffscreenCanvas;

const defaultMake: MakeCanvas = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};

/** Loads a picture from its address; the default is an `Image`. */
export type LoadImage = (url: string) => Promise<CanvasImageSource>;

const defaultLoad: LoadImage = (url) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("the picture could not be read back"));
    img.src = url;
  });

function contextOf(canvas: Canvas): Context {
  const g = canvas.getContext("2d") as Context | null;
  if (g === null) throw new Error("this browser cannot draw a picture");
  return g;
}

/** Runs `paint` on the 2d context of an element that is on the page. */
export function paintCanvas(canvas: HTMLCanvasElement, paint: (g: CanvasRenderingContext2D) => void): void {
  paint(contextOf(canvas) as CanvasRenderingContext2D);
}

/** A picture of `width` x `height` CSS pixels painted at `ratio` device pixels per CSS pixel, as a `data:image/png` address. */
export function pointsImage(width: number, height: number, ratio: number, paint: (g: CanvasRenderingContext2D) => void, make: MakeCanvas = defaultMake): string {
  const canvas = make(Math.ceil(width * ratio), Math.ceil(height * ratio));
  paint(contextOf(canvas) as CanvasRenderingContext2D);
  if ("toDataURL" in canvas) return canvas.toDataURL("image/png");
  throw new Error("this canvas cannot be written as an address");
}

/** The PNG of an SVG picture of `width` x `height` CSS pixels, `ratio` pixels per CSS pixel. */
export async function svgToPng(svg: string, width: number, height: number, ratio: number, load: LoadImage = defaultLoad, make: MakeCanvas = defaultMake): Promise<Blob> {
  const image = await load(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const canvas = make(Math.ceil(width * ratio), Math.ceil(height * ratio));
  const g = contextOf(canvas);
  g.scale(ratio, ratio);
  g.drawImage(image, 0, 0, width, height);
  return pngOf(canvas);
}

/** What `ChartHost` of the charts module asks for. */
export const chartHost = {
  paintCanvas,
  pointsImage: (width: number, height: number, ratio: number, paint: (g: CanvasRenderingContext2D) => void): string => pointsImage(width, height, ratio, paint),
  svgToPng: (svg: string, width: number, height: number, ratio: number): Promise<Blob> => svgToPng(svg, width, height, ratio),
};
