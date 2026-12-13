// Runs inside the browser page: small fixed scenes that both renderers draw, and the measures that say how far their
// pictures are from each other (FP-11).
import { dataToPanel, project3, sphereOf } from "@cnx/state";
import type { Camera3D } from "@cnx/state";
import type { PanelSpec, Renderer, SpaceInput } from "@cnx/render";

/** The canvas of every scene, and the panel on it (not at the origin, so that an offset is tested). */
export const CANVAS = { width: 140, height: 120 };
export const RECT = { x: 10, y: 10, width: 120, height: 100 };

export interface Scene {
  name: string;
  space: SpaceInput;
  spec: PanelSpec;
  flags?: Uint8Array;
  order?: Uint32Array;
  /** A picture to add under the id the spec's `image` names. */
  picture?: { id: string; width: number; height: number };
}

/** The same numbers on every run. */
function lcg(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const N = 48;
const BOUNDS: SpaceInput["bounds"] = [[0, 10], [0, 10]];

function cloud(n = N): { xy: Float32Array; z: Float32Array; rank: Uint32Array } {
  const rnd = lcg(7);
  const xy = new Float32Array(n * 2);
  const z = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    xy[i * 2] = 1 + 8 * rnd();
    xy[i * 2 + 1] = 1 + 8 * rnd();
    z[i] = 1 + 8 * rnd();
  }
  const rank = new Uint32Array(n);
  for (let i = 0; i < n; i++) rank[i] = i;
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = rank[i] as number;
    rank[i] = rank[j] as number;
    rank[j] = t;
  }
  return { xy, z, rank };
}

const camera2d = { kind: "2d" as const, cx: 5, cy: 5, zoom: 1, rotation_degrees: 0, flip_x: false, flip_y: false };

function basic(coloring: PanelSpec["coloring"], more: Partial<PanelSpec> = {}): PanelSpec {
  return { space: "s", rect: RECT, camera: camera2d, coloring, size: 9, opacity: 1, share: 1, background: "#ffffff", ...more };
}

/** A picture of 16 x 16 smooth colours (a gradient has no edge that the two filters would treat differently). */
export function gradientPicture(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 16;
  const g = c.getContext("2d") as CanvasRenderingContext2D;
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      g.fillStyle = `rgb(${x * 16},${y * 16},${255 - x * 8 - y * 8})`;
      g.fillRect(x, y, 1, 1);
    }
  }
  return c;
}

export function scenes(): Scene[] {
  const { xy, z, rank } = cloud();
  const space: SpaceInput = { xy, rank, bounds: BOUNDS, yDown: false };
  const codes = Uint8Array.from({ length: N }, (_, i) => i % 4);
  const colors = ["#e41a1c", "#377eb8", "#4daf4a", "#984ea3"];
  const values = Float32Array.from({ length: N }, (_, i) => (i % 11 === 0 ? NaN : (i * 7) % N) / N);
  const flags = Uint8Array.from({ length: N }, (_, i) => (i % 7 === 0 ? 1 : 0) | (i % 5 === 0 ? 2 : 0));
  const reversed = Uint32Array.from({ length: N }, (_, i) => N - 1 - i);
  const sphere = sphereOf(xy, z);
  const cam3: Camera3D = { kind: "3d", yaw: 35, pitch: 20, zoom: 1.2, target: [...sphere.center] };
  const ring = Uint32Array.from([0, 1, 1, 2, 2, 3, 3, 0]);
  const frame = new Float32Array([1, 1, 9, 1, 9, 9, 1, 9]);
  return [
    { name: "category", space, spec: basic({ kind: "cat", codes, colors }) },
    { name: "category, a level and flagged points hidden, the rest drawn in reverse, unselected dimmed", space, flags, order: reversed, spec: basic({ kind: "cat", codes, colors, hidden: [1] }, { dimUnselected: true }) },
    { name: "numbers on a ramp, some missing", space, spec: basic({ kind: "num", values, ramp: "viridis", min: 0.1, max: 0.9 }) },
    {
      name: "three genes",
      space,
      spec: basic({ kind: "rgb", values: [values, Float32Array.from(values).reverse(), Float32Array.from(values, (v) => v * 0.5)], max: [1, 1, 0.5] }),
    },
    { name: "a share of the points", space, spec: basic({ kind: "cat", codes, colors }, { share: 0.5 }) },
    { name: "half opacity, large points", space, spec: basic({ kind: "cat", codes, colors }, { opacity: 0.5, size: 20 }) },
    {
      name: "rotated, flipped, zoomed, off centre",
      space,
      spec: basic({ kind: "cat", codes, colors }, { camera: { ...camera2d, cx: 4, cy: 6, zoom: 1.5, rotation_degrees: 30, flip_x: true } }),
    },
    {
      name: "own sizes, moved half way to a second place",
      space: { ...space, sizes: Float32Array.from({ length: N }, (_, i) => 0.5 + (i % 4) * 0.5), xy2: Float32Array.from(xy, (v, k) => (k % 2 === 0 ? 10 - v : v)) },
      spec: basic({ kind: "cat", codes, colors }, { mix: 0.4 }),
    },
    { name: "3D", space: { ...space, z }, spec: basic({ kind: "cat", codes, colors }, { camera: cam3 }) },
    { name: "a grey border and a ring", space, spec: basic({ kind: "cat", codes, colors }, { border: true, size: 14, rim: { color: "#ff9900ff", width: 2 } }) },
    {
      name: "a section, y down",
      space: { ...space, yDown: true },
      spec: basic({ kind: "none", color: "#112233" }, { size: 6 }),
    },
    {
      name: "a picture placed by an affine matrix",
      space,
      picture: { id: "pic", width: 16, height: 16 },
      spec: basic({ kind: "none", color: "#000000" }, { opacity: 0, size: 1, image: { id: "pic", matrix: [0.3, 0.1, -0.1, 0.3, 2, 1], opacity: 0.8 } }),
    },
    {
      name: "lines, a polygon and points over the points",
      space,
      spec: basic(
        { kind: "cat", codes, colors },
        {
          size: 6,
          overlay: {
            lines: { xy: frame, segments: Uint32Array.from([0, 2, 1, 3]), color: "#0000ff", opacity: 0.7, width: 3 },
            polygons: [{ xy: frame, ring, fill: "#00ffff", fillOpacity: 0.3, line: "#ff0000", lineOpacity: 1, lineWidth: 2 }],
            points: { xy: new Float32Array([5, 5, 3, 7]), color: "#000000", size: 8, opacity: 1 },
          },
        },
      ),
    },
  ];
}

/** Gives a renderer a scene and draws it. */
export function paint(r: Renderer, scene: Scene, picture?: CanvasImageSource): void {
  r.addSpace("s", scene.space);
  if (scene.flags !== undefined) r.setFlags("s", scene.flags);
  if (scene.order !== undefined) r.setOrder("s", scene.order);
  if (scene.picture !== undefined && picture !== undefined) r.addImage(scene.picture.id, picture as TexImageSource, scene.picture.width, scene.picture.height);
  r.setPanel("p", scene.spec);
  r.flush();
}

/** Where the point `i` of a scene is on the canvas, in whole CSS pixels. */
export function centre(scene: Scene, i: number): [number, number] {
  const { spec, space } = scene;
  const size = { width: spec.rect.width, height: spec.rect.height };
  const x = space.xy[i * 2] as number;
  const y = space.xy[i * 2 + 1] as number;
  if (spec.camera.kind === "3d") {
    const p = project3(spec.camera, sphereOf(space.xy, space.z as Float32Array), size, x, y, (space.z as Float32Array)[i] as number);
    return [Math.floor(spec.rect.x + p.px), Math.floor(spec.rect.y + p.py)];
  }
  const morph = space.xy2 !== undefined ? (spec.mix ?? 0) : 0;
  const x2 = space.xy2 === undefined ? x : x + ((space.xy2[i * 2] as number) - x) * morph;
  const y2 = space.xy2 === undefined ? y : y + ((space.xy2[i * 2 + 1] as number) - y) * morph;
  const [px, py] = dataToPanel(spec.camera, space.bounds, size, space.yDown, x2, y2);
  return [Math.floor(spec.rect.x + px), Math.floor(spec.rect.y + py)];
}

export interface Difference {
  /** The share of the panel's pixels that differ by more than 64 in some channel. */
  far: number;
  /** The largest difference in any channel over all the pixels. */
  worst: number;
  pixels: number;
}

/** How far two pictures of the panel (as `snapshot` gives them) are from each other. */
export function difference(a: Uint8Array, b: Uint8Array): Difference {
  let far = 0;
  let worst = 0;
  const pixels = a.length / 4;
  for (let p = 0; p < pixels; p++) {
    let most = 0;
    for (let ch = 0; ch < 4; ch++) most = Math.max(most, Math.abs((a[p * 4 + ch] as number) - (b[p * 4 + ch] as number)));
    if (most > 64) far++;
    worst = Math.max(worst, most);
  }
  return { far: far / pixels, worst, pixels };
}

/** The largest difference in any channel between the two renderers' pixels at the centres of the first `of` points. */
export function centreDifference(a: Renderer, b: Renderer, scene: Scene, of = N): number {
  let worst = 0;
  for (let i = 0; i < of; i++) {
    const [x, y] = centre(scene, i);
    const pa = a.snapshot({ x, y, width: 1, height: 1 });
    const pb = b.snapshot({ x, y, width: 1, height: 1 });
    for (let ch = 0; ch < 4; ch++) worst = Math.max(worst, Math.abs((pa[ch] as number) - (pb[ch] as number)));
  }
  return worst;
}

/** Three black points far apart, under the camera, with z for a 3D one. */
export function isolated(camera: PanelSpec["camera"], withZ = false): Scene {
  const xy = new Float32Array([2, 2, 8, 3.5, 4.5, 8]);
  const z = new Float32Array([2, 8, 4]);
  return {
    name: "isolated",
    space: { xy, rank: Uint32Array.from([0, 1, 2]), bounds: BOUNDS, yDown: false, ...(withZ ? { z } : {}) },
    spec: basic({ kind: "cat", codes: new Uint8Array(3), colors: ["#000000"] }, { camera, size: 12 }),
  };
}

/** The centre of the ink (the darkness on a white ground) in a square of `2 * half` pixels about a canvas pixel, and its mass. */
export function inkCentre(r: Renderer, x: number, y: number, half: number): { x: number; y: number; mass: number } {
  const w = 2 * half;
  const d = r.snapshot({ x: x - half, y: y - half, width: w, height: w });
  let mass = 0;
  let sx = 0;
  let sy = 0;
  for (let p = 0; p < w * w; p++) {
    const ink = 255 - (d[p * 4] as number);
    mass += ink;
    sx += ink * ((p % w) + 0.5);
    sy += ink * (Math.floor(p / w) + 0.5);
  }
  return { x: x - half + sx / mass, y: y - half + sy / mass, mass: mass / 255 };
}
