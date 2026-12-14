// Which drawing code the pages ask for (the Preferences' GPU acceleration switch) and whether this browser has a GPU
// at all. `createRenderer` reads the first when a page does not say; a page that is open keeps the renderer it has,
// so the shell draws the page again after the switch is turned.
let flat = false;
let probed: boolean | null = null;

/** On: draw everything on a 2D canvas, as a browser without WebGL2 does. */
export function setCanvas2dOnly(on: boolean): void {
  flat = on;
}

export function canvas2dOnly(): boolean {
  return flat;
}

/** Whether a WebGL2 context on a real GPU can be made here (not a software one); asked once. */
export function gpuAvailable(): boolean {
  if (probed !== null) return probed;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    probed = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    probed = false;
  }
  return probed;
}
