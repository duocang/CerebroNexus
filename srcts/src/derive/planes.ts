// The Z planes and time points of a tiled picture (VIV-15, VIV-201, spec 8.3): which plane is shown (the user's choice
// over the first), and the two sliders of the channel panel with what they write: the number of the plane out of how
// many, and for Z the depth in the picture's own unit. The tiles of a plane are of that plane alone; this decides which.
import type { ImageView } from "@cnx/state";
import { DeriveError } from "./columns";

/** A Z plane and a time point, 0-based. */
export interface PlaneAt {
  z: number;
  t: number;
}

/** What of a picture the sliders need: the manifest's `size_z`, `size_t`, `rgb` and `physical_size`. */
export interface PlaneImage {
  size_z: number;
  size_t: number;
  rgb: boolean;
  physical_size: { z: number | null; unit: string } | null;
}

/**
 * The plane shown: the view's, or the first. A plane the picture does not have is an error (the view was made for a
 * different picture), not a plane that is moved to the nearest one.
 */
export function resolvePlane(image: Pick<PlaneImage, "size_z" | "size_t">, view: Pick<ImageView, "z" | "t"> | undefined): PlaneAt {
  const z = view?.z ?? 0;
  const t = view?.t ?? 0;
  if (!(z < image.size_z)) throw new DeriveError(`the view is at Z plane ${z + 1} and the picture has ${image.size_z}`);
  if (!(t < image.size_t)) throw new DeriveError(`the view is at time point ${t + 1} and the picture has ${image.size_t}`);
  return { z, t };
}

/** One slider of the panel. */
export interface PlaneSlider {
  axis: "z" | "t";
  /** The name on the slider. */
  name: "Z" | "T";
  size: number;
  /** The plane, 0-based (the slider's own number is `at + 1`). */
  at: number;
  /** `3 / 11`, and for Z with a known spacing ` · 6 µm`: the depth of the plane from the first. */
  text: string;
}

const unitOf = (u: string): string => (u === "" || u === "um" ? "µm" : u);

/** The text beside a slider: `at + 1` of `size`, then the depth for Z when the picture says how far apart its planes are. */
export function planeText(axis: "z" | "t", at: number, size: number, image: Pick<PlaneImage, "physical_size">): string {
  const where = `${at + 1} / ${size}`;
  const dz = image.physical_size?.z ?? null;
  if (axis !== "z" || dz === null || !(dz > 0)) return where;
  return `${where} · ${+(at * dz).toPrecision(4)} ${unitOf(image.physical_size?.unit ?? "")}`;
}

/** The sliders a picture has: Z when it has more than one plane, T when it has more than one time point, none for a colour picture. */
export function planeSliders(image: PlaneImage, plane: PlaneAt): PlaneSlider[] {
  if (image.rgb) return [];
  const out: PlaneSlider[] = [];
  if (image.size_z > 1) out.push({ axis: "z", name: "Z", size: image.size_z, at: plane.z, text: planeText("z", plane.z, image.size_z, image) });
  if (image.size_t > 1) out.push({ axis: "t", name: "T", size: image.size_t, at: plane.t, text: planeText("t", plane.t, image.size_t, image) });
  return out;
}

/** A slider's number (1 to `size`, as the input holds it) as a plane, kept inside the picture. */
export const planeFromSlider = (value: number, size: number): number => Math.min(size - 1, Math.max(0, Math.round(Number.isFinite(value) ? value : 1) - 1));
