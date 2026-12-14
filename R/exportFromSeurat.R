#' Export a Seurat object to a CNX data set
#'
#' Writes the data set of a Seurat object as a `.cnx` directory, which the
#' Viewer opens. This is a short entry of the build engine: it checks its
#' arguments, makes the recipe of one data set whose source is `object`, and
#' has the engine build it in this process (no cache directory, nothing left
#' behind but the data set). The same data set can be built from a recipe file
#' with [buildCerebro()].
#'
#' @param object A Seurat object.
#' @param assay The assay to read the expression values from. Defaults to
#'   `"RNA"`.
#' @param slot The layer of the assay to read (`"data"` by default; sparse,
#'   log-transformed values are the best choice).
#' @param file The path of the data set: a directory whose name ends in
#'   `.cnx`. An existing data set there is replaced once the new one is
#'   complete.
#' @param experiment_name The name the data set has in the Viewer.
#' @param organism `"hg"`, `"mm"` or `"other"`.
#' @param groups The metadata columns that group cells (clusters, samples).
#'   At least one.
#' @param main_group One of `groups`, the one the Viewer shows first. The
#'   first of `groups` by default.
#' @param cell_cycle The metadata column(s) that hold the cell-cycle phase.
#' @param nUMI,nGene The metadata columns with the number of counts and of
#'   detected genes per cell. A column that is not there is only an error
#'   when it was asked for; with the default names the engine looks for the
#'   usual ones (`nCount_<assay>`, `nFeature_<assay>`, ...).
#' @param add_all_meta_data `FALSE` keeps only `groups`, `main_group`,
#'   `cell_cycle`, `nUMI` and `nGene` of the metadata.
#' @param spatial_images A named list of picture files, by section name (a
#'   file path, or `list(path = )`).
#' @param verbose Print the engine's remarks about the data set.
#' @param projections The reductions to export, by name (an empty vector for
#'   none). `NULL` takes the defaults of the engine: every reduction with two
#'   or three dimensions except PCA.
#' @param spatial_coordinate_transforms A named list by section name, each
#'   `list(rotation_degrees =, scale =)`, applied to the spatial coordinates.
#'
#' @return The path of the data set, invisibly.
#'
#' @examplesIf nzchar(system.file(package = "Seurat"))
#' \donttest{
#' pbmc <- readRDS(system.file("extdata/examples/pbmc_seurat.rds",
#'   package = "CerebroNexus"))
#' exportFromSeurat(
#'   object = pbmc,
#'   file = file.path(tempdir(), "pbmc.cnx"),
#'   experiment_name = "PBMC",
#'   organism = "hg",
#'   groups = c("sample", "seurat_clusters"),
#'   nUMI = "nCount_RNA",
#'   nGene = "nFeature_RNA"
#' )
#' }
#'
#' @md
#' @export
exportFromSeurat <- function(
  object,
  assay = "RNA",
  slot = "data",
  file,
  experiment_name,
  organism,
  groups,
  main_group = NULL,
  cell_cycle = NULL,
  nUMI = "nUMI",
  nGene = "nGene",
  add_all_meta_data = TRUE,
  spatial_images = NULL,
  verbose = FALSE,
  projections = NULL,
  spatial_coordinate_transforms = NULL
) {
  if (!inherits(object, "Seurat")) {
    stop("`object` must be a Seurat object.", call. = FALSE)
  }
  eng_export_build(
    object,
    file = file,
    experiment_name = experiment_name,
    organism = organism,
    groups = groups,
    main_group = main_group,
    cell_cycle = cell_cycle,
    nUMI = nUMI,
    nGene = nGene,
    nUMI_given = !missing(nUMI),
    nGene_given = !missing(nGene),
    add_all_meta_data = add_all_meta_data,
    assay = assay,
    layer = slot,
    projections = projections,
    spatial_images = spatial_images,
    spatial_coordinate_transforms = spatial_coordinate_transforms,
    verbose = verbose
  )
}
