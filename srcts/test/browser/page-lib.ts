// Runs inside the browser page: the render module plus a few helpers that
// make a canvas and read one pixel back.
import { createRenderer, toPanelPixel, viewMatrix } from "@cnx/render";
import type { Bounds, PanelSpec, Renderer, RendererOptions, SpaceInput } from "@cnx/render";

export * from "@cnx/render";

export function mount(width: number, height: number, options?: RendererOptions): Renderer {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(canvas);
  const r = createRenderer(canvas, options);
  r.resize(width, height, 1);
  return r;
}

export type Px = [number, number, number, number];

export function pixel(r: Renderer, x: number, y: number): Px {
  const d = r.snapshot({ x, y, width: 1, height: 1 });
  return [d[0] as number, d[1] as number, d[2] as number, d[3] as number];
}

/** The canvas pixel (CSS) where data point (x, y) is drawn in `spec`. */
export function where(spec: PanelSpec, space: Pick<SpaceInput, "bounds" | "yDown">, x: number, y: number): [number, number] {
  const view = viewMatrix(spec.camera, space.bounds as Bounds, spec.rect, space.yDown);
  const [px, py] = toPanelPixel(view, spec.rect, x, y);
  return [Math.floor(spec.rect.x + px), Math.floor(spec.rect.y + py)];
}
