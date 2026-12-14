// Which files the old and the new Viewer open for a data set name (docs/rebuild/vp-shots.md has the table of what
// each page uses and why). Paths are resolved against the roots given on the command line.
import path from "node:path";

/**
 * `old`: where the CRB is. `{ large: [folder, file] }` is `<large-examples>/<folder>/viewer/h5/<file>`,
 * `{ example: file }` is `<old checkout>/inst/extdata/examples/<file>`, `{ made: file }` is `<work>/crb/<file>`
 * (written by the old exporter, see vp-shots.md).
 * `new`: `{ cnx: name }` is `<large-examples>/cnx/<name>.cnx`, `{ content: name }` is `<large-examples>/cnx-content/<name>.cnx`.
 */
export const DATASETS = {
  "visium-prostate": { label: "Visium prostate", old: { large: ["visium-prostate", "cerebro_prostate_seurat.crb"] }, new: { cnx: "visium-prostate" } },
  "visium-breast": { label: "Visium breast", old: { large: ["visium-breast", "cerebro_breast_spe.crb"] }, new: { cnx: "visium-breast" } },
  "visium-mouse_brain": { label: "Visium mouse brain", old: { large: ["visium-mouse_brain", "cerebro_mouse_brain_spatialdata.crb"] }, new: { cnx: "visium-mouse_brain" } },
  "visium-dlpfc": { label: "Visium DLPFC", old: { large: ["visium-dlpfc", "cerebro_dlpfc_anndata.crb"] }, new: { cnx: "visium-dlpfc" } },
  "xenium-prime": { label: "Xenium Prime", old: { large: ["xenium-prime", "cerebro_xenium_prime_seurat.crb"] }, new: { cnx: "xenium-prime" } },
  cosmx: { label: "CosMx NSCLC", old: { large: ["cosmx", "cerebro_cosmx_nsclc_seurat.crb"] }, new: { cnx: "cosmx" } },
  ms: { label: "MS Xenium", old: { large: ["ms", "cerebro_MS_xenium_data_v5_with_images_tmap.crb"] }, new: { cnx: "ms" } },
  eae: { label: "EAE", old: { large: ["eae", "cerebro_EAE_rev_ingest_only_new_v4_with_images_tmap.crb"] }, new: { cnx: "eae" } },
  allen: { label: "Allen MERFISH", old: { large: ["allen", "cerebro_allen_merfish.crb"] }, new: { cnx: "allen" } },
  tcell: { label: "T cells", old: { large: ["tcell", "cerebro_tcell_zheng.crb"] }, new: { cnx: "tcell" } },
  "1m": { label: "Mouse brain 1M", old: { large: ["1m", "cerebro_mouse_brain_1m.crb"] }, new: { cnx: "1m" } },
  // the content data sets (FP-09)
  "pbmc-tcr-bcr": { label: "PBMC TCR BCR", old: { example: "example.crb" }, new: { content: "pbmc-tcr-bcr" } },
  "hla-dextramer": { label: "HLA dextramer", old: { example: "demo_hla_tcr_dextramer.crb" }, new: { content: "hla-dextramer" } },
  "trekker-demo": { label: "Trekker demo", old: { example: "demo_trekker.crb" }, new: { content: "trekker-demo" } },
  "complete-viewer": { label: "Complete viewer", old: { made: "complete-viewer.crb" }, new: { content: "complete-viewer" } },
  "trekker-4-tissues": { label: "Trekker 4 tissues", old: { made: "trekker-4-tissues.crb" }, new: { content: "trekker-4-tissues" } },
  "visium-breast-crop": { label: "Visium breast crop", old: { made: "visium-breast-crop.crb" }, new: { content: "visium-breast-crop" } },
  "xenium-mouse-brain": { label: "Xenium mouse brain", old: { made: "xenium-mouse-brain.crb" }, new: { content: "xenium-mouse-brain" } },
};

export function oldCrb(name, roots) {
  const d = DATASETS[name];
  if (d === undefined) throw new Error(`no such data set: ${name}`);
  if (d.old.large) return path.join(roots.data, d.old.large[0], "viewer", "h5", d.old.large[1]);
  if (d.old.example) return path.join(roots.oldCheckout, "inst", "extdata", "examples", d.old.example);
  return path.join(roots.work, "crb", d.old.made);
}

export function newCnx(name, roots) {
  const d = DATASETS[name];
  if (d === undefined) throw new Error(`no such data set: ${name}`);
  return path.join(roots.data, d.new.cnx ? "cnx" : "cnx-content", `${d.new.cnx ?? d.new.content}.cnx`);
}

export const labelOf = (name) => DATASETS[name].label;
