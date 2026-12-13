// Moving and zooming the camera of the panel under the pointer (LNK-044, PRJ-131). The camera of a space is one for
// all the panels of it (the panels of a gene panel colouring look at the same place).
import { orbit, pan3, panBy, setCamera, sphereOf, zoomAt, zoomAt3 } from "@cnx/state";
import type { Camera, SpaceRef } from "@cnx/state";
import type { LinkedSession } from "./session";
import { homeCamera } from "./space";

function move(me: LinkedSession, ref: SpaceRef, camera: Camera): void {
  const i = me.index(ref);
  if (i < 0) return;
  me.state.value = setCamera(me.state.value, i, camera);
  me.redraw();
}

export function panPixels(me: LinkedSession, ref: SpaceRef, dx: number, dy: number): void {
  const cam = me.cameraOf(ref);
  const sp = me.spaceOf(ref);
  if (cam === undefined || sp === undefined) return;
  if (cam.kind === "2d") move(me, ref, panBy(cam, sp.data.bounds, me.sizeOf(ref), sp.yDown, dx, dy));
  else if (sp.z !== null) move(me, ref, pan3(cam, sphereOf(sp.data.xy, sp.z), me.sizeOf(ref), dx, dy));
}

export function rotatePixels(me: LinkedSession, ref: SpaceRef, dx: number, dy: number): void {
  const cam = me.cameraOf(ref);
  if (cam !== undefined && cam.kind === "3d") move(me, ref, orbit(cam, dx, dy));
}

export function zoom(me: LinkedSession, ref: SpaceRef, factor: number, px?: number, py?: number): void {
  const cam = me.cameraOf(ref);
  const sp = me.spaceOf(ref);
  if (cam === undefined || sp === undefined) return;
  const size = me.sizeOf(ref);
  const x = px ?? size.width / 2;
  const y = py ?? size.height / 2;
  if (cam.kind === "2d") move(me, ref, zoomAt(cam, sp.data.bounds, size, sp.yDown, x, y, factor));
  else if (sp.z !== null) move(me, ref, zoomAt3(cam, sphereOf(sp.data.xy, sp.z), size, x, y, factor));
}

export function resetView(me: LinkedSession, ref: SpaceRef): void {
  const sp = me.spaceOf(ref);
  if (sp !== undefined) move(me, ref, homeCamera(sp));
}
