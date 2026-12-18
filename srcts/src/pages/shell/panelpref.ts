import { gpuAvailable } from "@cnx/render";
import type { Shell } from "./state";

/** Only software rendering caps the number of panels by default. */
export function offerAllPanels(shell: Shell, probe = true): boolean {
  return !shell.prefs.gpu.value || gpuAvailable(probe) === false;
}
