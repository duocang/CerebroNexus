tar_cache <- new.env(parent = emptyenv())
tar_base <- function() {
  if (is.null(tar_cache$made)) {
    dir <- tempfile("cnx-tar-")
    dir.create(dir)
    tar_cache$made <- cnx_test_dataset(
      file.path(dir, "t.cnx"),
      n_cells = 90,
      n_genes = 30
    )
  }
  tar_cache$made
}

with_cache <- function(code, envir = parent.frame()) {
  cache <- tempfile("cnx-cache-")
  old <- options(cerebro.cnx_cache = cache)
  withr::defer(
    {
      options(old)
      unlink(cache, recursive = TRUE)
    },
    envir = envir
  )
  cache
}

files_of <- function(dir) {
  sort(list.files(dir, recursive = TRUE, all.files = TRUE), method = "radix")
}

test_that("packing and unpacking gives back every file, byte for byte", {
  x <- tar_base()
  out <- tempfile("cnx-out-")
  dir.create(out)
  on.exit(unlink(out, recursive = TRUE))
  tarfile <- packCerebro(x$path, file.path(out, "t.cnx.tar"))
  expect_true(file.exists(tarfile))
  expect_identical(
    utils::untar(tarfile, list = TRUE, tar = "internal")[1],
    files_of(x$path)[1]
  )
  back <- unpackCerebro(tarfile, file.path(out, "back.cnx"))
  expect_identical(files_of(back), files_of(x$path))
  expect_identical(
    unname(tools::md5sum(file.path(back, files_of(back)))),
    unname(tools::md5sum(file.path(x$path, files_of(x$path))))
  )
  expect_true(validateCerebro(back, "full")$ok)
})

test_that("the default names follow the directory", {
  x <- tar_base()
  out <- tempfile("cnx-out-")
  dir.create(out)
  on.exit(unlink(out, recursive = TRUE))
  file.copy(x$path, out, recursive = TRUE)
  src <- file.path(out, "t.cnx")
  tarfile <- packCerebro(src)
  expect_identical(basename(tarfile), "t.cnx.tar")
  unlink(src, recursive = TRUE)
  back <- unpackCerebro(tarfile)
  expect_identical(basename(back), "t.cnx")
  expect_true(file.exists(file.path(back, "manifest.json")))
})

test_that("a tar is opened through the cache and unpacked only once", {
  x <- tar_base()
  cache <- with_cache()
  out <- tempfile("cnx-out-")
  dir.create(out)
  on.exit(unlink(out, recursive = TRUE), add = TRUE)
  tarfile <- packCerebro(x$path, file.path(out, "t.cnx.tar"))
  ds <- cnx_open_dataset(tarfile)
  expect_identical(ds$fingerprint, x$fingerprint)
  expect_identical(basename(ds$path), x$fingerprint)
  expect_identical(dirname(ds$path), normalizePath(cache, winslash = "/"))
  expect_identical(ds$n_cells, 90L)
  expect_identical(length(ds$gene_names()), 30L)
  expect_true(validateCerebro(tarfile, "full")$ok)
  # a mark in the cache: a second unpack would replace the directory
  writeLines("mark", file.path(ds$path, "mark.txt"))
  ds2 <- cnx_open_dataset(tarfile)
  expect_identical(ds2$path, ds$path)
  expect_true(file.exists(file.path(ds2$path, "mark.txt")))
  # the same data set in another tar file has the same fingerprint
  other <- packCerebro(x$path, file.path(out, "copy.cnx.tar"))
  expect_identical(cnx_open_dataset(other)$path, ds$path)
})

test_that("a file that is not a data set is refused", {
  cache <- with_cache()
  junk <- tempfile(fileext = ".tar")
  writeBin(as.raw(1:200), junk)
  on.exit(unlink(junk), add = TRUE)
  expect_error(cnx_open_dataset(junk), class = "cnx_bad_tar")
  expect_error(unpackCerebro(junk, tempfile()), class = "cnx_bad_tar")
  # a tar without a manifest
  d <- tempfile("cnx-empty-")
  dir.create(d)
  writeLines("x", file.path(d, "a.txt"))
  old <- setwd(d)
  utils::tar(
    file.path(dirname(d), "nomanifest.tar"),
    files = "a.txt",
    tar = "internal"
  )
  setwd(old)
  nomanifest <- file.path(dirname(d), "nomanifest.tar")
  on.exit(unlink(c(d, nomanifest), recursive = TRUE), add = TRUE)
  expect_error(cnx_open_dataset(nomanifest), class = "cnx_not_a_dataset")
  expect_error(cnx_open_dataset(tempfile()), class = "cnx_not_a_dataset")
  expect_error(packCerebro(d), class = "cnx_not_a_dataset")
})

test_that("unpacking never overwrites, and refuses paths that leave the directory", {
  x <- tar_base()
  out <- tempfile("cnx-out-")
  dir.create(out)
  on.exit(unlink(out, recursive = TRUE))
  tarfile <- packCerebro(x$path, file.path(out, "t.cnx.tar"))
  expect_error(packCerebro(x$path, tarfile), class = "cnx_exists")
  dir.create(file.path(out, "there"))
  expect_error(
    unpackCerebro(tarfile, file.path(out, "there")),
    class = "cnx_exists"
  )
  # an entry that goes up a directory
  sub <- file.path(out, "sub")
  dir.create(sub)
  writeLines("evil", file.path(out, "evil.txt"))
  old <- setwd(sub)
  utils::tar(
    file.path(out, "evil.tar"),
    files = "../evil.txt",
    tar = "internal"
  )
  setwd(old)
  expect_error(
    unpackCerebro(file.path(out, "evil.tar"), file.path(out, "e")),
    class = "cnx_bad_tar"
  )
})
