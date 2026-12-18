// Start the workers for the first two reads while the browser loads the
// Viewer module graph. The store takes ownership when it creates its pool.
import { browserWorker } from "../store/browser-worker";
import type { Boot } from "./shell/start";

const text = document.getElementById("cnx-boot")?.textContent;
if (text) {
  const boot = JSON.parse(text) as Boot;
  const count = navigator.hardwareConcurrency > 2 ? 2 : 1;
  const workers = Array.from({ length: count }, browserWorker);
  void import("./viewer").then(({ mountViewer }) => {
    mountViewer(boot, () => workers.shift() ?? browserWorker());
  }).catch((error: unknown) => {
    for (const worker of workers) worker.terminate();
    console.error(error);
  });
}
