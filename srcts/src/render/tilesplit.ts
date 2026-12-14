// The split line of a tiled picture (VIV-13g, spec 8.4, docs/rebuild/contracts.md "Tile layer"). The line is vertical
// on the screen: it runs through the point `(split.x, height / 2)` of level 0, taken through `matrix` and the panel's
// view, and it stays on that point of the picture as the camera moves, zooms or turns (the Canvas 2D renderer takes
// the same point). A channel whose `side` is `left` is drawn where the centre of a device pixel is left of the line, a
// `right` one where it is not (a pixel centre on the line belongs to the right). Channels of `both` are not cut.
//
// The cut is made in the fragment shader against `gl_FragCoord.x`, which is a device pixel of the framebuffer being
// drawn to: the canvas when the channels are added straight into the panel, the panel-sized texture when they are
// composed off screen first. `splitEdge` gives the line in the coordinates of the one in use.
import type { TileChannel, TileLayer } from "./tiletypes";

/** The uniforms of the cut: the line in `gl_FragCoord` units, and which side the channel of the pass is on. */
export const SPLIT_UNIFORMS = ["uSplitX", "uSide"];

/** Declarations for a fragment shader that cuts by side. */
export const SPLIT_DECLARE = `// the split line, in device pixels of the framebuffer; the side of the pass: -1 left, 1 right, 0 both
uniform float uSplitX;
uniform int uSide;
`;

/** The cut itself, the first statement of `main`. */
export const SPLIT_DISCARD = `
  if ((uSide < 0 && gl_FragCoord.x >= uSplitX) || (uSide > 0 && gl_FragCoord.x < uSplitX)) discard;`;

const SIDE: Record<TileChannel["side"], number> = { both: 0, left: -1, right: 1 };

/**
 * Where the split line is in `gl_FragCoord.x` units, or `null` without a split. `view` is the space-to-clip matrix of
 * the panel (column-major, as `viewMatrix` makes it), `deviceX` and `deviceWidth` the panel's place on the canvas in
 * device pixels; `offscreen` is true when the framebuffer is the panel-sized texture, which starts at 0.
 */
export function splitEdge(layer: TileLayer, view: Float32Array, deviceX: number, deviceWidth: number, offscreen: boolean): number | null {
  if (layer.split === undefined) return null;
  const [a, b, c, d, e, f] = layer.matrix;
  const px = layer.split.x;
  const py = layer.height / 2;
  const sx = a * px + c * py + e;
  const sy = b * px + d * py + f;
  const clip = (view[0] as number) * sx + (view[3] as number) * sy + (view[6] as number);
  return ((clip + 1) / 2) * deviceWidth + (offscreen ? 0 : deviceX);
}

/** What `uSide` is for a channel; 0 whenever there is no split, so that `side` is ignored then. */
export const sideCode = (edge: number | null, ch: TileChannel): number => (edge === null ? 0 : SIDE[ch.side]);
