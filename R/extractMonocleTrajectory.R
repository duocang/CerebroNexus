#' @title
#' Extract trajectory from Monocle and add to Seurat object.
#'
#' @description
#' This function takes a Monocle object, extracts a trajectory that was
#' calculated, and stores it in the specified Seurat object. Trajectory info
#' (state, pseudotime, projection and tree) will be stored in
#' \code{object@misc$trajectories$monocle2} under the specified name.
#'
#' @param monocle Monocle object to extract trajectory from.
#' @param seurat Seurat object to transfer trajectory to.
#' @param trajectory_name Name of trajectory.
#' @param column_state Name of meta data column that holds info about the state
#' of a cell; defaults to 'State'.
#' @param column_pseudotime Name of meta data column that holds info about the
#' pseudotime of a cell; defaults to 'Pseudotime'.
#'
#' @return
#' Returns Seurat object with added trajectory. Trajectory info (state,
#' pseudotime, projection and tree) will be stored in
#' \code{object@misc$trajectories$monocle2}` under the specified name.
#'
#' @examples
#' \dontrun{
#' ## Needs a monocle (version 2) CellDataSet; monocle is not on CRAN.
#' seurat <- extractMonocleTrajectory(
#'   monocle = monocle,
#'   seurat = seurat,
#'   trajectory_name = 'trajectory_1',
#'   column_state = 'State',
#'   column_pseudotime = 'Pseudotime'
#' )
#' }
#'
#' @importFrom rlang .data
#'
#' @export
#'
extractMonocleTrajectory <- function(
  monocle,
  seurat,
  trajectory_name,
  column_state = 'State',
  column_pseudotime = 'Pseudotime'
) {
  ##--------------------------------------------------------------------------##
  ## safety checks before starting to do anything
  ##--------------------------------------------------------------------------##

  .checkSeuratAvailable()

  ## check if monocle is installed
  if (!requireNamespace("monocle", quietly = TRUE)) {
    stop(
      "The 'monocle' package is needed for this function to work. Please install it.",
      call. = FALSE
    )
  }

  .checkSeuratObject(seurat)

  ## check if provided monocle object is of class "CellDataSet"
  if (!methods::is(monocle, 'CellDataSet')) {
    stop(
      "The provided object for 'monocle' is not of type 'CellDataSet'.",
      call. = FALSE
    )
  }

  ## check if "column_state" exists in monocle object
  if ((column_state %in% colnames(monocle@phenoData@data)) == FALSE) {
    stop(
      paste0(
        "Specified column for state info ('",
        column_state,
        "') could not be found in meta data."
      ),
      call. = FALSE
    )
  }

  ## check if "column_pseudotime" exists in monocle object
  if ((column_pseudotime %in% colnames(monocle@phenoData@data)) == FALSE) {
    stop(
      paste0(
        "Specified column for pseudotime info ('",
        column_pseudotime,
        "') could not be found in meta data."
      ),
      call. = FALSE
    )
  }

  ## check if "minSpanningTree" exists in monocle object
  if (length(monocle@minSpanningTree) == 0) {
    stop(
      'monocle@minSpanningTree appears to be empty but is required.',
      call. = FALSE
    )
  }

  ## check if "reducedDimS" exists in monocle object
  if (length(monocle@reducedDimS) == 0) {
    stop(
      'monocle@reducedDimS appears to be empty but is required.',
      call. = FALSE
    )
  }

  ## check if "reducedDimK" exists in monocle object
  if (length(monocle@reducedDimK) == 0) {
    stop(
      'monocle@reducedDimK appears to be empty but is required.',
      call. = FALSE
    )
  }

  ## check if a trajectory with name "trajectory_name" already exists in the
  ## Seurat object
  if (!is.null(seurat@misc$trajectories[[trajectory_name]])) {
    stop(
      paste0(
        "Trajectory with specified name ('",
        trajectory_name,
        "') already exists in seurat@misc$trajectories. Please choose a ',
        'different name or manually remove data from that slot."
      ),
      call. = FALSE
    )
  }

  phenotype <- monocle@phenoData@data
  monocle_cells <- rownames(phenotype)
  seurat_cells <- rownames(seurat@meta.data)
  same_cell_order <- identical(monocle_cells, seurat_cells)

  ## check if the monocle object contains more cells than the Seurat object
  ## (monocle object is only allowed to contain the same cells or a subset)
  if (nrow(monocle@phenoData@data) > nrow(seurat@meta.data)) {
    stop(
      paste0(
        'Number of cells in monocle object (',
        nrow(monocle@phenoData@data),
        ') cannot be larger than number of cells in Seurat object (',
        nrow(seurat@meta.data),
        ').'
      ),
      call. = FALSE
    )
  }

  ## check if monocle object contains cells that are not present in the Seurat
  ## object
  seurat_by_monocle <- if (!same_cell_order) match(monocle_cells, seurat_cells)
  if (anyNA(seurat_by_monocle)) {
    stop(
      paste0(
        'Some cells provided in the Monocle object are not present in the ',
        'Seurat object. This is not supported. Please re-calculate the ',
        'trajectory with all or a subset of the cells present in the Seurat ',
        'object.'
      ),
      call. = FALSE
    )
  }

  ## check if trajectory in monocle object is two-dimensional
  if (nrow(monocle@reducedDimK) > 2) {
    stop(
      'Currently only two-dimensional reductions are supported.',
      call. = FALSE
    )
  }

  ## check if monocle object contains a subset of cells in the Seurat object and
  ## print warning if that is the case
  if (nrow(monocle@phenoData@data) < nrow(seurat@meta.data)) {
    warning(
      paste0(
        'There are ',
        nrow(seurat@meta.data) - nrow(monocle@phenoData@data),
        ' cells present in the Seurat object but not in the Monocle object. ',
        'Cells without trajectory information will not be visible in Cerebro.'
      ),
      call. = FALSE
    )
  }

  ##--------------------------------------------------------------------------##
  ## Prepare reducedDimK.
  ##--------------------------------------------------------------------------##

  temp_reducedDimK <- as.data.frame(t(monocle@reducedDimK))
  names(temp_reducedDimK)[1:2] <- c("dim_1", "dim_2")

  reduced_dim_K <- temp_reducedDimK
  reduced_dim_K$sample_name <- rownames(temp_reducedDimK)

  ##--------------------------------------------------------------------------##
  ## Transform trajectory into plottable edges.
  ##--------------------------------------------------------------------------##

  edges <- igraph::as_data_frame(monocle@minSpanningTree)
  names(edges)[names(edges) == "from"] <- "source"
  names(edges)[names(edges) == "to"] <- "target"

  src_idx <- match(edges$source, reduced_dim_K$sample_name)
  edges$source_dim_1 <- reduced_dim_K$dim_1[src_idx]
  edges$source_dim_2 <- reduced_dim_K$dim_2[src_idx]

  tgt_idx <- match(edges$target, reduced_dim_K$sample_name)
  edges$target_dim_1 <- reduced_dim_K$dim_1[tgt_idx]
  edges$target_dim_2 <- reduced_dim_K$dim_2[tgt_idx]
  edges <- edges[, c(
    "source", "target", "weight",
    "source_dim_1", "source_dim_2",
    "target_dim_1", "target_dim_2"
  ), drop = FALSE]

  ##--------------------------------------------------------------------------##
  ## Extract state and pseudotime info and cell position in projection.
  ##--------------------------------------------------------------------------##

  reduction <- monocle@reducedDimS
  reduction_cells <- colnames(reduction)
  monocle_by_seurat <- seq_along(seurat_cells)
  if (!same_cell_order) {
    monocle_by_seurat[] <- NA_integer_
    monocle_by_seurat[seurat_by_monocle] <- seq_along(monocle_cells)
  }

  if (identical(reduction_cells, seurat_cells)) {
    cell_idx <- seq_along(seurat_cells)
  } else if (identical(reduction_cells, monocle_cells)) {
    cell_idx <- monocle_by_seurat
  } else {
    # Preserve the row-name repair used by the former transposed data frame.
    if (is.null(reduction_cells) || anyNA(reduction_cells) ||
        anyDuplicated(reduction_cells)) {
      reduction_cells <- rownames(as.data.frame(t(reduction)))
    }
    cell_idx <- match(seurat_cells, reduction_cells)
    monocle_by_seurat[is.na(cell_idx)] <- NA_integer_
  }

  trajectory_info <- data.frame(
    DR_1 = unname(reduction[1L, cell_idx]),
    DR_2 = unname(reduction[2L, cell_idx]),
    pseudotime = unname(phenotype[[column_pseudotime]][monocle_by_seurat]),
    state = unname(phenotype[[column_state]][monocle_by_seurat]),
    stringsAsFactors = FALSE
  )
  # These row names already belong to a valid data frame in this exact order.
  attr(trajectory_info, "row.names") <- seurat_cells

  ##--------------------------------------------------------------------------##
  ## Add trajectory info to Seurat object.
  ##--------------------------------------------------------------------------##

  if (is.null(seurat@misc$trajectories)) {
    seurat@misc$trajectories <- list()
  }
  seurat@misc$trajectories$monocle2[[trajectory_name]] <- list(
    meta = trajectory_info,
    edges = edges
  )

  ##--------------------------------------------------------------------------##
  ## return Seurat object
  ##--------------------------------------------------------------------------##
  return(seurat)
}
