#' Export a SingleCellExperiment object to a CNX data set
#'
#' Writes the data set of a SingleCellExperiment (or SpatialExperiment) as a
#' `.cnx` directory, which the Viewer opens. Like [exportFromSeurat()], it is a
#' short entry of the build engine: it checks its arguments, makes the recipe
#' of one data set whose source is `object`, and has the engine build it in
#' this process.
#'
#' @param object A SingleCellExperiment object.
#' @param assay The assay of the main experiment to read the expression
#'   values from (`"logcounts"` by default).
#' @param file The path of the data set: a directory whose name ends in
#'   `.cnx`.
#' @param experiment_name The name the data set has in the Viewer.
#' @param organism `"hg"`, `"mm"` or `"other"`.
#' @param groups The `colData` columns that group cells. At least one.
#' @param cell_cycle The `colData` column(s) with the cell-cycle phase.
#' @param nUMI,nGene The `colData` columns with the number of counts and of
#'   detected genes per cell (see [exportFromSeurat()]).
#' @param add_all_meta_data `FALSE` keeps only `groups`, `main_group`,
#'   `cell_cycle`, `nUMI` and `nGene` of the cell data.
#' @param verbose Print the engine's remarks about the data set.
#' @param main_group One of `groups`; the first one by default.
#' @param projections The reduced dimensions to export, by name (an empty
#'   vector for none); `NULL` takes the defaults of the engine.
#' @param spatial_reductions The names of the reduced dimensions that are
#'   spatial coordinates (besides the coordinates of a SpatialExperiment and a
#'   reduction called `"spatial"`).
#' @param spatial_split_by A `colData` column that tells the sections apart.
#'
#' @return The path of the data set, invisibly.
#'
#' @md
#' @export
exportFromSCE <- function(
  object,
  assay = "logcounts",
  file,
  experiment_name,
  organism,
  groups,
  cell_cycle = NULL,
  nUMI = "nUMI",
  nGene = "nGene",
  add_all_meta_data = TRUE,
  verbose = FALSE,
  main_group = NULL,
  projections = NULL,
  spatial_reductions = NULL,
  spatial_split_by = NULL
) {
  if (!inherits(object, "SingleCellExperiment")) {
    stop("`object` must be a SingleCellExperiment object.", call. = FALSE)
  }
  main <- SingleCellExperiment::mainExpName(object)
  if (is.null(main) || !nzchar(main)) {
    main <- "main"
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
    assay = main,
    layer = assay,
    projections = projections,
    spatial_reductions = spatial_reductions,
    spatial_split_by = spatial_split_by,
    verbose = verbose
  )
}
