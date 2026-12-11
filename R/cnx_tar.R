# The single-file form of a data set (spec 4.12): `<name>.cnx.tar`, an
# uncompressed tar of the directory with the paths of the resources as they are
# (no directory in front). It is for copying, handing out and uploading; to read
# it, it is unpacked once into a cache directory named by the fingerprint.

CNX_TAR_MANIFEST <- "manifest.json"

# The cache the packed data sets are unpacked into.
cnx_cache_dir <- function() {
  getOption(
    "cerebro.cnx_cache",
    file.path(tools::R_user_dir("CerebroNexus", "cache"), "cnx")
  )
}

# A name inside the tar is safe when it stays inside the directory.
cnx_tar_check_names <- function(names, file) {
  bad <- names[
    !nzchar(names) |
      startsWith(names, "/") |
      grepl("^[A-Za-z]:", names) |
      grepl("(^|/)\\.\\.(/|$)", names) |
      grepl("\\\\", names)
  ]
  if (length(bad)) {
    cnx_abort(
      sprintf(
        "%s has a path that leaves the data set: %s",
        file,
        paste(utils::head(bad, 3), collapse = ", ")
      ),
      class = "cnx_bad_tar"
    )
  }
  invisible(names)
}

cnx_tar_names <- function(file) {
  if (!file.exists(file)) {
    cnx_abort(sprintf("%s does not exist", file), class = "cnx_not_a_dataset")
  }
  names <- tryCatch(
    utils::untar(file, list = TRUE, tar = "internal"),
    error = function(e) {
      cnx_abort(
        sprintf("%s is not a tar file: %s", file, conditionMessage(e)),
        class = "cnx_bad_tar"
      )
    }
  )
  # a directory entry ends in a slash; only files count
  names <- names[!endsWith(names, "/")]
  cnx_tar_check_names(names, file)
  names
}

#' Pack a CNX data set into one file
#'
#' @param dir A `.cnx` directory.
#' @param file The tar file to write; by default the directory's path with
#'   `.tar` added (`x.cnx` becomes `x.cnx.tar`).
#' @return The path of the file.
#' @export
packCerebro <- function(dir, file = NULL) {
  if (!dir.exists(dir) || !file.exists(file.path(dir, CNX_TAR_MANIFEST))) {
    cnx_abort(
      sprintf("%s is not a CNX data set", dir),
      class = "cnx_not_a_dataset"
    )
  }
  dir <- normalizePath(dir, winslash = "/", mustWork = TRUE)
  if (is.null(file)) {
    file <- paste0(dir, ".tar")
  }
  if (file.exists(file)) {
    cnx_abort(
      sprintf("%s exists already", file),
      class = "cnx_exists"
    )
  }
  files <- sort(
    list.files(dir, recursive = TRUE, all.files = TRUE),
    method = "radix"
  )
  tmp <- paste0(file, ".part-", Sys.getpid())
  on.exit(unlink(tmp), add = TRUE)
  old <- setwd(dir)
  tryCatch(
    utils::tar(tmp, files = files, compression = "none", tar = "internal"),
    finally = setwd(old)
  )
  if (!file.rename(tmp, file)) {
    cnx_abort(sprintf("cannot write %s", file), class = "cnx_publish")
  }
  normalizePath(file, winslash = "/", mustWork = TRUE)
}

# Unpack into a fresh directory next to `dir`, then rename it into place.
cnx_untar_to <- function(file, dir) {
  names <- cnx_tar_names(file)
  if (!CNX_TAR_MANIFEST %in% names) {
    cnx_abort(
      sprintf("%s holds no manifest.json; it is not a CNX data set", file),
      class = "cnx_not_a_dataset"
    )
  }
  parent <- dirname(dir)
  dir.create(parent, recursive = TRUE, showWarnings = FALSE)
  tmp <- tempfile(pattern = ".unpack-", tmpdir = parent)
  dir.create(tmp)
  on.exit(unlink(tmp, recursive = TRUE), add = TRUE)
  utils::untar(file, exdir = tmp, tar = "internal")
  missing <- names[!file.exists(file.path(tmp, names))]
  if (length(missing)) {
    cnx_abort(
      sprintf("%s: %s did not unpack", file, missing[1]),
      class = "cnx_bad_tar"
    )
  }
  if (!file.rename(tmp, dir)) {
    # another process unpacked the same data set first: use its directory
    if (!file.exists(file.path(dir, CNX_TAR_MANIFEST))) {
      cnx_abort(
        sprintf("cannot rename the unpacked files to %s", dir),
        class = "cnx_publish"
      )
    }
  }
  invisible(dir)
}

#' Unpack a packed CNX data set
#'
#' @param file A `.cnx.tar` file.
#' @param dir The directory to unpack into, which must not exist; by default
#'   the file's path without `.tar`.
#' @return The directory.
#' @export
unpackCerebro <- function(file, dir = NULL) {
  if (is.null(dir)) {
    if (!grepl("\\.tar$", file)) {
      cnx_abort(
        "give `dir`: the file name does not end in .tar",
        class = "cnx_bad_path"
      )
    }
    dir <- sub("\\.tar$", "", file)
  }
  if (file.exists(dir)) {
    cnx_abort(sprintf("%s exists already", dir), class = "cnx_exists")
  }
  cnx_untar_to(file, dir)
  normalizePath(dir, winslash = "/", mustWork = TRUE)
}

# The directory a path stands for: a directory as it is; a tar file unpacked
# once into the cache, in a directory named by the fingerprint (the same tar,
# or another one with the same manifest, is not unpacked again).
cnx_resolve_dataset <- function(path) {
  if (!is.character(path) || length(path) != 1L || is.na(path)) {
    cnx_abort("`path` must be one path", class = "cnx_bad_path")
  }
  if (dir.exists(path)) {
    return(normalizePath(path, winslash = "/", mustWork = TRUE))
  }
  if (!file.exists(path)) {
    cnx_abort(
      sprintf("%s does not exist", path),
      class = "cnx_not_a_dataset"
    )
  }
  names <- cnx_tar_names(path)
  if (!CNX_TAR_MANIFEST %in% names) {
    cnx_abort(
      sprintf("%s holds no manifest.json; it is not a CNX data set", path),
      class = "cnx_not_a_dataset"
    )
  }
  probe <- tempfile("cnx-manifest-")
  dir.create(probe)
  on.exit(unlink(probe, recursive = TRUE), add = TRUE)
  utils::untar(path, files = CNX_TAR_MANIFEST, exdir = probe, tar = "internal")
  md5 <- unname(tools::md5sum(file.path(probe, CNX_TAR_MANIFEST)))
  dir <- file.path(cnx_cache_dir(), paste0(CNX_FINGERPRINT_PREFIX, md5))
  if (!file.exists(file.path(dir, CNX_TAR_MANIFEST))) {
    cnx_untar_to(path, dir)
  }
  normalizePath(dir, winslash = "/", mustWork = TRUE)
}
