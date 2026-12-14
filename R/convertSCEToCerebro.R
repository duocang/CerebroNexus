#' @keywords internal
#' @noRd
.readSCEFile <- function(sce_file) {
  if (!file.exists(sce_file)) {
    stop("sce_file not found: ", sce_file, call. = FALSE)
  }
  if (.zarrIsStore(sce_file)) {
    return(
      if (length(.sdTables(sce_file))) {
        readSpatialDataAsSCE(sce_file)
      } else {
        readH5adAsSCE(sce_file)
      }
    )
  }
  ext <- tolower(tools::file_ext(sce_file))
  switch(
    ext,
    rds = readRDS(sce_file),
    qs2 = {
      if (!requireNamespace("qs2", quietly = TRUE)) {
        stop("Reading .qs2 files requires the 'qs2' package.", call. = FALSE)
      }
      qs2::qs_read(sce_file)
    },
    h5ad = ,
    h5mu = readH5adAsSCE(sce_file),
    stop(
      "Unsupported sce_file format: .",
      ext,
      ". Use .rds (saved with saveRDS), .qs2 (saved with qs2::qs_save) or ",
      ".h5ad (AnnData).",
      call. = FALSE
    )
  )
}

#' Fill the nUMI / nGene columns when the object does not carry them.
#'
#' Seurat objects always have nCount_*/nFeature_*; an SCE only has such columns
#' after a QC step (e.g. scuttle::addPerCellQC). When a column is absent it is
#' computed from the \code{counts} assay (or the requested assay without
#' \code{counts}) rather than failing the whole conversion.
#' @keywords internal
#' @noRd
.sceEnsureQcColumns <- function(object, nUMI, nGene, assay, verbose = FALSE) {
  meta <- SummarizedExperiment::colData(object)
  need_umi <- !nUMI %in% names(meta)
  need_gene <- !nGene %in% names(meta)
  if (!need_umi && !need_gene) {
    return(object)
  }
  source_assay <- if ("counts" %in% SummarizedExperiment::assayNames(object)) {
    "counts"
  } else {
    assay
  }
  counts <- SummarizedExperiment::assay(object, source_assay)
  if (need_umi) {
    meta[[nUMI]] <- as.numeric(Matrix::colSums(counts))
  }
  if (need_gene) {
    meta[[nGene]] <- if (inherits(counts, "dgCMatrix")) {
      ## positive entries per column without building counts > 0
      running <- c(0, cumsum(counts@x > 0))
      as.numeric(diff(running[counts@p + 1L]))
    } else {
      as.numeric(Matrix::colSums(counts > 0))
    }
  }
  message(
    "[INFO] Computed missing QC column(s) ",
    paste(
      c(
        if (need_umi) paste0("`", nUMI, "`"),
        if (need_gene) paste0("`", nGene, "`")
      ),
      collapse = " and "
    ),
    " from assay `",
    source_assay,
    "`."
  )
  SummarizedExperiment::colData(object) <- meta
  object
}

#' Convert a SingleCellExperiment to a CNX data set
#'
#' @description
#' Like [exportFromSCE()], but with the choices left to the engine unless
#' given: the name, the organism, the grouping columns and the count columns
#' are found from the object when not named. The object may be a file saved
#' with [saveRDS()]; it is then read by the engine, once, from the file.
#'
#' @param sce_file A SingleCellExperiment (or SpatialExperiment) object, or the
#'   path of an `.rds` or `.qs2` file that holds one.
#' @param file The path of the data set: a directory whose name ends in
#'   `.cnx`.
#' @param assay The assay of the main experiment to read the expression values
#'   from (`"logcounts"` by default).
#' @inheritParams convertSeuratToCerebro
#' @param spatial_reductions The names of the reduced dimensions that are
#'   spatial coordinates (besides the coordinates of a SpatialExperiment and a
#'   reduction called `"spatial"`).
#' @param spatial_split_by A `colData` column that tells the sections apart.
#'
#' @return The path of the data set, invisibly.
#'
#' @seealso [exportFromSCE()], [convertSeuratToCerebro()]
#'
#' @md
#' @export
convertSCEToCerebro <- function(
  sce_file,
  file,
  assay = "logcounts",
  experiment_name = NULL,
  organism = NULL,
  groups = NULL,
  main_group = NULL,
  cell_cycle = NULL,
  nUMI = NULL,
  nGene = NULL,
  add_all_meta_data = TRUE,
  projections = NULL,
  spatial_reductions = NULL,
  spatial_split_by = NULL,
  verbose = TRUE
) {
  object <- eng_export_input(sce_file, "sce_file", "SingleCellExperiment")
  main <- NULL
  if (!is.character(object)) {
    main <- SingleCellExperiment::mainExpName(object)
    if (is.null(main) || !nzchar(main)) {
      main <- "main"
    }
  }
  eng_export_build(
    object,
    file = file,
    experiment_name = experiment_name,
    organism = eng_export_organism(organism),
    groups = groups,
    main_group = main_group,
    cell_cycle = cell_cycle,
    nUMI = nUMI,
    nGene = nGene,
    add_all_meta_data = add_all_meta_data,
    assay = main,
    layer = eng_export_text(assay, "assay"),
    projections = projections,
    spatial_reductions = spatial_reductions,
    spatial_split_by = spatial_split_by,
    verbose = verbose,
    lenient = TRUE
  )
}

#' Add alternative experiments to the expression data as extra features.
#'
#' Returns a SingleCellExperiment with one assay, named `assay`: the main
#' features followed by the features of each experiment, named
#' "<experiment>:<feature>". Cell data, reduced dimensions and metadata are kept.
#' @keywords internal
#' @noRd
.sceAppendAltExps <- function(sce, assay, which, verbose = FALSE) {
  available <- SingleCellExperiment::altExpNames(sce)
  if (isTRUE(which)) {
    which <- available
  }
  which <- as.character(which)
  if (!length(which)) {
    return(sce)
  }
  unknown <- setdiff(which, available)
  if (length(unknown)) {
    stop(
      "Alternative experiment `",
      unknown[[1L]],
      "` not found",
      if (length(available)) {
        paste0("; the object has: ", paste(available, collapse = ", "))
      } else {
        ""
      },
      ".",
      call. = FALSE
    )
  }
  as_sparse <- function(x) {
    if (!methods::is(x, "dgCMatrix")) {
      x <- methods::as(
        methods::as(methods::as(x, "dMatrix"), "generalMatrix"),
        "CsparseMatrix"
      )
    }
    x
  }
  combined <- rbind(
    as_sparse(SummarizedExperiment::assay(sce, assay)),
    .sceAltExpRows(sce, assay, which, verbose)
  )
  result <- SingleCellExperiment::SingleCellExperiment(
    assays = stats::setNames(list(combined), assay),
    colData = SummarizedExperiment::colData(sce),
    reducedDims = SingleCellExperiment::reducedDims(sce)
  )
  result@metadata <- sce@metadata
  result
}

#' The features of alternative experiments as rows to append to the main
#' features: named "<experiment>:<feature>", one matrix, cells in the order of
#' `sce`. Taken from the assay of the same name as `assay` when it exists, then
#' from X, counts or the first assay.
#' @keywords internal
#' @noRd
.sceAltExpRows <- function(sce, assay, which, verbose = FALSE) {
  as_sparse <- function(x) {
    if (!methods::is(x, "dgCMatrix")) {
      x <- methods::as(
        methods::as(methods::as(x, "dMatrix"), "generalMatrix"),
        "CsparseMatrix"
      )
    }
    x
  }
  pieces <- list()
  for (name in which) {
    alt <- SingleCellExperiment::altExp(sce, name)
    names_in_alt <- SummarizedExperiment::assayNames(alt)
    source <- intersect(c(assay, "X", "counts"), names_in_alt)
    source <- if (length(source)) source[[1L]] else names_in_alt[[1L]]
    values <- as_sparse(SummarizedExperiment::assay(alt, source))
    dimnames(values) <- list(paste0(name, ":", rownames(alt)), colnames(sce))
    pieces[[length(pieces) + 1L]] <- values
    if (verbose) {
      message(
        "[INFO] Added ",
        nrow(values),
        " feature(s) of `",
        name,
        "` (assay `",
        source,
        "`)."
      )
    }
  }
  do.call(rbind, pieces)
}
