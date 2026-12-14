// VIV-15 (VIV-204): the overview: the whole picture in a small box, turned as the main panel is, with a frame for what the
// main panel shows; a click puts the main panel's centre at the place clicked. The numbers are checked against the
// camera's own functions (`dataToPanel`, `panelToData`) and, for the picture's own place, `pointerOnPicture`.
import { describe, expect, it } from "vitest";
import { OVERVIEW_BOX, OVERVIEW_BOX_NARROW, OVERVIEW_INSET, OVERVIEW_MIN, overviewFrame, overviewOf, overviewRect, overviewTarget, pictureInView, pointerOnPicture } from "@cnx/derive";
import type { PicturePlace } from "@cnx/derive";
import { dataToPanel, FIT_MARGIN, panelToData } from "@cnx/state";
import type { Camera2D } from "@cnx/state";

const BOUNDS = [[0, 600], [0, 400]] as const;
const RECT = { width: 256, height: 192 };
const camera = (over: Partial<Camera2D> = {}): Camera2D => ({ kind: "2d", cx: 300, cy: 200, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false, ...over });
const place = (cam: Camera2D, matrix: PicturePlace["matrix"] = [1, 0, 0, 1, 0, 0]): PicturePlace => ({ matrix, width: 600, height: 400, camera: cam, bounds: BOUNDS, rect: RECT, yDown: true });
const need = <T,>(x: T | null): T => {
  if (x === null) throw new Error("expected a value");
  return x;
};

/** Where a pixel `(x, y)` of the picture's level 0 is in a panel with this camera. */
const pixelIn = (p: PicturePlace, cam: Camera2D, rect: PicturePlace["rect"], x: number, y: number): [number, number] => {
  const [a, b, c, d, e, f] = p.matrix;
  return dataToPanel(cam, p.bounds, rect, p.yDown, a * x + c * y + e, b * x + d * y + f);
};

const VIEWS: [string, Camera2D, PicturePlace["matrix"]][] = [
  ["fitted", camera(), [1, 0, 0, 1, 0, 0]],
  ["zoomed in on the lower left", camera({ cx: 120, cy: 320, zoom: 5 }), [1, 0, 0, 1, 0, 0]],
  ["turned 30 degrees", camera({ rotation_degrees: 30, zoom: 3 }), [1, 0, 0, 1, 0, 0]],
  ["turned a quarter", camera({ rotation_degrees: 90, zoom: 2.5, cx: 250 }), [1, 0, 0, 1, 0, 0]],
  ["flipped in x", camera({ flip_x: true, zoom: 2, cx: 380 }), [1, 0, 0, 1, 0, 0]],
  ["flipped in y, turned 200 degrees", camera({ flip_y: true, rotation_degrees: 200, zoom: 4 }), [1, 0, 0, 1, 0, 0]],
  ["with a picture that is scaled, sheared and moved", camera({ zoom: 2.2, cx: 280 }), [0.8, 0.1, 0.25, 0.9, 30, -12]],
];

describe("the overview's box", () => {
  it("has the picture's long side as its long side (132), and the other follows the picture's shape", () => {
    const ov = need(overviewOf(place(camera())));
    expect(ov.rect).toEqual({ width: OVERVIEW_BOX, height: 88 });
    // turned a quarter the picture stands up
    const tall = need(overviewOf(place(camera({ rotation_degrees: 90 }))));
    expect(tall.rect.height).toBe(OVERVIEW_BOX);
    expect(tall.rect.width).toBe(88);
    expect(need(overviewOf(place(camera()), OVERVIEW_BOX_NARROW)).rect).toEqual({ width: 96, height: 64 });
  });

  it("is not made thinner than the minimum for a very long picture", () => {
    const p: PicturePlace = { ...place(camera()), width: 60000, height: 100 };
    expect(need(overviewOf(p)).rect).toEqual({ width: OVERVIEW_BOX, height: OVERVIEW_MIN });
  });

  it("has nothing for a picture that is flattened", () => {
    expect(overviewOf(place(camera(), [1, 0, 0, 0, 0, 0]))).toBeNull();
    expect(overviewOf({ ...place(camera()), width: 0 })).toBeNull();
  });

  it("sits in the lower right corner of the panel, 10 pixels in", () => {
    const ov = need(overviewOf(place(camera())));
    expect(overviewRect({ x: 40, y: 20, width: 256, height: 192 }, ov)).toEqual({ x: 40 + 256 - OVERVIEW_INSET - 132, y: 20 + 192 - OVERVIEW_INSET - 88, width: 132, height: 88 });
  });
});

describe("the picture in the overview", () => {
  it("is all of it, inside the box with the fit margin, in every view", () => {
    for (const [name, cam, matrix] of VIEWS) {
      const p = place(cam, matrix);
      const ov = need(overviewOf(p));
      const at = [[0, 0], [600, 0], [0, 400], [600, 400]].map(([x, y]) => pixelIn(p, ov.camera, ov.rect, x as number, y as number));
      const xs = at.map((a) => a[0]);
      const ys = at.map((a) => a[1]);
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      expect(left, name).toBeGreaterThanOrEqual(-1e-6);
      expect(right, name).toBeLessThanOrEqual(ov.rect.width + 1e-6);
      expect(top, name).toBeGreaterThanOrEqual(-1e-6);
      expect(bottom, name).toBeLessThanOrEqual(ov.rect.height + 1e-6);
      // centred, and the longer way takes the box less its margin
      expect((left + right) / 2, name).toBeCloseTo(ov.rect.width / 2, 6);
      expect((top + bottom) / 2, name).toBeCloseTo(ov.rect.height / 2, 6);
      const fill = Math.max((right - left) / ov.rect.width, (bottom - top) / ov.rect.height);
      expect(fill, name).toBeCloseTo(1 - 2 * FIT_MARGIN, 6);
    }
  });

  it("is turned the way it is in the main panel: from its middle each corner is the same way round", () => {
    for (const [name, cam, matrix] of VIEWS) {
      const p = place(cam, matrix);
      const ov = need(overviewOf(p));
      const middle = [300, 200];
      const m1 = pixelIn(p, cam, RECT, middle[0] as number, middle[1] as number);
      const m2 = pixelIn(p, ov.camera, ov.rect, middle[0] as number, middle[1] as number);
      for (const [x, y] of [[0, 0], [600, 0], [0, 400], [600, 400], [600, 200]] as const) {
        const a = pixelIn(p, cam, RECT, x, y);
        const b = pixelIn(p, ov.camera, ov.rect, x, y);
        const v1 = [a[0] - m1[0], a[1] - m1[1]];
        const v2 = [b[0] - m2[0], b[1] - m2[1]];
        const cross = (v1[0] as number) * (v2[1] as number) - (v1[1] as number) * (v2[0] as number);
        const dot = (v1[0] as number) * (v2[0] as number) + (v1[1] as number) * (v2[1] as number);
        const size = Math.hypot(v1[0] as number, v1[1] as number) * Math.hypot(v2[0] as number, v2[1] as number);
        expect(Math.abs(cross) / size, `${name} corner ${x},${y}`).toBeLessThan(1e-9);
        expect(dot, `${name} corner ${x},${y}`).toBeGreaterThan(0);
      }
    }
  });
});

describe("the frame", () => {
  it("is the main panel's shape, centred where the main panel's centre is on the picture", () => {
    for (const [name, cam, matrix] of VIEWS) {
      const p = place(cam, matrix);
      const ov = need(overviewOf(p));
      const frame = overviewFrame(p, ov);
      expect(frame).toHaveLength(4);
      // the sides of the main panel (a rectangle) stay square to each other, and keep the panel's proportions
      const side = (i: number, j: number): [number, number] => [(frame[j] as number[])[0] as number - (frame[i] as number[])[0]!, (frame[j] as number[])[1] as number - (frame[i] as number[])[1]!];
      const top = side(0, 1);
      const left = side(0, 3);
      expect((top[0] * left[0] + top[1] * left[1]) / (Math.hypot(...top) * Math.hypot(...left)), name).toBeCloseTo(0, 9);
      expect(Math.hypot(...top) / Math.hypot(...left), name).toBeCloseTo(RECT.width / RECT.height, 9);
      // the centre of the frame is the main panel's centre, seen in the overview
      const [x, y] = panelToData(cam, BOUNDS, RECT, true, RECT.width / 2, RECT.height / 2);
      const [cx, cy] = dataToPanel(ov.camera, BOUNDS, ov.rect, true, x, y);
      const mid = [0, 1, 2, 3].reduce((s, i) => [s[0]! + (frame[i] as number[])[0]! / 4, s[1]! + (frame[i] as number[])[1]! / 4], [0, 0]);
      expect(mid[0], name).toBeCloseTo(cx, 9);
      expect(mid[1], name).toBeCloseTo(cy, 9);
    }
  });

  it("shrinks as the main panel zooms in, in the proportion of the zoom", () => {
    const wide = need(overviewOf(place(camera({ zoom: 1 }))));
    const near = overviewFrame(place(camera({ zoom: 4 })), need(overviewOf(place(camera({ zoom: 4 })))));
    const far = overviewFrame(place(camera({ zoom: 1 })), wide);
    const width = (f: number[][]): number => Math.abs((f[1] as number[])[0]! - (f[0] as number[])[0]!);
    expect(width(far) / width(near)).toBeCloseTo(4, 9);
  });
});

describe("a click or a drag", () => {
  it("puts the main panel's centre at the place of the picture that was clicked, in every view", () => {
    for (const [name, cam, matrix] of VIEWS) {
      const p = place(cam, matrix);
      const ov = need(overviewOf(p));
      for (const [u, v] of [[0.1, 0.1], [0.5, 0.5], [0.9, 0.2], [0.15, 0.85], [0.7, 0.93]] as const) {
        const [px, py] = pixelIn(p, ov.camera, ov.rect, u * 600, v * 400);
        const moved = need(overviewTarget(p, ov, px, py));
        const there = need(pointerOnPicture({ ...p, camera: moved }, RECT.width / 2, RECT.height / 2));
        expect(there.u, `${name} ${u},${v}`).toBeCloseTo(u, 9);
        expect(there.v, `${name} ${u},${v}`).toBeCloseTo(v, 9);
        // only the centre moved
        expect({ ...moved, cx: 0, cy: 0 }).toEqual({ ...cam, cx: 0, cy: 0 });
      }
    }
  });

  it("a click at the lower left of the overview puts the view at the lower left of the picture", () => {
    const p = place(camera({ cx: 450, cy: 100, zoom: 4 }));
    const ov = need(overviewOf(p));
    // the picture's lower left corner (0, 400) is the lower left of the box; a few pixels in
    const [cornerX, cornerY] = pixelIn(p, ov.camera, ov.rect, 0, 400);
    const moved = need(overviewTarget(p, ov, cornerX + 3, cornerY - 3));
    const at = need(pointerOnPicture({ ...p, camera: moved }, RECT.width / 2, RECT.height / 2));
    expect(at.u).toBeLessThan(0.05);
    expect(at.v).toBeGreaterThan(0.95);
  });

  it("goes to the nearest place in the picture when the click is past it", () => {
    const p = place(camera({ zoom: 3 }));
    const ov = need(overviewOf(p));
    const moved = need(overviewTarget(p, ov, -50, ov.rect.height / 2));
    expect(moved.cx).toBeCloseTo(0, 9);
    expect(moved.cy).toBeCloseTo(200, 6);
    const corner = need(overviewTarget(p, ov, 5000, 5000));
    expect([corner.cx, corner.cy]).toEqual([600, 400]);
  });

  it("is refused when the picture's matrix cannot be undone", () => {
    const p = place(camera(), [1, 0, 0, 0, 0, 0]);
    const ov = need(overviewOf(place(camera())));
    expect(overviewTarget(p, ov, 10, 10)).toBeNull();
  });
});

describe("when the overview is needed", () => {
  it("is not while the whole picture is in the panel, and is as soon as part of it is out", () => {
    expect(pictureInView(place(camera()))).toBe(true);
    expect(pictureInView(place(camera({ zoom: 1.2 })))).toBe(false);
    expect(pictureInView(place(camera({ zoom: 0.5 })))).toBe(true);
    // fitted but pushed to one side so that a corner leaves
    expect(pictureInView(place(camera({ cx: 450 })))).toBe(false);
  });
});
