import { addGenes, clickAt, escape, lassoRect, newChooseFrom, openInfo, openSettings, openShare, oldSelect } from "../lib/helpers.mjs";

const both = (fn) => ({ old: fn, new: fn });
const ONE = ["KLK3"];
const THREE = ["KLK3", "MSMB", "ACPP"];
const gene = (list) => (c) => addGenes(c, list, "expression_genes_input");
const separate = async (c) => {
  await addGenes(c, THREE, "expression_genes_input");
  if (c.side === "old") await oldSelect(c, "expression_projection_genes_in_separate_panels", "Separate");
  else await newChooseFrom(c, "Mean expression", "Separate");
};

export default {
  page: "gene_expression",
  dataset: "visium-prostate",
  states: {
    empty: { desc: "the page as it opens (no gene chosen)", viewports: ["1440x900", "390x844"] },
    gene: { desc: "one gene (KLK3)", ...both(gene(ONE)) },
    genes: { desc: "three genes, mean expression", ...both(gene(THREE)) },
    separate: { desc: "three genes in separate panels", ...both(separate) },
    selection: {
      desc: "one gene, then a lasso round the lower right part",
      ...both(async (c) => {
        await gene(ONE)(c);
        await lassoRect(c, [0.55, 0.45], [0.95, 0.9]);
      }),
    },
    "selection-bottom": {
      desc: "the same, scrolled to the end of the page (boxes under the plot)",
      scroll: 1,
      ...both(async (c) => {
        await gene(ONE)(c);
        await lassoRect(c, [0.55, 0.45], [0.95, 0.9]);
      }),
    },
    settings: { desc: "the Settings drawer open, one gene", ...both(async (c) => { await gene(ONE)(c); await openSettings(c, "expression_projection_more_button"); }) },
    info: { desc: "the Info dialog", ...both((c) => openInfo(c, "expression_projection_info")) },
    share: { desc: "the Share dialog", ...both(async (c) => { await gene(ONE)(c); await openShare(c); }) },
  },
};
