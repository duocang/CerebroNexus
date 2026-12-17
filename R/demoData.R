## Demo files that are too large for the package tarball. They stay in the
## GitHub repository and are downloaded on request into the user cache. Paths
## are relative to the installed package root. The demo data sets are CNX data
## sets, each one file (`<name>.cnx.tar`); the other files are examples of the
## Builder.
##
## A file is downloaded from the release tag of the installed version
## (v<version>): the release workflow tags every version on master, and that
## tag holds exactly the files, sizes and MD5 sums listed here, because they
## come from the same commit. No tag is written down, so nothing changes when a
## version or a file changes. A version that is not released yet (a pull
## request, a development install) has no tag; it falls back to master, and
## the MD5 check still refuses any file that differs.
.demo_data_url_base <- "https://raw.githubusercontent.com/mihem/CerebroNexus/"
.demo_data_files <- data.frame(
  path = c(
    "extdata/examples/cnx/hla-dextramer.cnx.tar",
    "extdata/examples/cnx/xenium-mouse-brain.cnx.tar",
    "extdata/examples/cnx/visium-breast-crop.cnx.tar",
    "extdata/examples/cnx/trekker-4-tissues.cnx.tar",
    "extdata/examples/cnx/pbmc-tcr-bcr.cnx.tar",
    "extdata/examples/cnx/complete-viewer.cnx.tar",
    "builder/fixtures/trekker_spatial/trekker_4_tissues.qs2",
    "builder/fixtures/trekker_spatial/tissue_01_he.jpg",
    "builder/fixtures/trekker_spatial/tissue_02_he.jpg",
    "builder/fixtures/trekker_spatial/tissue_03_he.jpg",
    "builder/fixtures/trekker_spatial/tissue_04_he.jpg",
    "builder/fixtures/spatial_alignment/visium_breast_cancer.rds",
    "builder/fixtures/spatial_alignment/visium_breast_cancer_he.jpg",
    "builder/fixtures/xenium_mouse_brain/xenium_mouse_brain.rds",
    "builder/fixtures/xenium_mouse_brain/xenium_mouse_brain_dapi.png",
    "builder/fixtures/pbmc_tcr_bcr/pbmc_tcr_bcr.rds"
  ),
  size = c(
    823296,
    1954304,
    309760,
    1536512,
    1294336,
    521728,
    1157977,
    178655,
    176908,
    176905,
    176367,
    178744,
    60318,
    684864,
    778349,
    1088664
  ),
  md5 = c(
    "f1038abb7da7bbcde6b27c523f93b56c",
    "218668636cc056b2583dd53f4bc8288b",
    "fa7a7e7fc7c693d83e5ff29f32a5e2a2",
    "b69729af20e1e2642e98699f7cbf5f9c",
    "3e0a2c5ecbdb13eebb3109587e454238",
    "7c829216a3208d3f49c0543eeb225122",
    "b98ccd6a7941f38c771a523dc6ef1227",
    "77d1c60474eb05c19dd30c8d704d96b8",
    "71f87d64ca80801d1ff7857c5e7b5d81",
    "1a41735961966a8bb004ba4097f328bc",
    "fa778ec553dcda52a4e3ba0b501ed727",
    "15a538b8c70f1192efaaff77e7c359a3",
    "106b73c0eb251101e424ea4f585e37b5",
    "5402482bec98e676d50426b74af7a98c",
    "9239a4c88770ca8286c7aa5ee85b2472",
    "333475a66904eb80b697dd0396695714"
  ),
  stringsAsFactors = FALSE
)

## The demo data sets that downloadDemoData() offers: the name each is offered
## under and the file it is in. Where each comes from, and under which licence,
## is in extdata/examples/cnx/ATTRIBUTION.md. The Trekker demo of the Viewer is
## made from vendor data that may not be handed out and is not offered; the
## four-tissue one is made up.
.demo_datasets <- c(
  "HLA & TCR" = "extdata/examples/cnx/hla-dextramer.cnx.tar",
  "Mouse brain (Xenium)" = "extdata/examples/cnx/xenium-mouse-brain.cnx.tar",
  "Breast cancer (Visium)" = "extdata/examples/cnx/visium-breast-crop.cnx.tar",
  "Trekker (four tissues)" = "extdata/examples/cnx/trekker-4-tissues.cnx.tar",
  "PBMC TCR & BCR" = "extdata/examples/cnx/pbmc-tcr-bcr.cnx.tar",
  "All pages (made up)" = "extdata/examples/cnx/complete-viewer.cnx.tar"
)

## The places a demo file is downloaded from, in order: the release tag of the
## installed version, then master (see the top of this file).
.demoDataRefs <- function(
  version = as.character(utils::packageVersion("CerebroNexus"))
) {
  c(paste0("v", version), "master")
}

## The cache keeps the repository layout, so the files of one Builder example
## stay together. It is shared by all versions: a cached file is used only
## while its MD5 sum matches (.demoDataCached()), so a version reuses what an
## earlier one downloaded and downloads only files that changed.
.demoDataCacheRoot <- function() {
  file.path(tools::R_user_dir("CerebroNexus", "cache"), "demo-data")
}

## Where a demo file is: the installed copy when the package has it (a source
## checkout does), else its place in the user cache, which may not exist yet.
.demoDataPath <- function(path) {
  installed <- system.file(path, package = "CerebroNexus")
  if (nzchar(installed)) {
    return(installed)
  }
  file.path(.demoDataCacheRoot(), path)
}

## TRUE when `target` holds the registered file: its size and MD5 sum match.
.demoDataCached <- function(target, file) {
  file.exists(target) &&
    identical(unname(file.size(target)), file$size) &&
    identical(unname(tools::md5sum(target)), file$md5)
}

## The registered demo files in one directory, e.g. a Builder example.
.demoDataFiles <- function(directory) {
  .demo_data_files$path[dirname(.demo_data_files$path) == directory]
}

## Downloads the registered demo files in `paths` that are neither installed
## nor cached with the right size and MD5 sum. Each place of .demoDataRefs()
## is tried in turn; a file is written to a temporary name first and moved into
## place only when its size and MD5 sum match. Returns the local paths.
.demoDataFetch <- function(paths, quiet = FALSE, refs = .demoDataRefs()) {
  unknown <- setdiff(paths, .demo_data_files$path)
  if (length(unknown)) {
    stop("Unknown demo file: ", paste(unknown, collapse = ", "), call. = FALSE)
  }
  old <- options(timeout = max(300, getOption("timeout")))
  on.exit(options(old), add = TRUE)
  mirror <- getOption("CerebroNexus.demo_mirror")
  if (!is.null(mirror)) {
    if (!is.character(mirror) || length(mirror) != 1L || is.na(mirror) ||
        !grepl("^https://[^/]+(/|$)|^http://127[.]0[.]0[.]1(:[0-9]+)?(/|$)", mirror) ||
        grepl("[[:space:]?#@]", mirror)) {
      stop("Invalid CerebroNexus.demo_mirror base URL.", call. = FALSE)
    }
    mirror <- paste0(sub("/+$", "", mirror), "/")
  } else {
    mirror <- .demo_data_url_base
  }
  targets <- vapply(paths, .demoDataPath, character(1), USE.NAMES = FALSE)
  for (i in seq_along(paths)) {
    path <- paths[[i]]
    target <- targets[[i]]
    file <- .demo_data_files[.demo_data_files$path == path, ]
    if (.demoDataCached(target, file)) {
      next
    }
    # Never repair a damaged installed copy in the package library.
    cache <- file.path(.demoDataCacheRoot(), path)
    if (!identical(target, cache)) {
      targets[i] <- target <- cache
      if (.demoDataCached(target, file)) next
    }
    dir.create(dirname(target), recursive = TRUE, showWarnings = FALSE)
    ok <- FALSE
    for (ref in refs) {
      url <- paste0(mirror, ref, "/inst/", path)
      if (!quiet) {
        message(
          "Downloading ",
          basename(path),
          sprintf(" (%.1f MB) from ", file$size / 1024^2),
          url
        )
      }
      temporary <- tempfile(basename(path), tmpdir = dirname(target))
      ok <- tryCatch(
        utils::download.file(url, temporary, mode = "wb", quiet = TRUE) == 0L,
        error = function(error) FALSE,
        warning = function(warning) FALSE
      )
      ok <- isTRUE(ok) &&
        .demoDataCached(temporary, file) &&
        file.rename(temporary, target)
      unlink(temporary)
      if (ok) {
        break
      }
    }
    if (!ok) {
      stop(
        "Could not download the demo file ",
        basename(path),
        " from ",
        paste0(mirror, refs[[1L]], "/inst/", path),
        ". Check the internet connection and try again.",
        call. = FALSE
      )
    }
  }
  targets
}

# Large microscopy examples need separate hosting. Never add them to the
# default download or use a cached archive from a different catalog entry.
cnx_demo_large_names <- c("xenium", "xenium5k")

# A large archive's verified MD5 is part of its path. Keep at most one
# manifest identity per demo in this R process. Never skip archive verification.
cnx_demo_resolve <- local({
  recent <- new.env(parent = emptyenv())
  function(file, name) {
    if (!name %in% cnx_demo_large_names) return(cnx_resolve_dataset(file))
    previous <- recent[[name]]
    if (identical(previous$file, file)) {
      dir <- file.path(cnx_cache_dir(), previous$id)
      manifest <- file.path(dir, CNX_TAR_MANIFEST)
      if (file.exists(manifest) &&
          identical(paste0(CNX_FINGERPRINT_PREFIX, unname(tools::md5sum(manifest))), previous$id)) {
        return(normalizePath(dir, winslash = "/", mustWork = TRUE))
      }
    }
    dir <- cnx_resolve_dataset(file)
    recent[[name]] <- list(file = file, id = basename(dir))
    dir
  }
})

cnx_demo_large_fetch <- function(name) {
  catalog <- getOption("CerebroNexus.large_demos", list())
  entry <- if (is.list(catalog) && sum(names(catalog) %in% name) == 1L) {
    catalog[[name]]
  }
  fields <- c("url", "size", "md5")
  if (!is.list(entry) || !all(fields %in% names(entry)) ||
      anyDuplicated(names(entry)) > 0L || !is.character(entry$url) || length(entry$url) != 1L ||
      is.na(entry$url) || grepl("[[:space:]]", entry$url) ||
      !grepl("^https://[^/]+/|^http://127[.]0[.]0[.]1(:[0-9]+)?/", entry$url) ||
      !is.numeric(entry$size) || length(entry$size) != 1L ||
      !is.finite(entry$size) || entry$size <= 0 || entry$size != floor(entry$size) ||
      !is.character(entry$md5) || length(entry$md5) != 1L ||
      !grepl("^[0-9a-f]{32}$", entry$md5)) {
    stop("Configure the URL, size and MD5 for ", name,
         " in CerebroNexus.large_demos first.", call. = FALSE)
  }
  target <- file.path(.demoDataCacheRoot(), name, entry$md5, paste0(name, ".cnx.tar"))
  entry$size <- as.double(entry$size)
  if (.demoDataCached(target, entry)) {
    return(target)
  }
  dir.create(dirname(target), recursive = TRUE, showWarnings = FALSE)
  tmp <- tempfile("download-", tmpdir = dirname(target))
  on.exit(unlink(tmp), add = TRUE)
  old <- options(timeout = max(3600, getOption("timeout")))
  on.exit(options(old), add = TRUE)
  message(sprintf("Downloading %s (%.1f MB)", name, entry$size / 1024^2))
  if (utils::download.file(entry$url, tmp, mode = "wb", quiet = TRUE) != 0L ||
      !.demoDataCached(tmp, entry)) {
    stop("Could not verify the demo archive for ", name, call. = FALSE)
  }
  if (!file.rename(tmp, target) && !.demoDataCached(target, entry)) {
    stop("Cannot cache the demo archive for ", name, call. = FALSE)
  }
  target
}

#' @title
#' Download the demo data sets
#'
#' @description
#' The demo data sets are not included in the package to keep it small.
#' \code{downloadDemoData()} downloads their \code{.cnx.tar} files from the
#' CerebroNexus GitHub repository (the release of the installed version) into
#' the user cache, \code{tools::R_user_dir("CerebroNexus", "cache")}, checks the
#' size and MD5 sum of each file, and unpacks it. Files that are already there
#' with the right MD5 sum are not downloaded again, also after an update, and a
#' data set that is already unpacked is not unpacked again.
#'
#' @param datasets Names of the demo data sets to download; defaults to all of
#' them: "HLA & TCR", "Mouse brain (Xenium)", "Breast cancer (Visium)",
#' "Trekker (four tissues)", "PBMC TCR & BCR" and "All pages (made up)".
#' The larger microscopy archives "xenium" and "xenium5k" must be requested
#' explicitly. Set the option \code{CerebroNexus.large_demos} to a named list
#' with an entry for each requested archive. Each entry is a list of
#' \code{url} (HTTPS or local loopback), \code{size} (bytes) and
#' \code{md5} (lowercase checksum of the CNX tar archive).
#'
#' @return
#' A named character vector with the folders of the unpacked data sets, the
#' names being those of \code{datasets}, invisibly. It can be passed as
#' \code{datasets} to \code{\link{createShinyApp}} or to the Viewer.
#'
#' @examples
#' if (interactive()) {
#'   demo <- downloadDemoData(c("HLA & TCR", "Mouse brain (Xenium)"))
#'   createShinyApp(demo, result_dir = file.path(tempdir(), "demo-app"))
#' }
#'
#' @export
downloadDemoData <- function(datasets = names(.demo_datasets)) {
  unknown <- setdiff(datasets, c(names(.demo_datasets), cnx_demo_large_names))
  if (!is.character(datasets) || !length(datasets) || length(unknown)) {
    stop(
      "'datasets' must name demo data sets from: ",
      paste0('"', c(names(.demo_datasets), cnx_demo_large_names), '"', collapse = ", "),
      ".",
      call. = FALSE
    )
  }
  files <- vapply(datasets, function(name) {
    if (name %in% cnx_demo_large_names) {
      return(cnx_demo_large_fetch(name))
    }
    .demoDataFetch(unname(.demo_datasets[name]))
  }, character(1), USE.NAMES = FALSE)
  folders <- vapply(seq_along(files), function(i) {
    cnx_demo_resolve(files[[i]], datasets[[i]])
  }, character(1), USE.NAMES = FALSE)
  invisible(stats::setNames(folders, datasets))
}
