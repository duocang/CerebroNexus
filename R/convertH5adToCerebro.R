#' Convert an AnnData (h5ad) file to a CNX data set
#'
#' @description
#' One-step route from a `.h5ad` file (or a `.h5mu` file with `modality`), the
#' container of the Python scverse ecosystem, to a `.cnx` data set the Viewer
#' opens. Like [exportFromSeurat()] it is a short entry of the build engine:
#' it checks its arguments, makes the recipe of one data set whose source is
#' the file, and has the engine build it in this process. The file is read
#' natively from HDF5, so neither Python nor zellkonverter is needed, and a
#' file too large for memory is read in pieces.
#'
#' What the file brings is used as it is: the embeddings of `obsm`, the
#' category colours of `uns`, the marker results of scanpy's
#' `rank_genes_groups`, receptor chains written by scirpy (`obsm["airr"]`),
#' the trajectories of `uns`, and the spatial coordinates with the tissue
#' pictures of Visium libraries (one section for each library).
#'
#' @param h5ad_file The path of a `.h5ad` file, or of a `.h5mu` file together
#'   with `modality`.
#' @param file The path of the data set: a directory whose name ends in
#'   `.cnx`.
#' @param assay Which matrix to read: `"X"` (default) or the name of an entry
#'   of `layers`, e.g. `"counts"`.
#' @param modality For a MuData file, the modality to convert (e.g. `"gex"`).
#' @param experiment_name The name the data set has in the Viewer; the base
#'   name of the file by default.
#' @param organism `"hg"` (or `"Human"`), `"mm"` (or `"Mouse"`) or `"other"`;
#'   by default the engine guesses it from the gene names.
#' @param groups The `obs` columns that group cells; by default the engine
#'   picks them.
#' @param main_group One of `groups`; the first one by default.
#' @param cell_cycle The `obs` column(s) with the cell-cycle phase.
#' @param nUMI,nGene The `obs` columns with the number of counts and of
#'   detected genes per cell; by default the usual names are looked for.
#' @param add_all_meta_data `FALSE` keeps only `groups`, `main_group`,
#'   `cell_cycle`, `nUMI` and `nGene` of `obs`.
#' @param projections The embeddings to export, by name (an empty vector for
#'   none); `NULL` takes the defaults of the engine.
#' @param spatial_split_by An `obs` column that divides `obsm["spatial"]` into
#'   one section per level (e.g. the tissue sections of a MERFISH data set).
#' @param verbose Print the engine's remarks about the data set.
#'
#' @return The path of the data set, invisibly.
#'
#' @seealso [readH5adAsSCE()], [exportFromSCE()], [exportToH5ad()]
#'
#' @md
#' @export
convertH5adToCerebro <- function(
  h5ad_file,
  file,
  assay = "X",
  modality = NULL,
  experiment_name = NULL,
  organism = NULL,
  groups = NULL,
  main_group = NULL,
  cell_cycle = NULL,
  nUMI = NULL,
  nGene = NULL,
  add_all_meta_data = TRUE,
  projections = NULL,
  spatial_split_by = NULL,
  verbose = TRUE
) {
  if (
    !is.character(h5ad_file) ||
      length(h5ad_file) != 1L ||
      is.na(h5ad_file) ||
      !file.exists(h5ad_file)
  ) {
    eng_abort(
      "`h5ad_file` must be the path of an existing file",
      class = "eng_bad_args"
    )
  }
  if (!is.null(modality)) {
    eng_export_text(modality, "modality")
  }
  eng_export_build(
    h5ad_file,
    file = file,
    experiment_name = experiment_name,
    organism = eng_export_organism(organism),
    groups = groups,
    main_group = main_group,
    cell_cycle = cell_cycle,
    nUMI = nUMI,
    nGene = nGene,
    add_all_meta_data = add_all_meta_data,
    assay = modality,
    layer = eng_export_text(assay, "assay"),
    projections = projections,
    spatial_split_by = spatial_split_by,
    verbose = verbose
  )
}
