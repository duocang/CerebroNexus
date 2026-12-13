# What the user hands to the Builder, and what becomes of it (spec 6.8, 6.11;
# capability list `features/builder-input.md` 1.1 and 1.2): a path is looked
# at, its format is told from the first bytes, and it becomes a data set of the
# recipe. Nothing here reads a matrix or opens an object; that is the queue's.
#
# A file the Builder does not read is refused with the reason, and no data
# set is made for it: the recipe has to name one of the seven formats of the
# schema, so there is nothing to put in its `source`.

# The package a format needs to be read (BI-S04). The HDF5 formats are not
# here: the package they need is the h5ad adapter's own business (it is a
# dependency of this package).
BAPP_FORMAT_PACKAGES <- c(
  seurat_qs2 = "qs2",
  sce_qs2 = "qs2",
  spatialdata = "arrow"
)

# The extensions the file dialog offers.
BAPP_SOURCE_EXTENSIONS <- c("rds", "qs2", "h5ad", "h5mu", "zip", "zarr")

# The first bytes of a file the formats are told by.
BAPP_HEAD_BYTES <- 4096L

bapp_refusal <- function(message) {
  structure(
    class = c("bapp_refused", "error", "condition"),
    list(message = message, call = NULL)
  )
}

bapp_refuse <- function(message) stop(bapp_refusal(message))

bapp_raw_at <- function(head, at, bytes) {
  length(head) >= at + length(bytes) - 1L &&
    identical(head[at:(at + length(bytes) - 1L)], as.raw(bytes))
}

# HDF5 puts its signature at the start of the file, or after a user block of
# 512, 1024 or 2048 bytes.
bapp_is_hdf5 <- function(head) {
  signature <- c(0x89, 0x48, 0x44, 0x46, 0x0d, 0x0a, 0x1a, 0x0a)
  any(vapply(
    c(1L, 513L, 1025L, 2049L),
    function(at) {
      bapp_raw_at(head, at, signature)
    },
    NA
  ))
}

# A MuData file's user block starts with "MuData".
bapp_is_mudata <- function(head) {
  bapp_raw_at(head, 1L, charToRaw("MuData"))
}

# R serialization, plain or compressed with gzip, bzip2, xz or zstd.
bapp_is_rds <- function(head) {
  bapp_raw_at(head, 1L, c(0x1f, 0x8b)) ||
    bapp_raw_at(head, 1L, charToRaw("BZh")) ||
    bapp_raw_at(head, 1L, c(0xfd, 0x37, 0x7a, 0x58, 0x5a, 0x00)) ||
    bapp_raw_at(head, 1L, c(0x28, 0xb5, 0x2f, 0xfd)) ||
    bapp_raw_at(head, 1L, c(0x58, 0x0a)) ||
    bapp_raw_at(head, 1L, c(0x41, 0x0a)) ||
    bapp_raw_at(head, 1L, c(0x41, 0x0d, 0x0a)) ||
    bapp_raw_at(head, 1L, c(0x42, 0x0a))
}

bapp_is_qs2 <- function(head) {
  bapp_raw_at(head, 1L, c(0x0b, 0x0e, 0x0a, 0xc1))
}

bapp_is_zip <- function(head) {
  bapp_raw_at(head, 1L, c(0x50, 0x4b, 0x03, 0x04)) ||
    bapp_raw_at(head, 1L, c(0x50, 0x4b, 0x05, 0x06))
}

bapp_supported_text <- function() {
  paste0(
    "The Builder reads .rds and .qs2 (a Seurat or SingleCellExperiment ",
    "object), .h5ad, .h5mu, and a SpatialData store (a .zarr folder or a ",
    ".zip of one)"
  )
}

#' The format of a source, from its first bytes
#'
#' The content decides when it can tell, and the extension only when it
#' cannot (BI-F01). A `.rds` file that holds a qs2 file is refused with that
#' said, because the engine opens a source by the name of its container.
#'
#' @param path A file or a folder.
#' @return One of the formats of the recipe's `source.format`. An `.rds` or
#'   `.qs2` file is `seurat_*` here: whether it holds a Seurat or a
#'   SingleCellExperiment object is told when it is opened (`probe`), which
#'   writes the right one into the recipe.
#' @noRd
bapp_sniff_format <- function(path) {
  name <- basename(sub("[/\\\\]+$", "", path))
  ext <- tolower(tools::file_ext(name))
  if (dir.exists(path)) {
    store <- identical(ext, "zarr") ||
      file.exists(file.path(path, ".zgroup")) ||
      file.exists(file.path(path, "zarr.json"))
    if (store) {
      return("spatialdata")
    }
    bapp_refuse(sprintf(
      "%s is a folder, and not a SpatialData store (those end in .zarr). %s.",
      name,
      bapp_supported_text()
    ))
  }
  if (!file.exists(path)) {
    bapp_refuse(sprintf("%s does not exist", path))
  }
  if (file.access(path, 4L) != 0L) {
    bapp_refuse(sprintf("%s cannot be read (check its permissions)", name))
  }
  head <- readBin(path, "raw", BAPP_HEAD_BYTES)
  if (!length(head)) {
    # nothing to tell it by: the issue list says the file is empty
    return(bapp_format_of_ext(ext, name))
  }
  if (bapp_is_qs2(head)) {
    if (!ext %in% c("qs2", "")) {
      bapp_refuse(sprintf(
        "%s holds a qs2 file but is called .%s; rename it to .qs2",
        name,
        ext
      ))
    }
    return("seurat_qs2")
  }
  if (bapp_is_hdf5(head)) {
    if (bapp_is_mudata(head) || identical(ext, "h5mu")) {
      return("h5mu")
    }
    if (identical(ext, "h5ad")) {
      return("h5ad")
    }
    bapp_refuse(sprintf(
      paste0(
        "%s is an HDF5 file the Builder cannot tell the kind of. Only AnnData ",
        "(.h5ad) and MuData (.h5mu) are read; loom, h5Seurat and 10x .h5 ",
        "files are not. Convert it to .h5ad (or save the object as .rds) ",
        "and add that"
      ),
      name
    ))
  }
  if (bapp_is_zip(head)) {
    return("spatialdata")
  }
  if (bapp_is_rds(head)) {
    if (identical(ext, "qs2")) {
      bapp_refuse(sprintf(
        "%s is called .qs2 but is an R serialization file; rename it to .rds",
        name
      ))
    }
    return("seurat_rds")
  }
  bapp_format_of_ext(ext, name, known = FALSE)
}

# The format the extension names, when the content says nothing; a file the
# Builder cannot place is refused with what it reads.
bapp_format_of_ext <- function(ext, name, known = TRUE) {
  format <- switch(
    ext,
    rds = "seurat_rds",
    qs2 = "seurat_qs2",
    h5ad = "h5ad",
    h5mu = "h5mu",
    zip = "spatialdata",
    NULL
  )
  if (is.null(format) || !known) {
    bapp_refuse(sprintf(
      "%s is not in a format the Builder reads%s. %s.",
      name,
      if (nzchar(ext)) sprintf(" (.%s)", ext) else "",
      bapp_supported_text()
    ))
  }
  format
}

#' The roots a typed path may be under
#'
#' A path typed or pasted (not chosen in the system dialog, which is the
#' user's own act on their own machine) must be under one of these (spec 6.13).
#' `~` and the folders the recipe already reads from.
#' @noRd
bapp_read_roots <- function(recipe = NULL) {
  roots <- getOption("cerebro.builder.read_roots", NULL)
  if (is.null(roots)) {
    roots <- path.expand("~")
  }
  from <- unlist(lapply(recipe$datasets, function(d) {
    if (!is.null(d$source$path) && identical(d$source$kind, "file")) {
      dirname(d$source$path)
    }
  }))
  unique(normalizePath(
    c(roots, from),
    winslash = "/",
    mustWork = FALSE
  ))
}

# Whether `path` is inside `root`, after both are resolved.
bapp_path_under <- function(path, root) {
  path <- normalizePath(path, winslash = "/", mustWork = FALSE)
  root <- sub("/+$", "", normalizePath(root, winslash = "/", mustWork = FALSE))
  identical(tolower(path), tolower(root)) ||
    startsWith(tolower(path), tolower(paste0(root, "/")))
}

#' A source of the recipe from a path
#'
#' @return `list(kind = "file", path, format, identity)`; a refusal (an error
#'   of class `bapp_refused`) when the Builder does not read it.
#' @noRd
bapp_source_from_path <- function(path) {
  if (
    !is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path)
  ) {
    bapp_refuse("a path is needed")
  }
  path <- normalizePath(path.expand(path), winslash = "/", mustWork = FALSE)
  format <- bapp_sniff_format(path)
  list(
    kind = "file",
    path = path,
    format = format,
    identity = eng_identity(path)
  )
}

#' The state of a source as the issue list wants it
#'
#' What the file system says (`eng_source_state()`), and whether the package
#' the format needs is installed (BI-S04).
#' @noRd
bapp_source_state <- function(source, read_before = FALSE) {
  state <- eng_source_state(source, read_before = read_before)
  if (!identical(state$state, "ok")) {
    return(state)
  }
  pkg <- BAPP_FORMAT_PACKAGES[source$format %||% ""]
  if (!is.na(pkg) && !requireNamespace(unname(pkg), quietly = TRUE)) {
    return(list(state = "missing_package", detail = unname(pkg)))
  }
  state
}

# The next data set id: one past the highest in use.
bapp_next_id <- function(recipe) {
  ids <- vapply(recipe$datasets, function(d) d$id, "")
  n <- suppressWarnings(as.integer(sub("^d", "", ids)))
  n <- n[!is.na(n)]
  sprintf("d%02d", if (length(n)) max(n) + 1L else 1L)
}
