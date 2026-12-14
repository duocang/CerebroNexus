// Which pictures of a section a panel of one ROI shows (VIV-17, VIV-310, VIV-311). A picture may belong to one region of
// the section (a value of the ROI column: CosMx has one picture for each field of view); it is then drawn only on the panel
// of that ROI, and each ROI of a section is shown with the picture of its own. The old Viewer's rule (`spatial_images_for_roi`):
// a ROI shows the pictures made for it, and only when it has none the ones made for no ROI in particular; a panel of all the
// ROIs shows those made for no ROI in particular. The small pictures (`rgb`) have no region, only a box (`roi`), which
// `imagesForRoi` reads as before.
import type { Picture } from "./data";
import { isTiledImage } from "./tilesource";
import { imagesForRoi } from "./views";

/** The region a picture belongs to, or `null` for one made for no ROI in particular. */
export const regionOf = (p: Picture): string | null => (isTiledImage(p) ? p.region : null);

/**
 * The pictures a panel of a ROI may show, the ones made for the ROI first (so that they are the ones chosen until the
 * user chooses another). `region` is the ROI's value, or `null` for a panel that is not of one ROI; `middle` is the middle of the ROI's
 * cells, which the small pictures' boxes are looked at with (`null` for a panel of all the ROIs).
 */
export function picturesOfRoi(pictures: readonly Picture[], middle: [number, number] | null, region: string | null): Picture[] {
  const mine = region === null ? [] : pictures.filter((p) => regionOf(p) === region);
  // a picture made for another ROI is not shown; one made for none is not shown on a ROI that has its own, as the old Viewer
  const rest = imagesForRoi(
    pictures.filter((p) => regionOf(p) === null),
    middle,
  ).filter((p) => mine.length === 0 || !isTiledImage(p));
  return [...mine, ...rest];
}
