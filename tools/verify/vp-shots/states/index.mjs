// The registry of pages: one file per page in this folder, each exporting
//   { page, dataset, states: { <name>: { desc, viewports?, dataset?, full?, old?(c), new?(c) } } }
// (docs/rebuild/vp-shots.md says how to add a state). The state `empty` of every page is the page as it opens; the
// state `dark` is added here to every page: `empty` with the dark theme, new Viewer only (the old one has no dark theme).
const FILES = [
  "data_info", "projection", "linked_views", "groups", "marker_genes", "most_expressed_genes", "enriched_pathways",
  "extra_material", "immune_repertoire", "trajectory", "spatial", "trekker", "hla_tcr_motifs", "gene_expression",
  "gene_id_conversion", "color_management", "about",
];

export async function loadPages() {
  const pages = [];
  for (const f of FILES) {
    const m = (await import(`./${f}.mjs`)).default;
    if (m.states.empty === undefined) throw new Error(`states/${f}.mjs has no state "empty"`);
    m.states.dark ??= { ...m.states.empty, desc: "the page as it opens, dark theme (new Viewer only: the old one has no dark theme)", dark: true, viewports: ["1440x900"] };
    pages.push(m);
  }
  return pages;
}
