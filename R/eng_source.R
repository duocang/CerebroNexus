# The source adapter interface (spec 6.8). The engine reads a source (a Seurat
# or SingleCellExperiment object, an h5ad or h5mu file, a SpatialData store)
# through one object, `eng_source()`, and never converts it to another kind of
# object first. An adapter only fetches: what the source holds, as it holds it.
# Normalising (missing values, level order, frames) is the CNX writer's job.
#
# `probe()` reads no object: it says what can be known from the path alone.
# Every other method opens the source the first time it is called and keeps it
# until `release()`.
#
# What the methods return:
#
# * `cell_names()`: character, in the source's order.
# * `meta()`: a data frame, one row per cell in that order, row names dropped.
# * `embeddings()`: a named list of numeric matrices with the cell names as row
#   names (they may cover fewer cells than the source has).
# * `layers()`: `list(default_assay, assays = list(<assay> = list(class,
#   layers, logical, features)))`: the physical layers of each assay, and the
#   logical names they can be joined to (a split layer `counts.1`, `counts.2`
#   gives `counts`).
# * `expression(assay, layer, as)`: a `dgCMatrix`, features x cells, with both
#   dimnames, columns in the order of `cell_names()`; or, for a file whose
#   matrix is too large for memory, a streaming source (spec 6.3,
#   `cnx_cell_source`). The layer actually read is the attribute `layer`. `as`
#   ("auto", "memory", "stream") only matters to the h5ad adapter.
# * `spatial()`: a list of sections, each `list(name, cells, xy, y_axis,
#   images, boundaries, molecules, from)`, the arguments of the writer's
#   `add_section()` (`xy` is an n x 2 matrix in the frame `y_axis` names; an
#   image is `list(file, label, affine)` with a file on disk; `from` says
#   where the coordinates come from). `split_by` names a column of the cell
#   data that divides coordinates held in one table into sections (an object
#   whose sections are images, like Seurat's, ignores it).
# * `misc()`: the source's free-form results as a list (marker genes, trees,
#   tables of most expressed genes, trajectories, immune repertoires, ...);
#   `trajectories()`, `immune()`, `hla()`, `trekker()`, `extra()`, `tables()`
#   and `group_colors()` pick from it.

ENG_SOURCE_FORMATS <- c(
  "seurat_rds",
  "seurat_qs2",
  "sce_rds",
  "sce_qs2",
  "h5ad",
  "h5mu",
  "spatialdata"
)

#' The kind of container a path is
#'
#' By the name only; nothing is opened.
#' @return `"rds"`, `"qs2"`, `"h5ad"`, `"h5mu"` or `"spatialdata"`.
#' @noRd
eng_source_container <- function(path) {
  ext <- tolower(tools::file_ext(sub("[/\\\\]+$", "", path)))
  out <- switch(
    ext,
    rds = "rds",
    qs2 = "qs2",
    h5ad = "h5ad",
    h5mu = "h5mu",
    zarr = "spatialdata",
    zip = "spatialdata",
    NULL
  )
  if (is.null(out)) {
    eng_abort(
      sprintf(
        "cannot tell what %s is; the sources are .rds, .qs2, .h5ad, .h5mu and SpatialData (.zarr, .zip)",
        basename(path)
      ),
      class = "eng_unknown_format"
    )
  }
  out
}

#' Open a source
#'
#' @param x A path (file, or a directory for a Zarr store), or an object in
#'   memory.
#' @param format One of `ENG_SOURCE_FORMATS` when the caller knows it (a recipe
#'   does); checked against what the source turns out to be.
#' @return An `eng_source`: an environment of methods, see the top of this
#'   file.
#' @noRd
eng_source <- function(x, format = NULL) {
  if (!is.null(format)) {
    if (
      !is.character(format) ||
        length(format) != 1L ||
        !format %in% ENG_SOURCE_FORMATS
    ) {
      eng_abort(
        sprintf(
          "`format` must be one of %s",
          paste(ENG_SOURCE_FORMATS, collapse = ", ")
        ),
        class = "eng_unknown_format"
      )
    }
  }
  is_path <- is.character(x) && length(x) == 1L && !is.na(x)
  if (is_path) {
    if (!file.exists(x)) {
      eng_abort(
        sprintf("the source %s does not exist", x),
        class = "eng_missing_source"
      )
    }
    container <- eng_source_container(x)
    if (!is.null(format) && !eng_format_fits(format, container)) {
      eng_abort(
        sprintf("%s is a .%s file, not %s", basename(x), container, format),
        class = "eng_format_mismatch"
      )
    }
  } else if (!inherits(x, c("Seurat", "SingleCellExperiment"))) {
    eng_abort(
      "a source is a path or an object (Seurat, SingleCellExperiment)",
      class = "eng_bad_source"
    )
  } else {
    container <- "object"
  }

  state <- new.env(parent = emptyenv())
  state$adapter <- NULL
  state$object <- if (is_path) NULL else x
  open <- function() {
    if (!is.null(state$adapter)) {
      return(state$adapter)
    }
    adapter <- if (!is_path) {
      eng_adapter(state$object)
    } else {
      switch(
        container,
        rds = ,
        qs2 = eng_adapter(eng_read_object(x, container)),
        h5ad = ,
        h5mu = eng_read_adapter(x, container),
        spatialdata = eng_spatialdata_adapter(x)
      )
    }
    if (!is.null(format) && is_path) {
      want <- format
      have <- eng_adapter_format(adapter, container)
      if (!identical(want, have)) {
        eng_abort(
          sprintf("%s holds %s, not %s", basename(x), have, want),
          class = "eng_format_mismatch"
        )
      }
    }
    state$adapter <- adapter
    adapter
  }

  src <- new.env(parent = emptyenv())
  class(src) <- "eng_source"
  src$probe <- function() {
    if (!is_path) {
      return(list(path = NULL, container = "object", bytes = NA_real_))
    }
    info <- file.info(x)
    list(
      path = normalizePath(x, winslash = "/"),
      container = container,
      is_dir = isTRUE(info$isdir),
      bytes = if (isTRUE(info$isdir)) NA_real_ else info$size,
      mtime = format(info$mtime, "%Y-%m-%dT%H:%M:%SZ", tz = "UTC")
    )
  }
  src$format <- function() eng_adapter_format(open(), container)
  src$kind <- function() open()$kind
  src$cell_names <- function() open()$cell_names()
  src$meta <- function() open()$meta()
  src$embeddings <- function() open()$embeddings()
  src$layers <- function() open()$layers()
  src$expression <- function(assay, layer, as = NULL) {
    if (is.null(as)) {
      open()$expression(assay, layer)
    } else {
      open()$expression(assay, layer, as = as)
    }
  }
  src$spatial <- function(split_by = NULL, reductions = NULL) {
    open()$spatial(split_by, reductions)
  }
  src$misc <- function() open()$misc()
  src$trajectories <- function() eng_nonempty(src$misc()[["trajectories"]])
  src$immune <- function() {
    m <- src$misc()
    list(
      unified = eng_nonempty(m[["immune_repertoire"]]),
      tcr = eng_nonempty(m[["tcr_data"]]),
      bcr = eng_nonempty(m[["bcr_data"]])
    )
  }
  src$hla <- function() {
    m <- src$misc()
    list(
      typing = eng_nonempty(m[["hla_typing"]]),
      source_type = m[["hla_typing_source_type"]]
    )
  }
  src$trekker <- function() eng_nonempty(src$misc()[["trekker"]])
  src$extra <- function() eng_nonempty(src$misc()[["extra_material"]])
  src$tables <- function() {
    m <- src$misc()
    keys <- c(
      "trees",
      "most_expressed_genes",
      "mean_expression",
      "marker_genes",
      "enriched_pathways"
    )
    out <- lapply(m[keys], eng_nonempty)
    names(out) <- keys
    out
  }
  src$group_colors <- function() eng_nonempty(src$misc()[["group_colors"]])
  src$release <- function() {
    state$adapter <- NULL
    if (is_path) {
      state$object <- NULL
    }
    invisible(NULL)
  }
  src
}

#' @export
print.eng_source <- function(x, ...) {
  p <- x$probe()
  cat("<eng_source>", p$container, if (!is.null(p$path)) basename(p$path), "\n")
  invisible(x)
}

# Any matrix as the sparse matrix the engine reads (a dense matrix, or another
# Matrix class, is converted; a delayed matrix is read into memory).
eng_as_dgc <- function(x) {
  if (inherits(x, "dgCMatrix")) {
    return(x)
  }
  methods::as(
    methods::as(methods::as(x, "dMatrix"), "generalMatrix"),
    "CsparseMatrix"
  )
}

eng_nonempty <- function(x) {
  if (is.null(x) || (is.list(x) && !length(x))) NULL else x
}

# What was read from a file is kept while a build runs in this process, so
# that the steps that each open the source (the checks before them, `probe`,
# `ingest`, `expression`) read the file once and not once each: the object of
# an `.rds` or `.qs2` file, or the adapter of an h5ad or h5mu file (its cell
# and gene data, which is what is slow to read). It is the last file read,
# found again by its path, size and modification time, and it is dropped when
# the build no longer needs it (`eng_read_cache_end()`). A worker that stays
# for the next steps of one source (`R/eng_jobs_session.R`) keeps it the same
# way.
eng_read_cache <- new.env(parent = emptyenv())
eng_read_cache$on <- FALSE

eng_read_cache_begin <- function() {
  eng_read_cache$on <- TRUE
  invisible(NULL)
}

eng_read_cache_end <- function() {
  eng_read_cache$on <- FALSE
  eng_read_cache$key <- NULL
  eng_read_cache$object <- NULL
  invisible(NULL)
}

# `make()` the value for the file, or what the last call kept when it was for
# the same file (`what` tells an object from an adapter).
eng_read_kept <- function(path, container, what, make) {
  info <- file.info(path)
  key <- paste(
    what,
    normalizePath(path, winslash = "/"),
    container,
    info$size,
    format(info$mtime, "%Y-%m-%d %H:%M:%OS6")
  )
  if (eng_read_cache$on && identical(eng_read_cache$key, key)) {
    return(eng_read_cache$object)
  }
  object <- make()
  if (eng_read_cache$on) {
    eng_read_cache$key <- key
    eng_read_cache$object <- object
  }
  object
}

eng_read_object <- function(path, container) {
  eng_read_kept(path, container, "object", function() {
    switch(
      container,
      rds = readRDS(path),
      qs2 = qs2::qs_read(path),
      eng_abort("not an R object file", class = "eng_bad_source")
    )
  })
}

eng_read_adapter <- function(path, container) {
  eng_read_kept(path, container, "adapter", function() {
    eng_h5_adapter(path, container)
  })
}

# Whether a recipe format can be what a container holds.
eng_format_fits <- function(format, container) {
  switch(
    container,
    rds = format %in% c("seurat_rds", "sce_rds"),
    qs2 = format %in% c("seurat_qs2", "sce_qs2"),
    identical(format, container)
  )
}

# The recipe's format string for an opened source.
eng_adapter_format <- function(adapter, container) {
  switch(
    adapter$kind,
    seurat = paste0("seurat_", if (container == "object") "rds" else container),
    sce = paste0("sce_", if (container == "object") "rds" else container),
    adapter$kind
  )
}

# The adapter for an object in memory.
eng_adapter <- function(object) {
  if (inherits(object, "Seurat")) {
    return(eng_seurat_adapter(object))
  }
  if (inherits(object, "SingleCellExperiment")) {
    return(eng_sce_adapter(object))
  }
  eng_abort(
    sprintf(
      "a source of class %s is not supported; use a Seurat or SingleCellExperiment object",
      paste(class(object), collapse = "/")
    ),
    class = "eng_bad_source"
  )
}
