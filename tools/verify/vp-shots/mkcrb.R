# The old CRB of the data set `complete-viewer`: the old Viewer has no CRB for it, so it is exported here with the old
# exporter (the baseline checkout) from the same Seurat object the new CNX was built from.
#   Rscript tools/verify/vp-shots/mkcrb.R [baseline checkout] [content-inputs dir] [output crb]
# The defaults are the ones docs/rebuild/vp-shots.md describes; the output is where shots.mjs looks for it.
args <- commandArgs(trailingOnly = TRUE)
checkout <- if (length(args) >= 1) args[[1]] else "C:/Users/wangx/Projects/worktrees/CerebroNexus/base-cc06cf5e8"
inputs <- if (length(args) >= 2) args[[2]] else "C:/Users/wangx/Projects/data/large-examples/content-inputs"
out <- if (length(args) >= 3) args[[3]] else "C:/Users/wangx/Projects/catch/rebuild/vp/work/crb/complete-viewer.crb"

suppressMessages(pkgload::load_all(checkout, quiet = TRUE))
dir.create(dirname(out), recursive = TRUE, showWarnings = FALSE)
obj <- readRDS(file.path(inputs, "complete-viewer", "complete_viewer_data.rds"))
exportFromSeurat(
  object = obj, assay = "RNA", slot = "data", file = out,
  experiment_name = "Complete Viewer", organism = "hg",
  groups = c("cell_type", "patient_id"), nUMI = "nCount_RNA", nGene = "nFeature_RNA",
  codec = "rds", verbose = FALSE
)
cat("written", out, "\n")
