import { matrixAlign, pictureMiddle, recipeAlign, type Affine, type RecipeAlign } from "@cnx/derive";
import type { SectionData } from "../../pages/spatial/data";
import type { RecipeDataset } from "../recipe";
import { alignedPictures } from "./align";

type Spatial = NonNullable<RecipeDataset["spatial"]>;

// The camera rotates about the section centre, alignment about the image
// centre. Counter-rotate both the current offset and the image axes.
export function holdPicture(align: RecipeAlign | undefined, x: number, y: number, delta: number): RecipeAlign {
  const prior = matrixAlign(align);
  const a = delta * Math.PI / 180;
  const u = x + prior.dx;
  const v = y + prior.dy;
  return recipeAlign({
    ...prior,
    opacity: align?.opacity ?? 1,
    rotation: prior.rotation + delta,
    dx: Math.cos(a) * u - Math.sin(a) * v - x,
    dy: Math.sin(a) * u + Math.cos(a) * v - y,
  });
}

export function turnPoints(spatial: Spatial, name: string, section: SectionData, degrees: number): Spatial {
  const previous = spatial.transform?.[name];
  const mirrored = Boolean(previous?.flip_x) !== (Boolean(previous?.flip_y) !== (section.yDown === false));
  const delta = (degrees - (previous?.rotation_degrees ?? 0)) * (mirrored ? -1 : 1);
  const [[left, right], [top, bottom]] = section.bounds;
  let images = spatial.images ?? [];
  for (const image of section.images) {
    const level = image.levels[0];
    const [x, y] = pictureMiddle(image.affine as unknown as Affine, level.width, level.height);
    const old = images.find((p) => p.section === name && p.label === image.label);
    const align = holdPicture(old?.align, x - (left + right) / 2, y - (top + bottom) / 2, delta);
    images = alignedPictures(images, name, image.label, align);
  }
  return { ...spatial, images, transform: { ...spatial.transform, [name]: { ...previous, rotation_degrees: degrees } } };
}
