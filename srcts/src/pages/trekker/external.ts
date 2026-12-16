// The picture an app's settings put behind the Trekker nuclei in place of the one inside the data set (TRK-010, FP-06).
// R copies the file next to the other derived values and answers with its address, size, name and where it lies
// (`trekker_image`); here that answer becomes a one-level picture the page draws like the data set's own.
import { alignMatrix, matrixAlign, type RecipeAlign } from "@cnx/derive";
import type { Derived } from "@cnx/bridge";
import type { Bounds } from "@cnx/state";
import type { SectionImage } from "../spatial/data";

export interface ExternalPicture {
  /** The address of the copy, as served. */
  url: string;
  width: number;
  height: number;
  label: string;
  /** Where the picture lies in the coordinates of the nuclei, or `null` to fit it to the nuclei. */
  bounds: Bounds | null;
  viewport?: Bounds;
  align?: RecipeAlign;
}

/** The id the picture is kept under; the data set's own picture is `image`. */
export const EXTERNAL_ID = "external";

const positive = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0;

/** The answer of R, or `null` when the app has no picture for the data set or the answer does not fit. */
export function parseExternal(answer: Derived | null): ExternalPicture | null {
  if (answer === null || answer.image !== true || typeof answer.url !== "string" || !positive(answer.width) || !positive(answer.height)) return null;
  const box = (b: unknown): Bounds | null =>
    Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === "number" && Number.isFinite(v)) && b[0] < b[1] && b[2] < b[3]
      ? [[b[0], b[1]], [b[2], b[3]]]
      : null;
  const bounds = box(answer.bounds);
  const viewport = box(answer.viewport_bounds);
  const align = answer.align as RecipeAlign | undefined;
  // R answers with an address relative to the page (`cnx-data/derived/...`), which the picture is read from as it is, not as a file of the data set
  return { url: typeof document === "undefined" ? answer.url : new URL(answer.url, document.baseURI).href, width: answer.width, height: answer.height, label: typeof answer.label === "string" ? answer.label : "Histology image", bounds, ...(viewport ? { viewport } : {}), ...(align ? { align } : {}) };
}

/**
 * The picture as the page draws a picture of the data set: one level, placed on `bounds` when the app gave them, else
 * the largest rectangle of the picture's shape that fits the nuclei, in their middle. The nuclei lie with y upwards and
 * the first row of pixels is the top of the picture, so it lies at the highest y of the bounds (the old Viewer put the top
 * left corner of the picture on `xmin, ymax`); the pictures of the sections are the other way round.
 */
export function externalImage(p: ExternalPicture, tissue: Bounds): SectionImage {
  const into = p.bounds ?? tissue;
  const w = into[0][1] - into[0][0];
  const h = into[1][1] - into[1][0];
  let sx = w / p.width;
  let sy = h / p.height;
  let x0 = into[0][0];
  let y0 = into[1][0];
  if (p.bounds === null) {
    const k = Math.min(sx, sy);
    x0 += (w - k * p.width) / 2;
    y0 += (h - k * p.height) / 2;
    sx = k;
    sy = k;
  }
  // The nuclei use y-up coordinates. Apply the author's offsets and turn
  // around the picture centre before any session-local adjustments.
  const transform = matrixAlign(p.align);
  transform.dy = -transform.dy;
  transform.rotation = -transform.rotation;
  const affine = alignMatrix([sx, 0, 0, -sy, x0, y0 + sy * p.height],
    [x0 + sx * p.width / 2, y0 + sy * p.height / 2], transform);
  return {
    id: EXTERNAL_ID,
    label: p.label,
    kind: "rgb",
    affine,
    ...(p.align?.opacity === undefined ? {} : { opacity: p.align.opacity }),
    levels: [{ width: p.width, height: p.height, res: { path: p.url } as never }],
    roi: null,
  } as unknown as SectionImage;
}
