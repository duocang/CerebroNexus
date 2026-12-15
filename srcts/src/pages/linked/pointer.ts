// What the pointer does on the panels of the Linked views page: lasso and box select cells (not coordinates, so every
// panel shows the same cells at once), hovering shows the card of a cell and marks it in the other panels (LNK-033), a
// click keeps the card, and a click on a Trekker nucleus asks for its neighbourhood (LNK-061).
import { outlineRows } from "./outlineRows";
import { SUPERSEDED } from "@cnx/interact";
import type { Box } from "@cnx/interact";
import type { Camera, SpaceRef } from "@cnx/state";
import type { PickerPort, Size } from "../projection/session";
import type { LinkedSession } from "./session";
import { panelKey, spaceOfPanel } from "./space";

/** How far from a point a pointer still means that point, in pixels. */
const HOVER_RADIUS = 8;

/** Where a pick can be made: the panel is big, flat, and its coordinates are here (CT-06); `null` when it cannot. */
function pickContext(me: LinkedSession, ref: SpaceRef): { picker: PickerPort; key: string; view: { camera: Camera; size: Size } } | null {
  const cam = me.cameraOf(ref);
  const box = me.boxOf(ref);
  const sp = me.spaceOf(ref);
  if (me.picker === null || cam === undefined || cam.kind !== "2d" || box === undefined || box.thumb || sp === undefined || me.status.value !== "ready") return null;
  return { picker: me.picker, key: me.split.key(sp, ref), view: { camera: cam, size: { width: box.rect.width, height: box.rect.height } } };
}

export async function lasso(me: LinkedSession, ref: SpaceRef, polygon: Float32Array): Promise<void> {
  const at = pickContext(me, ref);
  if (at !== null) me.take(await at.picker.lasso(at.key, at.view, polygon), ref);
}

export async function box(me: LinkedSession, ref: SpaceRef, rect: Box): Promise<void> {
  const at = pickContext(me, ref);
  if (at !== null) me.take(await at.picker.box(at.key, at.view, rect), ref);
}

async function cellAt(me: LinkedSession, ref: SpaceRef, x: number, y: number): Promise<number> {
  const at = pickContext(me, ref);
  if (at === null || at.picker.hover === undefined) return -1;
  const sec = me.spaceOf(ref)?.data;
  if (sec?.boundaries && at.view.camera.kind === "2d") {
    const shown = outlineRows(me, ref);
    if (shown) {
      const view = { camera: at.view.camera, size: at.view.size, bounds: sec.bounds, yDown: sec.yDown ?? true };
      const hit = me.outlines.hit({ sec, view, shown }, x, y);
      if (hit >= 0) return hit;
    }
  }
  const row = await at.picker.hover(at.key, at.view, x, y, HOVER_RADIUS);
  return row === SUPERSEDED ? Number.NaN : row;
}

/** The pointer moved over the canvas: the card of the cell under it, and the cell marked in the other panels (LNK-033). */
export async function hoverAt(me: LinkedSession, x: number, y: number): Promise<void> {
  const p = me.panelAt(x, y);
  me.tiles.pointer(p === null || p.thumb ? null : panelKey(p.ref), p?.x ?? 0, p?.y ?? 0);
  if (p === null || p.thumb) return;
  me.cardSpace = me.spaceOf(p.ref) ?? null;
  const row = await cellAt(me, p.ref, p.x, p.y);
  if (Number.isNaN(row)) return;
  const b = me.boxOf(p.ref);
  me.panelUnderPointer = p.ref;
  // the marker does not depend on the tooltips: they can be off while the cell is still marked in the other panels (LNK-C-06)
  if (me.crossHighlight.value && me.hovered.value !== row) {
    me.hovered.value = row;
    me.redraw();
  }
  if (me.tooltips.value && b !== undefined) await me.card.hover(row, b.rect.x + p.x, b.rect.y + p.y);
}

export function leave(me: LinkedSession): void {
  me.card.leave();
  me.tiles.pointer(null, 0, 0);
  me.panelUnderPointer = null;
  if (me.hovered.value !== -1) {
    me.hovered.value = -1;
    me.redraw();
  }
}

/** A click on a small panel enlarges it; on a cell it selects the cell and keeps its card; on nothing it closes the card. */
export async function clickAt(me: LinkedSession, x: number, y: number): Promise<void> {
  const p = me.panelAt(x, y);
  if (p === null) return;
  if (p.thumb) return me.enlarge(p.ref);
  me.focus.value = p.ref.kind === "section" ? p.ref.id : me.focus.value;
  me.cardSpace = me.spaceOf(p.ref) ?? null;
  const row = await cellAt(me, p.ref, p.x, p.y);
  if (Number.isNaN(row)) return;
  const b = me.boxOf(p.ref);
  if (p.ref.kind === "trekker") {
    // a nucleus that is clicked is asked about, not selected: its neighbourhood is shown until a selection is made
    me.trekker.pick.value = row < 0 ? null : row;
    me.push();
    void me.insights.show(row < 0 ? null : row);
    if (row < 0) me.card.close();
    else if (b !== undefined) await me.card.pin(row, b.rect.x + p.x, b.rect.y + p.y);
    return;
  }
  if (row < 0) {
    me.card.close();
    return;
  }
  const words = new Uint32Array(Math.ceil(me.n / 32));
  words[row >>> 5] = (1 << (row & 31)) >>> 0;
  me.take({ n: me.n, words }, spaceOfPanel(p.ref));
  if (b !== undefined) await me.card.pin(row, b.rect.x + p.x, b.rect.y + p.y);
}
