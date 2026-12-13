// What the `gpu` member of the probe says about a renderer (contracts CT-21).
import type { Capped } from "./canvas2d";
import type { Renderer } from "./renderer";

export interface GpuReport {
  /** Whether the drawing is done by a WebGL2 context. */
  webgl2: boolean;
  /** Whether it is done in software: the Canvas 2D renderer counts, and so does a WebGL2 context on the CPU. */
  software: boolean;
  backend: "webgl2" | "canvas2d";
  /** Panels that had to leave points out at their last frame (only the Canvas 2D renderer does). */
  capped: number;
}

/** A renderer without a `device` (a stand-in in a test) is a WebGL2 one on a GPU. */
export function gpuReport(renderer: { device?: Renderer["device"] | undefined; stats?: object | undefined }): GpuReport {
  const backend = renderer.device?.backend ?? "webgl2";
  const capped = (renderer.stats as { capped?: Capped } | undefined)?.capped;
  return { webgl2: backend === "webgl2", software: renderer.device?.software ?? false, backend, capped: capped === undefined ? 0 : Object.keys(capped).length };
}
