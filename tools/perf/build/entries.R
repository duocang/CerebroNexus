# What one export of each sample data set is, for the old code and the new engine:
# the same source, the same choices (groups, main group, names), so the two
# sides do the same work. `child.R` runs one of these in its own R process.
#
# The old entry is the export function of the baseline (`convert*ToCerebro()`
# with the H5 backend, then `buildViewerPack()`, which is what the sample
# data sets of `data/large-examples/viewer/` were made with). The new entry is
# the same function of the new engine, which is `buildCerebro()` on a recipe of
# one data set (`eng_export_build()`), and has nothing to pack: the data set is
# what the Viewer opens.

# `file`: the source under <data>/; `fun`: the export function; `old`/`new`:
# the arguments the two sides take besides the source and the target. The
# organism is given the way each side takes it ("Mus musculus" for the old
# function, which stores it as given; "Mouse" for the new one, which makes it
# "mm").
perf_datasets <- list(
  "visium-prostate" = list(
    file = "visium-prostate/builder/prostate_seurat.rds",
    fun = "convertSeuratToCerebro",
    tier = "small",
    old = list(
      assay = "Spatial",
      nUMI = "nCount_Spatial",
      nGene = "nFeature_Spatial",
      groups = c("seurat_clusters", "tissue", "section"),
      experiment_name = "Human prostate (2 Visium sections)",
      organism = "Homo sapiens"
    ),
    new = list(
      assay = "Spatial",
      nUMI = "nCount_Spatial",
      nGene = "nFeature_Spatial",
      groups = c("seurat_clusters", "tissue", "section"),
      main_group = "seurat_clusters",
      experiment_name = "Human prostate (2 Visium sections)",
      organism = "Human"
    )
  ),
  "xenium-prime" = list(
    file = "xenium-prime/builder/xenium_prime_seurat.rds",
    fun = "convertSeuratToCerebro",
    tier = "mid",
    old = list(
      assay = "Xenium",
      nUMI = "nCount_Xenium",
      nGene = "nFeature_Xenium",
      groups = "cluster",
      experiment_name = "Mouse brain (Xenium Prime 5K)",
      organism = "Mus musculus"
    ),
    new = list(
      assay = "Xenium",
      nUMI = "nCount_Xenium",
      nGene = "nFeature_Xenium",
      groups = "cluster",
      experiment_name = "Mouse brain (Xenium Prime 5K)",
      organism = "Mouse"
    )
  ),
  "1m" = list(
    file = "1m/builder/mouse_brain_1m.h5ad",
    fun = "convertH5adToCerebro",
    tier = "large",
    old = list(
      groups = "seurat_clusters",
      main_group = "seurat_clusters",
      experiment_name = "10x E18 mouse brain (1.3M)",
      organism = "Mus musculus"
    ),
    new = list(
      groups = "seurat_clusters",
      main_group = "seurat_clusters",
      experiment_name = "10x E18 mouse brain (1.3M)",
      organism = "Mouse"
    )
  ),
  "eae" = list(
    file = "eae/builder/EAE_rev_ingest_only_new_v4_with_images_tmap.h5ad",
    fun = "convertH5adToCerebro",
    tier = "multi-section",
    old = list(
      groups = c(
        "sample_id",
        "condition",
        "time",
        "region",
        "SEX",
        "compartment",
        "Annotation 1 (broad)",
        "Annotation 3 (medium with DA)",
        "Annotation 4 (high)",
        "DA"
      ),
      main_group = "Annotation 3 (medium with DA)",
      experiment_name = "Kukanja et al. 2024, mouse EAE spinal cord (ISS)",
      organism = "Mus musculus",
      spatial_split_by = "sample_id"
    ),
    new = list(
      groups = c(
        "sample_id",
        "condition",
        "time",
        "region",
        "SEX",
        "compartment",
        "Annotation 1 (broad)",
        "Annotation 3 (medium with DA)",
        "Annotation 4 (high)",
        "DA"
      ),
      main_group = "Annotation 3 (medium with DA)",
      experiment_name = "Kukanja et al. 2024, mouse EAE spinal cord (ISS)",
      organism = "Mouse",
      spatial_split_by = "sample_id"
    )
  ),
  # the data set X-08 found slow in WSL (12 thousand cells, 1,139 s); the new engine only
  "visium-mouse_brain" = list(
    file = "visium-mouse_brain/builder/mouse_brain_spatialdata.zip",
    fun = "convertSpatialDataToCerebro",
    tier = "small",
    old = list(),
    new = list()
  )
)

# The name of the first argument (the source) and of the target, by side.
perf_arg_names <- function(fun, side) {
  source_arg <- switch(
    fun,
    convertSeuratToCerebro = "seurat_file",
    convertH5adToCerebro = "h5ad_file",
    convertSpatialDataToCerebro = "path"
  )
  list(
    source = source_arg,
    target = if (side == "old") "result_dir" else "file"
  )
}
