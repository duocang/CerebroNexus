// Zooms every flat panel to the cells selected in it, and back (LNK-044).
import { dataToPanel, panelToData, setCamera, ZOOM_MAX, ZOOM_MIN } from "@cnx/state";
import type { Camera, Camera2D } from "@cnx/state";
import type { LinkedSession } from "./session";
import { panelKey } from "./space";

/** How far Focus zooms to a single nucleus, which has no extent of its own. */
const PICK_ZOOM = 4;

/** The cameras that show the selected cells of each panel (or the picked nucleus, when nothing is selected); `null` when no flat panel has one. */
export function focusCameras(me: LinkedSession): Map<number, Camera2D> | null {
  const sel = me.state.value.selection;
  const pick = me.trekker.pick.value;
  if (sel === null && pick === null) return null;
  const out = new Map<number, Camera2D>();
  me.state.value.panels.forEach((p, i) => {
    const sp = me.spaceOf(p.space);
    const cam = p.camera;
    if (sp === undefined || cam.kind !== "2d") return;
    const size = me.sizeOf(p.space);
    const fitted: Camera2D = { ...cam, zoom: 1 };
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let k = 0; k < sp.data.n; k++) {
      const r = sp.data.rows[k] as number;
      if (sel === null ? r !== pick : !(((sel.words[r >>> 5] as number) >>> (r & 31)) & 1)) continue;
      const [px, py] = dataToPanel(fitted, sp.data.bounds, size, sp.yDown, sp.data.xy[k * 2] as number, sp.data.xy[k * 2 + 1] as number);
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
    }
    if (x0 === Infinity) return;
    const [cx, cy] = panelToData(fitted, sp.data.bounds, size, sp.yDown, (x0 + x1) / 2, (y0 + y1) / 2);
    const fit = Math.min(size.width / Math.max(x1 - x0, 1e-9), size.height / Math.max(y1 - y0, 1e-9), sel === null ? PICK_ZOOM : Infinity) * 0.9;
    out.set(i, { ...cam, cx, cy, zoom: Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, fit)) });
  });
  return out.size === 0 ? null : out;
}

/** Zooms to the selection and keeps the cameras that were; again, back to them. */
export function focusSelection(me: LinkedSession): void {
  if (me.beforeFocus !== null) return unfocus(me);
  const to = focusCameras(me);
  if (to === null) return;
  const before = new Map<string, Camera>();
  let s = me.state.value;
  for (const [i, cam] of to) {
    const p = s.panels[i];
    if (p === undefined) continue;
    before.set(panelKey(p.space), p.camera);
    s = setCamera(s, i, cam);
  }
  me.beforeFocus = before;
  me.focused.value = true;
  me.state.value = s;
  me.redraw();
}

export function unfocus(me: LinkedSession): void {
  const before = me.beforeFocus;
  me.beforeFocus = null;
  me.focused.value = false;
  if (before === null) return;
  let s = me.state.value;
  s.panels.forEach((p, i) => {
    const cam = before.get(panelKey(p.space));
    if (cam !== undefined) s = setCamera(s, i, cam);
  });
  me.state.value = s;
  me.redraw();
}
