// R builds the preview with range only. Resolve the names used in the recipe
// to the IDs in that preview and leave all rendering to the Spatial session.
import { matrixAlign } from "@cnx/derive";
import { setCamera } from "@cnx/state";
import type { ImageAlign } from "../pages/spatial/data";
import type { Presets } from "../pages/spatial/looks";
import type { SpatialSession } from "../pages/spatial/session";
import type { RecipeDataset } from "./recipe";

export function applySpatialDraft(session: SpatialSession, spatial: RecipeDataset["spatial"]): void {
  const placements = new Map<string, Map<string, ImageAlign>>();
  const presets = new Map<string, Presets>();
  for (const section of session.sections) {
    const name = section.name;
    const turn = spatial?.transform?.[name];
    const point = spatial?.point?.[name];
    const rois = spatial?.roi?.[name];
    if (turn || point || rois) presets.set(section.id, { ...turn, ...point, ...(rois ? { rois } : {}) });
    const alignments = new Map<string, ImageAlign>();
    for (const image of section.images) {
      const a = spatial?.images?.find((i) => i.section === name && i.label === image.label)?.align;
      if (a === undefined) continue;
      alignments.set(image.id, {
        shown: true,
        ...matrixAlign(a),
        opacity: a.opacity ?? 1,
      });
    }
    if (alignments.size) placements.set(section.id, alignments);
  }
  session.images.draft = placements;
  session.looks.draft = presets;
  // Retain the reader's zoom and centre while editing the initial orientation.
  let state = session.state.value;
  session.defs.forEach(({ view }, i) => {
    const sec = session.loaded.get(view.key);
    const camera = state.panels[i]?.camera;
    if (sec === undefined || camera?.kind !== "2d") return;
    const home = session.looks.home(sec);
    state = setCamera(state, i, { ...camera, rotation_degrees: home.rotation_degrees, flip_x: home.flip_x, flip_y: home.flip_y });
  });
  session.state.value = state;
  session.push();
}
