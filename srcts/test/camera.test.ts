// W-08: the cameras are pure functions; a drag moves the picture by the drag,
// a wheel turn keeps the point under the pointer, and a camera is plain JSON.
import { describe, expect, it } from "vitest";
import {
  dataToPanel,
  defaultCamera3dFor,
  fitCamera,
  initialState,
  newPanel,
  orbit,
  pan3,
  panBy,
  panelToData,
  PITCH_LIMIT,
  project3,
  projectAll,
  restoreState,
  rotateBy,
  serializeState,
  setCamera,
  sphereOf,
  zoomAt,
  zoomAt3,
  ZOOM_MAX,
  ZOOM_MIN,
} from "@cnx/state";
import type { Camera2D, Camera3D, ViewState } from "@cnx/state";

const bounds = [[-10, 30], [5, 25]] as const;
const size = { width: 400, height: 300 };
const cams: Camera2D[] = [
  fitCamera(bounds),
  { kind: "2d", cx: 3, cy: 11, zoom: 2.5, rotation_degrees: 37, flip_x: false, flip_y: false },
  { kind: "2d", cx: -4, cy: 20, zoom: 0.7, rotation_degrees: 200, flip_x: true, flip_y: true },
  { kind: "2d", cx: 0, cy: 0, zoom: 9, rotation_degrees: 90, flip_x: true, flip_y: false },
];
const close = (a: number, b: number, tol = 1e-6) => expect(Math.abs(a - b)).toBeLessThan(tol);

describe("2D camera", () => {
  it("shows the whole of the bounds with the margin at zoom 1", () => {
    const c = fitCamera(bounds);
    const [x0, y0] = dataToPanel(c, bounds, size, false, -10, 25);
    const [x1, y1] = dataToPanel(c, bounds, size, false, 30, 5);
    // the wide side fills the panel but for the margin
    close(x0, 20);
    close(x1, 380);
    expect(y0).toBeLessThan(y1);
    close((y0 + y1) / 2, 150);
  });

  it("puts a y-down space the other way up", () => {
    const c = fitCamera(bounds);
    const up = dataToPanel(c, bounds, size, false, 0, 24)[1];
    const down = dataToPanel(c, bounds, size, true, 0, 24)[1];
    expect(up).toBeLessThan(150);
    expect(down).toBeGreaterThan(150);
  });

  it("maps a panel pixel back to the data point for every rotation and flip", () => {
    for (const c of cams) {
      for (const yDown of [false, true]) {
        const [px, py] = dataToPanel(c, bounds, size, yDown, 7.5, 13.25);
        const [x, y] = panelToData(c, bounds, size, yDown, px, py);
        close(x, 7.5);
        close(y, 13.25);
      }
    }
  });

  it("zooms about the pointer: the point under it stays under it", () => {
    for (const c of cams) {
      for (const [px, py] of [[10, 20], [200, 150], [390, 280]] as const) {
        const before = panelToData(c, bounds, size, true, px, py);
        for (const f of [1.25, 0.5, 3]) {
          const z = zoomAt(c, bounds, size, true, px, py, f);
          const after = panelToData(z, bounds, size, true, px, py);
          close(after[0], before[0], 1e-6 * Math.max(1, Math.abs(before[0])));
          close(after[1], before[1], 1e-6 * Math.max(1, Math.abs(before[1])));
        }
      }
    }
    const z = zoomAt(cams[0] as Camera2D, bounds, size, false, 100, 100, 2);
    close(z.zoom, 2);
  });

  it("limits the zoom both ways", () => {
    let c = cams[0] as Camera2D;
    for (let i = 0; i < 100; i++) c = zoomAt(c, bounds, size, false, 5, 5, 4);
    expect(c.zoom).toBe(ZOOM_MAX);
    for (let i = 0; i < 100; i++) c = zoomAt(c, bounds, size, false, 5, 5, 0.25);
    expect(c.zoom).toBe(ZOOM_MIN);
  });

  it("moves the picture by exactly the drag", () => {
    for (const c of cams) {
      const [x0, y0] = dataToPanel(c, bounds, size, false, 2, 9);
      const p = panBy(c, bounds, size, false, 30, -12);
      const [x1, y1] = dataToPanel(p, bounds, size, false, 2, 9);
      close(x1 - x0, 30);
      close(y1 - y0, -12);
    }
  });

  it("turns by degrees and keeps the angle in [0, 360)", () => {
    const c = rotateBy(rotateBy(cams[1] as Camera2D, 400), -500);
    expect(c.rotation_degrees).toBeGreaterThanOrEqual(0);
    expect(c.rotation_degrees).toBeLessThan(360);
    close(c.rotation_degrees, (37 + 400 - 500 + 720) % 360);
  });

  it("projects every point the same as one point", () => {
    const xy = new Float32Array([1, 2, -3, 20, 8, 8]);
    const c = cams[2] as Camera2D;
    const all = projectAll(c, size, xy, null, bounds, null, true);
    for (let i = 0; i < 3; i++) {
      const [px, py] = dataToPanel(c, bounds, size, true, xy[i * 2] as number, xy[i * 2 + 1] as number);
      close(all[i * 2] as number, px, 1e-3);
      close(all[i * 2 + 1] as number, py, 1e-3);
    }
  });
});

const xy3 = new Float32Array([0, 0, 10, 0, 0, 0, 10, 10, 0, 5, 5, 5]);
const z3 = new Float32Array([0, 0, 0, 10, 5, 5]);
const sphere = sphereOf(xy3, z3);
const cam3: Camera3D = { ...defaultCamera3dFor(sphere), yaw: 40, pitch: -25, zoom: 1.5 };

describe("3D camera", () => {
  it("fits the points in a ball and looks at its centre", () => {
    close(sphere.center[0], 5);
    close(sphere.center[2], 5);
    close(sphere.radius, Math.hypot(10, 10, 10) / 2);
    const p = project3(defaultCamera3dFor(sphere), sphere, size, 5, 5, 5);
    close(p.px, 200);
    close(p.py, 150);
    close(p.depth, 0);
  });

  it("turns the cloud: a point on the z axis moves right when it is turned a quarter to the left", () => {
    const front = project3({ ...defaultCamera3dFor(sphere), yaw: 0 }, sphere, size, 5, 5, 10);
    const side = project3({ ...defaultCamera3dFor(sphere), yaw: 90 }, sphere, size, 5, 5, 10);
    close(front.px, 200);
    expect(front.depth).toBeGreaterThan(0);
    expect(side.px).toBeGreaterThan(200);
    close(side.depth, 0, 1e-9);
  });

  it("orbits by the drag and stops at the poles", () => {
    const o = orbit(cam3, 20, 10);
    close(o.yaw, cam3.yaw + 10);
    close(o.pitch, cam3.pitch + 5);
    expect(orbit(cam3, 0, 1e6).pitch).toBe(PITCH_LIMIT);
    expect(orbit(cam3, 0, -1e6).pitch).toBe(-PITCH_LIMIT);
  });

  it("zooms about the pointer for the points of the screen plane through the target", () => {
    const [px, py] = [260, 110];
    const z = zoomAt3(cam3, sphere, size, px, py, 2);
    expect(z.zoom).toBeCloseTo(3);
    // a point that was under the pointer: target moved by the view offset (u, v, 0)
    const s0 = (Math.min(size.width, size.height) * 0.9 * cam3.zoom) / (2 * sphere.radius);
    const r = rowsOf(cam3);
    const d = [r[0]! * ((px - 200) / s0) + r[3]! * ((150 - py) / s0), r[1]! * ((px - 200) / s0) + r[4]! * ((150 - py) / s0), r[2]! * ((px - 200) / s0) + r[5]! * ((150 - py) / s0)];
    const P = [cam3.target[0] + d[0]!, cam3.target[1] + d[1]!, cam3.target[2] + d[2]!] as const;
    const before = project3(cam3, sphere, size, ...P);
    const after = project3(z, sphere, size, ...P);
    close(before.px, px, 1e-6);
    close(before.py, py, 1e-6);
    close(after.px, px, 1e-6);
    close(after.py, py, 1e-6);
  });

  it("moves the cloud by exactly the drag", () => {
    const P = [3, 7, 2] as const;
    const a = project3(cam3, sphere, size, ...P);
    const moved = pan3(cam3, sphere, size, 25, -15);
    const b = project3(moved, sphere, size, ...P);
    close(b.px - a.px, 25, 1e-6);
    close(b.py - a.py, -15, 1e-6);
  });

  it("projects every point the same as one point", () => {
    const all = projectAll(cam3, size, xy3, z3, bounds, sphere, false);
    for (let i = 0; i < 6; i++) {
      const p = project3(cam3, sphere, size, xy3[i * 2] as number, xy3[i * 2 + 1] as number, z3[i] as number);
      close(all[i * 2] as number, p.px, 1e-3);
      close(all[i * 2 + 1] as number, p.py, 1e-3);
    }
  });
});

// the three rows of the rotation, to find the data offset of a view offset in the test above
function rowsOf(c: Camera3D): number[] {
  const cy = Math.cos((c.yaw * Math.PI) / 180);
  const sy = Math.sin((c.yaw * Math.PI) / 180);
  const cx = Math.cos((c.pitch * Math.PI) / 180);
  const sx = Math.sin((c.pitch * Math.PI) / 180);
  return [cy, 0, sy, sx * sy, cx, -sx * cy];
}

describe("camera state", () => {
  it("is plain JSON: it survives serialize and restore, 2D and 3D", () => {
    let s: ViewState = initialState("abc", "scatter", [newPanel({ kind: "projection", id: "umap" }), newPanel({ kind: "projection", id: "u3" })]);
    s = setCamera(s, 0, cams[2] as Camera2D);
    s = setCamera(s, 1, cam3);
    const back = restoreState(serializeState(s));
    expect(back.panels[0]?.camera).toEqual(cams[2]);
    expect(back.panels[1]?.camera).toEqual(cam3);
  });
});
