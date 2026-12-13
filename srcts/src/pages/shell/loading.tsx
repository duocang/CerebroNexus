// The card over the page while a data set opens (the old Viewer's "Loading
// dataset" card): the name, what it is doing and the time taken. The sidebar
// stays usable. The browser reads the files itself, so there is no percentage
// from R; the bar runs without an end until the manifest has come.
import type { VNode } from "preact";
import { useEffect, useState } from "preact/hooks";

export function DatasetLoading({ name }: { name: string }): VNode {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const timer = setInterval(() => setSeconds((Date.now() - start) / 1000), 100);
    return () => clearInterval(timer);
  }, [name]);
  return (
    <div class="cnx-dataset-loading" role="status" aria-live="polite">
      <div class="cnx-dataset-loading-card">
        <span class="cnx-kicker">Loading dataset</span>
        <strong>{name}</strong>
        <span class="cnx-dataset-loading-detail">Preparing dataset</span>
        <span class="cnx-progress" aria-hidden="true" />
        <span class="cnx-dataset-loading-time">{seconds.toFixed(1)} s</span>
      </div>
    </div>
  );
}
