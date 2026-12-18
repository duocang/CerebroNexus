// Which drawing code the pages ask for (the Preferences' GPU acceleration switch) and whether this browser has a GPU
// at all. `createRenderer` reads the first when a page does not say; a page that is open keeps the renderer it has,
// so the shell draws the page again after the switch is turned.
import { signal } from "@preact/signals";
import { rendererName, SOFTWARE_RENDERER } from "./gl";

let flat = false;
const capability = signal<boolean | null>(null);

/** A real renderer can answer without creating another context just for the settings. */
export function recordGpuCapability(hardware: boolean): void {
  if (capability.peek() === null) capability.value = hardware;
}

/** On: draw everything on a 2D canvas, as a browser without WebGL2 does. */
export function setCanvas2dOnly(on: boolean): void {
  flat = on;
}

export function canvas2dOnly(): boolean {
  return flat;
}

/** Whether a WebGL2 context on a real GPU can be made here (not a software one); asked once. */
export function gpuAvailable(probe = true): boolean | null {
  const known = capability.value;
  if (known !== null || !probe) return known;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    // A software implementation may honour a WebGL2 request even with the caveat flag.
    // Use the very same device classification that sets the panel cap.
    try {
      recordGpuCapability(gl !== null && !SOFTWARE_RENDERER.test(rendererName(gl)));
    } finally {
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    }
  } catch {
    recordGpuCapability(false);
  }
  return capability.value;
}
