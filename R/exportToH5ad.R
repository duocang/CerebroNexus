## Native h5ad (AnnData) writer ---------------------------------------------------
##
## The reverse of readH5adAsSCE(): a Cerebro object is written to the AnnData
## on-disk format (encoding-version 0.1/0.2) with rhdf5, so no Python is
## involved and the file opens with anndata/scanpy as it is.
##
## rhdf5 notes that shape this file (checked against h5py):
##   * a logical vector is written as int8, but anndata needs an HDF5 enum
##     named FALSE/TRUE (what h5py calls bool), so booleans are written through
##     the low-level API with an enum type and a raw (1 byte/element) buffer;
##   * strings must be variable-length UTF-8, attributes scalar where AnnData
##     reads a scalar;
##   * an R matrix of dim (r, c) lands as an HDF5 dataset of shape (c, r), so
##     cells x dims embeddings are written transposed.

#' @keywords internal
#' @noRd
.h5adPutAttrs <- function(file, path, scalars = list(), arrays = list()) {
  fid <- rhdf5::H5Fopen(file)
  on.exit(rhdf5::H5Fclose(fid), add = TRUE)
  target <- rhdf5::H5Oopen(fid, path)
  on.exit(rhdf5::H5Oclose(target), add = TRUE, after = FALSE)
  for (name in names(scalars)) {
    value <- scalars[[name]]
    if (is.character(value)) {
      rhdf5::h5writeAttribute(
        enc2utf8(value),
        target,
        name,
        encoding = "UTF-8",
        variableLengthString = TRUE,
        asScalar = TRUE
      )
    } else {
      rhdf5::h5writeAttribute(as.integer(value), target, name, asScalar = TRUE)
    }
  }
  for (name in names(arrays)) {
    value <- arrays[[name]]
    if (is.character(value)) {
      rhdf5::h5writeAttribute(
        enc2utf8(value),
        target,
        name,
        encoding = "UTF-8",
        variableLengthString = TRUE
      )
    } else {
      rhdf5::h5writeAttribute(as.integer(value), target, name)
    }
  }
  invisible(TRUE)
}

#' @keywords internal
#' @noRd
.h5adPutGroup <- function(file, path, type, version, ...) {
  rhdf5::h5createGroup(file, path)
  .h5adPutAttrs(
    file,
    path,
    scalars = c(
      list(`encoding-type` = type, `encoding-version` = version),
      list(...)
    )
  )
}

#' @keywords internal
#' @noRd
.h5adPutStrings <- function(file, path, x, type = "string-array") {
  rhdf5::h5write(
    enc2utf8(as.character(x)),
    file,
    path,
    variableLengthString = TRUE,
    encoding = "UTF-8"
  )
  .h5adPutAttrs(
    file,
    path,
    scalars = list(`encoding-type` = type, `encoding-version` = "0.2.0")
  )
}

#' @keywords internal
#' @noRd
.h5adPutArray <- function(file, path, x) {
  rhdf5::h5write(x, file, path)
  .h5adPutAttrs(
    file,
    path,
    scalars = list(`encoding-type` = "array", `encoding-version` = "0.2.0")
  )
}

#' Chunked, compressed 1-d dataset: avoids one chunk the size of the whole
#' array, so the matrix can be read in slices.
#' @keywords internal
#' @noRd
.h5adPutVector <- function(file, path, x, storage.mode) {
  rhdf5::h5createDataset(
    file,
    path,
    dims = length(x),
    storage.mode = storage.mode,
    chunk = max(1L, min(length(x), 65536L)),
    level = 1L
  )
  rhdf5::h5write(x, file, path)
}

#' AnnData reads a bool only from an HDF5 enum with the members FALSE / TRUE.
#' @keywords internal
#' @noRd
.h5adPutBool <- function(file, path, x, encode = TRUE) {
  fid <- rhdf5::H5Fopen(file)
  on.exit(rhdf5::H5Fclose(fid), add = TRUE)
  tid <- rhdf5::H5Tenum_create("H5T_STD_I8LE")
  rhdf5::H5Tenum_insert(tid, "FALSE", 0L)
  rhdf5::H5Tenum_insert(tid, "TRUE", 1L)
  space <- rhdf5::H5Screate_simple(length(x))
  on.exit(rhdf5::H5Sclose(space), add = TRUE, after = FALSE)
  dataset <- rhdf5::H5Dcreate(fid, path, tid, space)
  on.exit(rhdf5::H5Dclose(dataset), add = TRUE, after = FALSE)
  rhdf5::H5Dwrite(
    dataset,
    as.raw(as.integer(x)),
    h5type = tid,
    h5spaceMem = space
  )
  if (encode) {
    .h5adPutAttrs(
      file,
      path,
      scalars = list(`encoding-type` = "array", `encoding-version` = "0.2.0")
    )
  }
  invisible(TRUE)
}

#' @keywords internal
#' @noRd
.h5adPutCategorical <- function(file, path, x) {
  x <- if (is.factor(x)) x else factor(as.character(x))
  .h5adPutGroup(
    file,
    path,
    "categorical",
    "0.2.0",
    ordered = is.ordered(x)
  )
  codes <- as.integer(x) - 1L
  codes[is.na(codes)] <- -1L
  rhdf5::h5write(codes, file, paste0(path, "/codes"))
  rhdf5::h5write(
    enc2utf8(levels(x)),
    file,
    paste0(path, "/categories"),
    variableLengthString = TRUE,
    encoding = "UTF-8"
  )
  .h5adPutAttrs(
    file,
    paste0(path, "/categories"),
    scalars = list(
      `encoding-type` = "string-array",
      `encoding-version` = "0.2.0"
    )
  )
  invisible(TRUE)
}

#' @keywords internal
#' @noRd
.h5adPutNullable <- function(file, path, values, mask, type) {
  .h5adPutGroup(file, path, type, "0.1.0")
  if (identical(type, "nullable-boolean")) {
    .h5adPutBool(file, paste0(path, "/values"), values, encode = FALSE)
  } else {
    rhdf5::h5write(values, file, paste0(path, "/values"))
  }
  .h5adPutBool(file, paste0(path, "/mask"), mask, encode = FALSE)
  invisible(TRUE)
}

#' Write one obs/uns table column in the matching AnnData encoding. Returns
#' FALSE when the column type has no AnnData counterpart (it is skipped).
#' @keywords internal
#' @noRd
.h5adPutColumn <- function(file, path, x) {
  if (inherits(x, c("Date", "POSIXt"))) {
    x <- as.character(x)
  }
  if (is.factor(x)) {
    .h5adPutCategorical(file, path, x)
  } else if (is.character(x)) {
    if (anyNA(x) || length(unique(x)) <= length(x) / 2) {
      .h5adPutCategorical(file, path, x)
    } else {
      .h5adPutStrings(file, path, x)
    }
  } else if (is.logical(x)) {
    if (anyNA(x)) {
      .h5adPutNullable(
        file,
        path,
        ifelse(is.na(x), FALSE, x),
        is.na(x),
        "nullable-boolean"
      )
    } else {
      .h5adPutBool(file, path, x)
    }
  } else if (is.integer(x)) {
    if (anyNA(x)) {
      .h5adPutNullable(
        file,
        path,
        ifelse(is.na(x), 0L, x),
        is.na(x),
        "nullable-integer"
      )
    } else {
      .h5adPutArray(file, path, x)
    }
  } else if (is.numeric(x)) {
    .h5adPutArray(file, path, as.double(x))
  } else {
    return(FALSE)
  }
  TRUE
}

#' Write a data.frame as an AnnData dataframe group. Returns the names of the
#' columns that were written.
#' @keywords internal
#' @noRd
.h5adPutDataFrame <- function(file, path, index, columns) {
  names(columns) <- gsub("/", "_", names(columns), fixed = TRUE)
  names(columns) <- make.unique(names(columns))
  written <- character()
  .h5adPutGroup(file, path, "dataframe", "0.2.0")
  .h5adPutStrings(file, paste0(path, "/_index"), index)
  for (name in names(columns)) {
    ok <- tryCatch(
      .h5adPutColumn(file, paste0(path, "/", name), columns[[name]]),
      error = function(e) FALSE
    )
    if (isTRUE(ok)) {
      written <- c(written, name)
    }
  }
  .h5adPutAttrs(
    file,
    path,
    scalars = list(`_index` = "_index"),
    arrays = list(`column-order` = written)
  )
  written
}

#' @keywords internal
#' @noRd
.h5adProjectionName <- function(name) {
  name <- gsub("[^A-Za-z0-9._-]", "_", name)
  if (tolower(name) %in% c("pca", "umap", "tsne")) {
    paste0("X_", tolower(name))
  } else {
    paste0("X_", name)
  }
}

#' A single number as a true scalar dataset, which is how scanpy stores
#' scale factors and what its plotting code expects (a length-1 vector breaks
#' it).
#' @keywords internal
#' @noRd
.h5adPutScalar <- function(file, path, value) {
  handle <- rhdf5::H5Fopen(file)
  on.exit(rhdf5::H5Fclose(handle), add = TRUE)
  space <- rhdf5::H5Screate("H5S_SCALAR")
  on.exit(rhdf5::H5Sclose(space), add = TRUE, after = FALSE)
  dataset <- rhdf5::H5Dcreate(handle, path, "H5T_NATIVE_DOUBLE", space)
  on.exit(rhdf5::H5Dclose(dataset), add = TRUE, after = FALSE)
  rhdf5::H5Dwrite(dataset, as.double(value))
  invisible(NULL)
}

#' The picture file of a section's picture as an array of the first three
#' channels (height x width x channel, values 0 to 1), or `NULL` when it cannot
#' be read.
#' @keywords internal
#' @noRd
.h5adReadPicture <- function(file) {
  head <- readBin(file, "raw", 4L)
  array <- if (identical(head[1:2], as.raw(c(0xff, 0xd8)))) {
    if (requireNamespace("jpeg", quietly = TRUE)) jpeg::readJPEG(file)
  } else if (requireNamespace("png", quietly = TRUE)) {
    png::readPNG(file)
  }
  if (is.null(array) || length(dim(array)) < 2L) {
    return(NULL)
  }
  if (length(dim(array)) == 2L) {
    array <- array(array, c(dim(array), 3L))
  }
  array[,, seq_len(min(3L, dim(array)[[3L]])), drop = FALSE]
}

#' Spatial coordinates into obsm["spatial"] and tissue pictures into
#' uns["spatial"][<library>], as scanpy and squidpy keep them.
#'
#' Each section is a library; cells outside every section get NaN coordinates.
#' The file keeps coordinates with y counting downwards, which is how scanpy
#' keeps Visium pixel rows, so they are written as they are. A picture is
#' written with the scale factor that maps its pixels onto the coordinates (the
#' inverse of the width of a pixel in the affine). scanpy also wants the spot
#' diameter; the file does not record it, so it is estimated as 55/100 of the
#' median distance to the nearest neighbouring spot, the Visium geometry.
#' @return Character vector of what could not be written.
#' @keywords internal
#' @noRd
.h5adPutSpatial <- function(stage, ds, cells) {
  notes <- character()
  coordinates <- matrix(NA_real_, nrow = length(cells), ncol = 2L)
  libraries <- list()
  for (name in ds$section_names()) {
    section <- ds$section(name)
    index <- as.integer(section$rows) + 1L
    coordinates[index, ] <- section$xy
    libraries[[name]] <- list(
      xy = section$xy,
      pictures = section$entry$images
    )
  }
  if (!length(libraries)) {
    return(notes)
  }
  .h5adPutArray(stage, "obsm/spatial", t(coordinates))

  .h5adPutGroup(stage, "uns/spatial", "dict", "0.1.0")
  for (library in names(libraries)) {
    base <- paste0("uns/spatial/", gsub("/", "_", library, fixed = TRUE))
    .h5adPutGroup(stage, base, "dict", "0.1.0")
    .h5adPutGroup(stage, paste0(base, "/images"), "dict", "0.1.0")
    .h5adPutGroup(stage, paste0(base, "/scalefactors"), "dict", "0.1.0")
    spots <- libraries[[library]]$xy
    if (nrow(spots) > 1L) {
      nearest <- vapply(
        seq_len(min(nrow(spots), 2000L)),
        function(i) {
          d <- sqrt(
            (spots[, 1L] - spots[i, 1L])^2 + (spots[, 2L] - spots[i, 2L])^2
          )
          min(d[-i])
        },
        numeric(1)
      )
      .h5adPutScalar(
        stage,
        paste0(base, "/scalefactors/spot_diameter_fullres"),
        0.55 * stats::median(nearest)
      )
    }
    for (picture in libraries[[library]]$pictures) {
      label <- gsub("/", "_", picture$label, fixed = TRUE)
      array <- tryCatch(
        .h5adReadPicture(ds$resource_path(picture$levels[[1L]]$res)),
        error = function(e) NULL
      )
      width <- as.numeric(unlist(picture$affine))[[1L]]
      if (is.null(array) || !is.finite(width) || width <= 0) {
        notes <- c(notes, paste0("picture ", library, "/", label))
        next
      }
      ## HDF5 holds (height, width, channel) row-major; rhdf5 reverses dimensions
      path <- paste0(base, "/images/", label)
      stored <- aperm(array, c(3L, 2L, 1L))
      storage.mode(stored) <- "double"
      stored <- round(stored * 255)
      rhdf5::h5createDataset(
        stage,
        path,
        dims = dim(stored),
        H5type = "H5T_NATIVE_UINT8",
        level = 1L,
        chunk = pmin(dim(stored), c(dim(stored)[[1L]], 256L, 256L))
      )
      rhdf5::h5write(stored, stage, path)
      .h5adPutAttrs(
        stage,
        path,
        scalars = list(`encoding-type` = "array", `encoding-version` = "0.2.0")
      )
      .h5adPutScalar(
        stage,
        paste0(base, "/scalefactors/tissue_", label, "_scalef"),
        1 / width
      )
    }
  }
  notes
}

#' The marker tables of a data set, as `method -> grouping column -> table`
#' (the table has one row per gene and group level, with the group's column).
#' @keywords internal
#' @noRd
.h5adMarkerTables <- function(ds) {
  out <- list()
  for (t in ds$manifest$tables) {
    if (!identical(t$kind, "marker_genes")) {
      next
    }
    table <- ds$read(t$res)
    if (is.data.frame(table)) {
      out[[as.character(t$key$method)]][[as.character(t$key$group)]] <- table
    }
  }
  out
}

#' Export a CNX data set to AnnData (h5ad)
#'
#' @description
#' Writes the contents of a `.cnx` data set as an `.h5ad` file that anndata and
#' scanpy open directly, closing the loop with [convertH5adToCerebro()]. It is
#' written natively with rhdf5, without Python.
#'
#' @details
#' The mapping is:
#' \itemize{
#'   \item the expression becomes `X`, stored as a CSR matrix of cells x genes.
#'     The file keeps genes x cells blocks; the CSC of genes x cells is the CSR
#'     of cells x genes as it is, so no data are rearranged. It is loaded into
#'     memory as a sparse matrix.
#'   \item the cell metadata becomes `obs`: categories as categoricals (with the
#'     colours in `uns["<column>_colors"]`), the other columns in their own
#'     types (missing values as nullable arrays or `NaN`).
#'   \item projections become `obsm`: `UMAP` is `X_umap`, `TSNE` is `X_tsne`,
#'     `PCA` is `X_pca`, others `X_<name>`.
#'   \item spatial sections become `obsm["spatial"]` (`NaN` for cells outside
#'     every section) and, per section, `uns["spatial"][<library>]` with its
#'     pictures and scale factors, so scanpy and squidpy can draw them; the spot
#'     diameter scanpy wants is estimated from the spot spacing.
#'   \item marker gene tables are stored as data frames under
#'     `uns["cerebro"]["marker_genes"]`, which [readH5adAsSCE()] reads back.
#' }
#' Immune repertoires, trajectories, HLA typing, trees, enriched pathways and
#' extra material have no AnnData counterpart here and are not exported; a
#' message names what was left out. The file is written to a private temporary
#' file and moved into place only when complete.
#'
#' @param input The path of a `.cnx` data set.
#' @param file Output `.h5ad` path.
#' @param overwrite Replace an existing `file`; default `FALSE`.
#' @param verbose Report what was left out.
#'
#' @return `file`, invisibly.
#'
#' @seealso [convertH5adToCerebro()], [readH5adAsSCE()]
#'
#' @md
#' @export
exportToH5ad <- function(input, file, overwrite = FALSE, verbose = FALSE) {
  .h5adRequire()
  if (
    !is.character(file) ||
      length(file) != 1L ||
      is.na(file) ||
      !nzchar(file)
  ) {
    stop("`file` must be one non-empty output path.", call. = FALSE)
  }
  if (dir.exists(file)) {
    stop(
      "`file` points to a directory, not a .h5ad path: ",
      file,
      call. = FALSE
    )
  }
  if (file.exists(file) && !isTRUE(overwrite)) {
    stop("`file` already exists; use overwrite = TRUE: ", file, call. = FALSE)
  }
  if (!is.character(input) || length(input) != 1L || !dir.exists(input)) {
    stop("`input` must be the path of a .cnx data set.", call. = FALSE)
  }
  ds <- cnx_open_dataset(input)
  cells <- ds$cell_names()
  genes <- ds$gene_names()
  if (!length(genes)) {
    stop("The data set has no expression to export.", call. = FALSE)
  }
  matrix <- ds$expression(genes, form = "sparse")
  n_cells <- ncol(matrix)
  n_genes <- nrow(matrix)

  names_meta <- ds$meta_names()
  columns <- as.list(ds$meta_table(names_meta))
  names(columns) <- names_meta

  dir.create(dirname(file), recursive = TRUE, showWarnings = FALSE)
  stage <- tempfile(
    pattern = ".h5ad-stage-",
    tmpdir = dirname(file),
    fileext = ".h5ad"
  )
  on.exit(unlink(stage, force = TRUE), add = TRUE)
  rhdf5::h5createFile(stage)
  .h5adPutAttrs(
    stage,
    "/",
    scalars = list(`encoding-type` = "anndata", `encoding-version` = "0.1.0")
  )

  ## X: the CSC of genes x cells is the CSR of cells x genes, slot for slot
  .h5adPutGroup(stage, "X", "csr_matrix", "0.1.0")
  .h5adPutAttrs(stage, "X", arrays = list(shape = c(n_cells, n_genes)))
  if (!length(matrix@x)) {
    stop("The expression matrix has no non-zero values.", call. = FALSE)
  }
  .h5adPutVector(stage, "X/data", as.double(matrix@x), "double")
  .h5adPutVector(stage, "X/indices", as.integer(matrix@i), "integer")
  rhdf5::h5write(as.integer(matrix@p), stage, "X/indptr")

  skipped <- character()
  obs_written <- .h5adPutDataFrame(stage, "obs", cells, columns)
  dropped <- setdiff(gsub("/", "_", names(columns), fixed = TRUE), obs_written)
  if (length(dropped)) {
    skipped <- c(
      skipped,
      paste0(
        "obs columns without an AnnData type: ",
        paste(dropped, collapse = ", ")
      )
    )
  }

  ## AnnData requires a column-order attribute and rhdf5 cannot write an empty
  ## one, so var carries scanpy's conventional gene_symbols column.
  .h5adPutDataFrame(stage, "var", genes, list(gene_symbols = genes))

  .h5adPutGroup(stage, "obsm", "dict", "0.1.0")
  for (projection in ds$projection_names()) {
    embedding <- as.matrix(ds$projection(projection))
    .h5adPutArray(
      stage,
      paste0("obsm/", .h5adProjectionName(projection)),
      t(unname(embedding))
    )
  }

  .h5adPutGroup(stage, "uns", "dict", "0.1.0")

  ## category colours, as scanpy keeps them: uns[<column>_colors], one per level
  ## in the order of the categories written to obs
  for (entry in ds$manifest$meta) {
    name <- entry$name
    colors <- unlist(entry$colors)
    if (
      !identical(entry$kind, "categorical") ||
        !length(colors) ||
        !gsub("/", "_", name, fixed = TRUE) %in% obs_written
    ) {
      next
    }
    colors[is.na(colors)] <- "#898989"
    .h5adPutStrings(stage, paste0("uns/", name, "_colors"), unname(colors))
  }

  spatial_notes <- .h5adPutSpatial(stage, ds, cells)

  markers <- .h5adMarkerTables(ds)
  if (length(markers)) {
    .h5adPutGroup(stage, "uns/cerebro", "dict", "0.1.0")
    .h5adPutGroup(stage, "uns/cerebro/marker_genes", "dict", "0.1.0")
    for (method in names(markers)) {
      method_path <- paste0(
        "uns/cerebro/marker_genes/",
        gsub("/", "_", method, fixed = TRUE)
      )
      .h5adPutGroup(stage, method_path, "dict", "0.1.0")
      for (group in names(markers[[method]])) {
        table <- markers[[method]][[group]]
        if (nrow(table)) {
          .h5adPutDataFrame(
            stage,
            paste0(method_path, "/", gsub("/", "_", group, fixed = TRUE)),
            as.character(seq_len(nrow(table)) - 1L),
            as.list(table)
          )
        }
      }
    }
  }

  ## what AnnData has no place for here
  m <- ds$manifest
  has <- function(x) !is.null(x) && length(x) > 0L
  left_out <- c(
    if (has(m$immune)) "immune repertoire",
    if (has(m$hla)) "HLA typing",
    if (has(m$trajectories)) "trajectories",
    if (has(m$trekker)) "Trekker",
    if (has(m$expression) && length(m$expression) > 1L) {
      "expression spaces other than the first"
    },
    skipped,
    spatial_notes
  )
  other_tables <- setdiff(
    unique(vapply(m$tables %||% list(), function(t) t$kind, "")),
    "marker_genes"
  )
  if (length(other_tables)) {
    left_out <- c(
      left_out,
      paste0("tables: ", paste(other_tables, collapse = ", "))
    )
  }
  if (length(left_out) && isTRUE(verbose)) {
    message(
      "[INFO] Not exported to h5ad: ",
      paste(left_out, collapse = "; "),
      "."
    )
  }

  ## publish: replace only once the new file is complete
  backup <- NULL
  if (file.exists(file)) {
    backup <- paste0(file, ".bak-", Sys.getpid())
    if (!file.rename(file, backup)) {
      stop("Could not replace the existing file: ", file, call. = FALSE)
    }
  }
  if (!file.rename(stage, file)) {
    if (!is.null(backup)) {
      file.rename(backup, file)
    }
    stop("Could not move the finished file into place: ", file, call. = FALSE)
  }
  if (!is.null(backup)) {
    unlink(backup, force = TRUE)
  }
  invisible(file)
}
