// VIV-15 (VIV-205): where the divider of the split view is on the screen, whether the pointer is on it, and where a drag
// puts it. The line is checked against the renderer's own number (`splitEdge`), so that the white line over the panel and
// the cut of the channels are at the same pixel, in views that are zoomed, turned and flipped.
import { describe, expect, it } from "vitest";
import { onSplit, SPLIT_GRIP, SPLIT_KNOB_EDGE, splitFromPointer, splitLine, splitPixel } from "@cnx/derive";
import type { PicturePlace } from "@cnx/derive";
import { viewMatrix } from "@cnx/render";
import type { TileLayer } from "@cnx/render";
import { SPLIT_MAX, SPLIT_MIN } from "@cnx/state";
import type { Camera2D } from "@cnx/state";
import { splitEdge } from "../src/render/tilesplit";

const BOUNDS = [[0, 600], [0, 400]] as const;
const RECT = { width: 256, height: 192 };
const camera = (over: Partial<Camera2D> = {}): Camera2D => ({ kind: "2d", cx: 300, cy: 200, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false, ...over });
const place = (cam: Camera2D, matrix: PicturePlace["matrix"] = [1, 0, 0, 1, 0, 0]): PicturePlace => ({ matrix, width: 600, height: 400, camera: cam, bounds: BOUNDS, rect: RECT, yDown: true });

const VIEWS: [string, Camera2D, PicturePlace["matrix"]][] = [
  ["fitted", camera(), [1, 0, 0, 1, 0, 0]],
  ["zoomed and panned", camera({ cx: 180, cy: 90, zoom: 3.5 }), [1, 0, 0, 1, 0, 0]],
  ["turned 30 degrees", camera({ rotation_degrees: 30, zoom: 1.6 }), [1, 0, 0, 1, 0, 0]],
  ["flipped in x", camera({ flip_x: true, cx: 350 }), [1, 0, 0, 1, 0, 0]],
  ["flipped in y and turned 200 degrees", camera({ flip_y: true, rotation_degrees: 200, zoom: 2 }), [1, 0, 0, 1, 0, 0]],
  ["with a picture that is scaled, sheared and moved", camera({ zoom: 1.3 }), [0.8, 0.1, 0.25, 0.9, 30, -12]],
];

describe("the line on the screen", () => {
  it("is in the middle of the panel for the middle of a fitted picture, and moves with the share", () => {
    const p = place(camera());
    expect(splitLine(p, 0.5).x).toBeCloseTo(128, 6);
    const k = Math.min(256 / 600, 192 / 400) * 0.9;
    expect(splitLine(p, 0.25).x).toBeCloseTo(128 - 0.25 * 600 * k, 6);
    expect(splitLine(p, 0.75).x).toBeCloseTo(128 + 0.25 * 600 * k, 6);
    expect(splitLine(p, 0.5).height).toBe(192);
  });

  it("is the line the renderer cuts at, in every view", () => {
    for (const [name, cam, matrix] of VIEWS) {
      for (const dpr of [1, 2]) {
        for (const share of [SPLIT_MIN, 0.2, 0.5, 0.83, SPLIT_MAX]) {
          const p = place(cam, matrix);
          const layer = { matrix, height: 400, split: { x: splitPixel(share, 600) } } as TileLayer;
          const view = viewMatrix(cam, BOUNDS, RECT, true);
          // the renderer's number is in device pixels from the panel's left (the panel starts at 0)
          const edge = splitEdge(layer, view.matrix, 0, RECT.width * dpr, false) as number;
          expect(splitLine(p, share).x, `${name}, dpr ${dpr}, share ${share}`).toBeCloseTo(edge / dpr, 3);
        }
      }
    }
  });

  it("keeps the knob inside the panel, where the line is the picture's middle row", () => {
    // the camera far below the picture (y goes down): the picture's middle is far above the panel
    const above = splitLine(place(camera({ cy: 2000 })), 0.5);
    expect(above.y).toBe(SPLIT_KNOB_EDGE);
    const below = splitLine(place(camera({ cy: -2000 })), 0.5);
    expect(below.y).toBe(192 - SPLIT_KNOB_EDGE);
    expect(splitLine(place(camera()), 0.5).y).toBeCloseTo(96, 6);
  });
});

describe("a pointer on the line", () => {
  it("takes hold of it within the grip, 9 pixels each side", () => {
    const line = splitLine(place(camera()), 0.5);
    expect(SPLIT_GRIP).toBe(9);
    expect(onSplit(line, line.x)).toBe(true);
    expect(onSplit(line, line.x + 9)).toBe(true);
    expect(onSplit(line, line.x - 9)).toBe(true);
    expect(onSplit(line, line.x + 9.5)).toBe(false);
    expect(onSplit(line, 0)).toBe(false);
  });
});

describe("a drag", () => {
  it("puts the line under the pointer: the share that the line at that pixel is at, in every view", () => {
    for (const [name, cam, matrix] of VIEWS) {
      const p = place(cam, matrix);
      for (const share of [0.1, 0.37, 0.5, 0.9]) {
        const x = splitLine(p, share).x;
        const back = splitFromPointer(p, x) as number;
        // a view that has the line off the panel still gives the share (a line past the edge is still a line)
        expect(back, `${name}, share ${share}`).toBeCloseTo(share, 9);
      }
    }
  });

  it("keeps the divider between 0.01 and 0.99 of the width, however far the pointer goes", () => {
    const p = place(camera());
    expect(splitFromPointer(p, -5000)).toBe(SPLIT_MIN);
    expect(splitFromPointer(p, 5000)).toBe(SPLIT_MAX);
  });

  it("follows the same picture place after the camera zooms: the same share is at a different pixel, and the same pixel at a different share", () => {
    const wide = place(camera());
    const near = place(camera({ zoom: 4, cx: 100, cy: 200 }));
    const x = splitLine(wide, 0.3).x;
    expect(splitLine(near, 0.3).x).not.toBeCloseTo(x, 0);
    expect(splitFromPointer(near, x)).not.toBeCloseTo(0.3, 2);
    expect(splitFromPointer(wide, x)).toBeCloseTo(0.3, 9);
  });

  it("has nowhere to go when the picture's middle row runs up and down the screen", () => {
    expect(splitFromPointer(place(camera({ rotation_degrees: 90 })), 100)).toBeNull();
    expect(splitFromPointer(place(camera({ rotation_degrees: 270 })), 100)).toBeNull();
    expect(splitFromPointer(place(camera({ rotation_degrees: 89 })), 100)).not.toBeNull();
  });
});

describe("the divider in the picture's pixels", () => {
  it("is the share of the width", () => {
    expect(splitPixel(0.5, 600)).toBe(300);
    expect(splitPixel(0.01, 4000)).toBe(40);
  });
});
