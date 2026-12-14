// Runs inside the browser page: the render module plus a few helpers that
// make a canvas and read one pixel back.
import { createCanvas2dRenderer, createRenderer } from "@cnx/render";
import type { Canvas2dOptions, PanelSpec, Renderer, RendererOptions, SpaceInput } from "@cnx/render";
import { dataToPanel, project3, sphereOf } from "@cnx/state";
import type { Sphere } from "@cnx/state";

export * from "@cnx/render";
export * from "./scenes";
export * from "./tile-readback";
export * from "./tile-panels";
export * from "./tile-scene";
export * from "./tile-order";
export * from "../helpers/tile-fixture";
export { sphereOf };

export function mount(width: number, height: number, options?: RendererOptions): Renderer {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(canvas);
  const r = createRenderer(canvas, options);
  r.resize(width, height, 1);
  return r;
}

/** A renderer that draws on a 2D canvas, whatever the browser can do (the one `mount` gives when it cannot make WebGL2). */
export function mount2d(width: number, height: number, options?: Canvas2dOptions): Renderer {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:${height}px`;
  document.body.append(canvas);
  const r = createCanvas2dRenderer(canvas, options);
  r.resize(width, height, 1);
  return r;
}

export type Px = [number, number, number, number];

export function pixel(r: Renderer, x: number, y: number): Px {
  const d = r.snapshot({ x, y, width: 1, height: 1 });
  return [d[0] as number, d[1] as number, d[2] as number, d[3] as number];
}

/** The canvas pixel (CSS) where data point (x, y, z) is drawn in `spec`, by the CPU projection. */
export function where(
  spec: PanelSpec,
  space: Pick<SpaceInput, "bounds" | "yDown"> & { sphere?: Sphere },
  x: number,
  y: number,
  z = 0,
): [number, number] {
  const size = { width: spec.rect.width, height: spec.rect.height };
  const [px, py] =
    spec.camera.kind === "3d"
      ? ((p) => [p.px, p.py] as [number, number])(project3(spec.camera, space.sphere as Sphere, size, x, y, z))
      : dataToPanel(spec.camera, space.bounds, size, space.yDown, x, y);
  return [Math.floor(spec.rect.x + px), Math.floor(spec.rect.y + py)];
}
