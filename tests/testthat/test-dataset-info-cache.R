## launchCerebro() reads every configured CRB whole to show its information
## before the data set is opened. A data set that is not kept in memory for
## the first session is read for that alone, so the information is remembered
## in the user's cache and the file is not read at the next start.

dataset_info_fixture <- function(env = parent.frame()) {
  withr::local_envvar(
    R_USER_CACHE_DIR = withr::local_tempdir(.local_envir = env),
    .local_envir = env
  )
  root <- withr::local_tempdir(.local_envir = env)
  source <- system.file(
    "extdata/examples/demo_spatial.crb",
    package = "CerebroNexus"
  )
  files <- file.path(root, paste0("set", 1:4, ".crb"))
  stopifnot(all(file.copy(source, files)))
  stats::setNames(files, paste("Set", 1:4))
}

count_crb_reads <- function(env = parent.frame()) {
  reads <- character()
  read_payload <- .readCerebroPayload
  testthat::local_mocked_bindings(
    .readCerebroPayload = function(path, ...) {
      reads <<- c(reads, basename(path))
      read_payload(path, ...)
    },
    .env = env
  )
  function() {
    seen <- reads
    reads <<- character()
    seen
  }
}

test_that("a second start reads only the CRBs it keeps in memory", {
  files <- dataset_info_fixture()
  reads <- count_crb_reads()

  first <- .datasetCatalogFromFiles(files, retain_prototypes = TRUE)
  expect_identical(reads(), basename(files))
  second <- .datasetCatalogFromFiles(files, retain_prototypes = TRUE)
  expect_identical(reads(), basename(files)[1:2])

  expect_identical(names(attr(second, "prototypes")), unname(files[1:2]))
  attr(first, "prototypes") <- NULL
  attr(second, "prototypes") <- NULL
  expect_identical(second, first)
  expect_identical(
    vapply(second, `[[`, character(1), "label"),
    stats::setNames(names(files), files)
  )

  ## Remembered information carries the label and path it is asked for.
  relabelled <- .datasetCatalogFromFiles(c(Other = files[[4L]]))
  expect_identical(reads(), character())
  expect_identical(relabelled[[1L]]$label, "Other")
  expect_identical(relabelled[[1L]]$path, unname(files[[4L]]))
  expect_identical(
    relabelled[[1L]][c("cells", "overview", "capabilities")],
    first[[4L]][c("cells", "overview", "capabilities")]
  )
})

test_that("a changed CRB, a changed companion or another version is read again", {
  files <- dataset_info_fixture()
  reads <- count_crb_reads()
  .datasetCatalogFromFiles(files)
  expect_identical(reads(), basename(files))
  .datasetCatalogFromFiles(files)
  expect_identical(reads(), character())

  ## the CRB itself
  Sys.setFileTime(files[[1L]], Sys.time() + 60)
  ## a file next to it that belongs to it
  writeLines("x", sub("[.]crb$", ".h5", files[[2L]]))
  ## a file that belongs to another data set
  writeLines("x", file.path(dirname(files[[3L]]), "set33.h5"))
  .datasetCatalogFromFiles(files)
  expect_identical(reads(), basename(files)[1:2])

  testthat::local_mocked_bindings(
    .datasetInfoCacheState = function(path) "another version"
  )
  .datasetCatalogFromFiles(files[3L])
  expect_identical(reads(), basename(files)[[3L]])
})

test_that("the dataset information cache can be turned off and may be unusable", {
  files <- dataset_info_fixture()[1:2]
  reads <- count_crb_reads()
  withr::with_options(list(cerebro.dataset_info_cache = FALSE), {
    .datasetCatalogFromFiles(files)
    .datasetCatalogFromFiles(files)
  })
  expect_identical(reads(), rep(basename(files), 2L))
  expect_false(dir.exists(file.path(
    tools::R_user_dir("CerebroNexus", "cache"),
    "dataset-info"
  )))

  ## A damaged entry is ignored, and a cache that cannot be written is not an
  ## error.
  expected <- .datasetCatalogFromFiles(files)
  reads()
  store <- .datasetInfoCachePath(files[[1L]])
  writeBin(as.raw(1:10), store)
  expect_identical(.datasetCatalogFromFiles(files), expected)
  expect_identical(reads(), basename(files)[[1L]])
  blocked <- withr::local_tempfile()
  writeLines("not a directory", blocked)
  withr::with_envvar(c(R_USER_CACHE_DIR = blocked), {
    expect_identical(.datasetCatalogFromFiles(files), expected)
  })
  expect_identical(reads(), basename(files))
})
