// The picture behind the nuclei of the Trekker panel of the Linked views page (TRK-010): the one an app's settings name for
// the data set goes first, then the one inside the data set, as on the Trekker page. Both are drawn like the picture of a
// section, with the Trekker page's own placement of the app's picture.
import type { Bridge } from "@cnx/bridge";
import type { Manifest } from "@cnx/protocol";
import type { SectionImage } from "../spatial/data";
import { externalImage, parseExternal } from "../trekker/external";
import type { LinkedSpace } from "./space";

export async function trekkerPictures(sp: LinkedSpace, m: Manifest, fingerprint: string, bridge: Pick<Bridge, "derive"> | null): Promise<SectionImage[]> {
  const own = m.trekker?.image === null || m.trekker?.image === undefined ? [] : [m.trekker.image as unknown as SectionImage];
  const outer = bridge === null ? null : await bridge.derive({ fingerprint, kind: "trekker_image", params: {} }).then(parseExternal, () => null);
  const original = sp.data.bounds;
  if (outer?.viewport) sp.data.bounds = outer.viewport;
  return [...(outer === null ? [] : [externalImage(outer, original)]), ...own];
}
