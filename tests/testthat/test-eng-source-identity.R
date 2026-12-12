identity_in_recipe <- function(id) {
  source <- list(
    kind = "file",
    path = "x.h5ad",
    format = "h5ad",
    identity = id
  )
  eng_recipe_check(eng_recipe_single(source))
}

write_bytes <- function(path, n, fill = 1L) {
  writeBin(rep(as.raw(fill), n), path)
  path
}

test_that("the identity of a file is its bytes, modification time and file id", {
  f <- write_bytes(withr::local_tempfile(fileext = ".bin"), 1234L)
  id <- eng_identity(f)
  expect_named(id, c("bytes", "mtime", "file_id"))
  expect_identical(id$bytes, 1234)
  expect_match(id$mtime, "^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9:.]+Z$")
  expect_match(id$file_id, "^[0-9]+:[0-9]+$")
  # the shape a recipe stores
  expect_identical(identity_in_recipe(id), character(0))
})

test_that("two reads of the same file give the same identity", {
  f <- write_bytes(withr::local_tempfile(), 100L)
  expect_identical(eng_identity(f), eng_identity(f))
  expect_identical(eng_source_ref(f), eng_source_ref(f))
  # a relative spelling of the path is the same source
  withr::local_dir(dirname(f))
  expect_true(eng_source_same(eng_source_ref(basename(f)), eng_source_ref(f)))
})

test_that("rewriting a file changes its identity", {
  f <- write_bytes(withr::local_tempfile(), 100L, 1L)
  before <- eng_identity(f)
  expect_identical(eng_identity_changed(f, before), character(0))

  write_bytes(f, 101L, 1L)
  expect_true("bytes" %in% eng_identity_changed(f, before))
  expect_false(eng_identity_equal(before, eng_identity(f)))

  # same size, later time
  same_size <- eng_identity(write_bytes(f, 100L, 2L))
  Sys.setFileTime(f, Sys.time() + 120)
  expect_identical(eng_identity_changed(f, same_size), "mtime")
})

test_that("a rewrite inside one second is still seen", {
  f <- write_bytes(withr::local_tempfile(), 50L)
  Sys.setFileTime(f, as.POSIXct("2026-01-01 00:00:00.100", tz = "UTC"))
  a <- eng_identity(f)
  Sys.setFileTime(f, as.POSIXct("2026-01-01 00:00:00.900", tz = "UTC"))
  expect_false(identical(a$mtime, eng_identity(f)$mtime))
})

test_that("a copy elsewhere is another source", {
  f <- write_bytes(withr::local_tempfile(), 100L)
  g <- withr::local_tempfile()
  file.copy(f, g, copy.date = TRUE)
  expect_false(eng_source_same(eng_source_ref(f), eng_source_ref(g)))
  expect_true(eng_source_same(eng_source_ref(f), eng_source_ref(f)))
  # the identity alone can match on bytes and time; the path tells them apart
  expect_identical(eng_identity(f)$bytes, eng_identity(g)$bytes)
  expect_false(identical(eng_identity(f)$file_id, eng_identity(g)$file_id))
})

test_that("a missing source is reported, not guessed", {
  f <- withr::local_tempfile()
  expect_error(eng_identity(f), class = "eng_source_missing")
  id <- eng_identity(write_bytes(f, 10L))
  unlink(f)
  expect_identical(eng_identity_changed(f, id), "missing")
})

test_that("a directory source is described by the files under it", {
  d <- withr::local_tempdir()
  dir.create(file.path(d, "sub"))
  write_bytes(file.path(d, "a.bin"), 10L)
  write_bytes(file.path(d, "sub", "b.bin"), 25L)
  id <- eng_identity(d)
  expect_named(id, c("bytes", "mtime", "file_id", "files"))
  expect_identical(id$bytes, 35)
  expect_identical(id$files, 2)
  expect_identical(identity_in_recipe(id), character(0))
  expect_identical(eng_identity_changed(d, id), character(0))

  # a file added anywhere under it changes the identity
  write_bytes(file.path(d, "sub", "c.bin"), 1L)
  expect_setequal(
    intersect(eng_identity_changed(d, id), c("bytes", "files")),
    c("bytes", "files")
  )

  # so does a changed chunk of the same size
  id2 <- eng_identity(d)
  Sys.setFileTime(file.path(d, "a.bin"), Sys.time() + 300)
  expect_identical(eng_identity_changed(d, id2), "mtime")
})

test_that("the identity is read from metadata without opening the file", {
  skip_on_os("windows")
  f <- write_bytes(withr::local_tempfile(), 1000L)
  Sys.chmod(f, "000")
  withr::defer(Sys.chmod(f, "600"))
  skip_if(file.access(f, 4) == 0, "running with rights that ignore file modes")
  expect_error(suppressWarnings(readBin(f, "raw", 10L)), "cannot open")
  id <- eng_identity(f)
  expect_identical(id$bytes, 1000)
})

test_that("a large file costs the same as a small one", {
  skip_on_os("windows")
  f <- withr::local_tempfile()
  system2("truncate", c("-s", "20G", shQuote(f)))
  skip_if_not(file.exists(f) && file.size(f) > 2^34, "sparse files unavailable")
  t <- system.time(id <- eng_identity(f))[["elapsed"]]
  expect_identical(id$bytes, 20 * 2^30)
  expect_lt(t, 1)
})

test_that("the example sample files have a stable identity", {
  d <- testthat::test_path("fixtures", "anndata", "small_sd_visium.zarr")
  skip_if_not(dir.exists(d))
  a <- eng_identity(d)
  expect_gt(a$files, 1)
  expect_identical(a, eng_identity(d))
})
