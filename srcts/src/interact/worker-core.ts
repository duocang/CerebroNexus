// What runs in the picking worker: it keeps the points of the spaces it was
// given and answers lasso, box and hover questions about them.
import { projectAll, sphereOf } from "@cnx/state";
import type { Sphere } from "@cnx/state";
import type { FromPick, SpaceMessage, ToPick, ViewMessage } from "./messages";
import { boxBitmap, buildGrid, lassoBitmap, lassoGrid, nearest } from "./pick";
import type { Grid } from "./pick";

/** The part of a worker's global scope this file uses. */
export interface Port {
  postMessage(message: FromPick, transfer?: Transferable[]): void;
  onmessage: ((event: { data: ToPick }) => void) | null;
}

interface Held extends SpaceMessage {
  sphere: Sphere | null;
  skip: Uint8Array | null;
  screen: { key: string; value: Float32Array } | null;
  grid: { key: string; value: Grid } | null;
}

export function servePick(port: Port): void {
  const spaces = new Map<string, Held>();

  const screenOf = (h: Held, v: ViewMessage): Float32Array => {
    const key = JSON.stringify([v.camera, v.size]);
    if (h.screen === null || h.screen.key !== key) {
      h.screen = { key, value: projectAll(v.camera, v.size, h.xy, h.z, h.bounds, h.sphere, h.yDown) };
      h.grid = null;
    }
    return h.screen.value;
  };

  port.onmessage = (event) => {
    const m = event.data;
    if (m.t === "space") {
      spaces.set(m.id, { ...m, sphere: m.z === null ? null : sphereOf(m.xy, m.z), skip: null, screen: null, grid: null });
      return;
    }
    if (m.t === "drop") {
      spaces.delete(m.id);
      return;
    }
    const h = spaces.get(m.id);
    if (m.t === "skip") {
      if (h !== undefined) {
        h.skip = m.skip;
        h.grid = null;
      }
      return;
    }
    try {
      if (h === undefined) throw new Error(`space ${m.id} was not sent to the picking worker`);
      const screen = screenOf(h, m);
      const set = { screen, skip: h.skip, rows: h.rows, total: h.total };
      if (m.t === "lasso" || m.t === "box") {
        const r = m.t === "box" ? boxBitmap(set, m.box)
          : h.grid === null ? lassoBitmap(set, m.polygon)
          : lassoGrid(set, m.polygon, h.grid.value, m.size.width, m.size.height);
        port.postMessage({ t: "bitmap", rid: m.rid, words: r.words, count: r.count }, [r.words.buffer]);
        return;
      }
      const cell = Math.max(4, m.radius);
      const key = `${h.screen?.key ?? ""}|${cell}`;
      if (h.grid === null || h.grid.key !== key) {
        h.grid = { key, value: buildGrid(screen, h.skip, m.size.width, m.size.height, cell) };
      }
      const p = nearest(h.grid.value, screen, m.x, m.y, Math.min(m.radius, cell));
      port.postMessage({ t: "hit", rid: m.rid, row: p < 0 ? -1 : h.rows === null ? p : (h.rows[p] as number) });
    } catch (e) {
      port.postMessage({ t: "error", rid: m.rid, message: e instanceof Error ? e.message : String(e) });
    }
  };
}
