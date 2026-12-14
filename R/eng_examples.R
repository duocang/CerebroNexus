# The examples a Builder offers (spec 6.11, 6.13; `features/builder-input.md`
# BI-F15): data sets that come with the package or are downloaded the first
# time they are used. A recipe names one as `source = list(kind = "example",
# id)`; this table is the only place that says which ids exist and where their
# files are, so an id that is not in it is refused wherever it comes from (a
# public demonstration lets nothing else be read, spec 6.13).
#
# `file` is the path inside the installed package (`inst/`). A file with
# `fetch = TRUE` is not in the CRAN tarball: it is downloaded into the user
# cache on first use (`.demoDataFetch()` checks its size and MD5 sum), and a
# download that fails says so.

ENG_EXAMPLES <- list(
  list(
    id = "pbmc_seurat",
    label = "PBMC (Seurat)",
    detail = "A small PBMC data set, as a Seurat object.",
    file = "extdata/examples/pbmc_seurat.rds",
    fetch = FALSE
  ),
  list(
    id = "pbmc_sce",
    label = "PBMC (SingleCellExperiment)",
    detail = "The same kind of PBMC data set, as a SingleCellExperiment.",
    file = "extdata/examples/pbmc_SCE.rds",
    fetch = FALSE
  ),
  list(
    id = "small_spatialdata",
    label = "Small SpatialData store",
    detail = "A tiny SpatialData store (zipped), for trying spatial data.",
    file = "extdata/examples/small_spatialdata.zip",
    fetch = FALSE
  ),
  list(
    id = "visium_breast_cancer",
    label = "Visium breast cancer",
    detail = paste(
      "A 10x Visium breast cancer section (10x Genomics, CC BY 4.0).",
      "Downloaded on first use."
    ),
    file = "builder/fixtures/spatial_alignment/visium_breast_cancer.rds",
    fetch = TRUE
  ),
  list(
    id = "xenium_mouse_brain",
    label = "Xenium mouse brain",
    detail = paste(
      "A 10x Xenium mouse brain section (10x Genomics, CC BY 4.0).",
      "Downloaded on first use."
    ),
    file = "builder/fixtures/xenium_mouse_brain/xenium_mouse_brain.rds",
    fetch = TRUE
  ),
  list(
    id = "pbmc_tcr_bcr",
    label = "PBMC with TCR and BCR",
    detail = paste(
      "10x PBMC with T and B cell receptor sequences (10x Genomics,",
      "CC BY 4.0). Downloaded on first use."
    ),
    file = "builder/fixtures/pbmc_tcr_bcr/pbmc_tcr_bcr.rds",
    fetch = TRUE
  ),
  list(
    id = "trekker_4_tissues",
    label = "Trekker, four tissues",
    detail = "A Trekker spatial data set of four tissues. Downloaded on first use.",
    file = "builder/fixtures/trekker_spatial/trekker_4_tissues.qs2",
    fetch = TRUE
  )
)

#' The examples, as a list of `list(id, label, detail, file, fetch)`
#' @noRd
eng_examples <- function() ENG_EXAMPLES

# The entry of an example. An id the table does not have is an error of class
# `eng_missing_file`, whatever the id looks like.
eng_example_get <- function(id) {
  ok <- is.character(id) && length(id) == 1L && !is.na(id)
  hit <- if (ok) Filter(function(e) identical(e$id, id), ENG_EXAMPLES)
  if (!length(hit)) {
    eng_abort(
      sprintf(
        "there is no example %s",
        if (ok) deparse(id) else "(not a name)"
      ),
      class = "eng_missing_file"
    )
  }
  hit[[1L]]
}

#' The file of an example
#'
#' A file that is not in the package is downloaded first when the example says
#' it can be.
#' @noRd
eng_example_path <- function(id) {
  example <- eng_example_get(id)
  path <- .demoDataPath(example$file)
  if (!file.exists(path) && isTRUE(example$fetch)) {
    path <- .demoDataFetch(example$file, quiet = TRUE)
  }
  if (!file.exists(path)) {
    eng_abort(
      sprintf("the file of the example %s is missing", id),
      class = "eng_missing_file"
    )
  }
  path
}
