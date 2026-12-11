new_writer <- function(n = 5, ..., dir = tempfile("cnx-w-")) {
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = parent.frame())
  path <- file.path(dir, "demo.cnx")
  list(
    w = cnxWriter(path, sprintf("cell%02d", seq_len(n)), ...),
    path = path,
    dir = dir
  )
}

leftovers <- function(dir) {
  setdiff(list.files(dir, all.files = TRUE, no.. = TRUE), "demo.cnx")
}

test_that("a writer makes its temporary directory beside the target, not at the target", {
  x <- new_writer()
  expect_false(dir.exists(x$path))
  hidden <- leftovers(x$dir)
  expect_length(hidden, 1L)
  expect_match(hidden, "^\\.demo\\.cnx\\.tmp-")
  expect_true(file.exists(file.path(x$dir, hidden, "cells", "names.txt.gz")))
})

test_that("finalize() puts the data set in place and returns the fingerprint", {
  x <- new_writer()
  x$w$dataset("Demo", organism = "hg")
  fp <- x$w$finalize()
  expect_match(fp, "^cnx1-[0-9a-f]{32}$")
  expect_true(dir.exists(x$path))
  expect_setequal(
    list.files(x$path, recursive = TRUE),
    c("manifest.json", "build.json", "cells/names.txt.gz")
  )
  expect_identical(
    fp,
    paste0("cnx1-", unname(tools::md5sum(file.path(x$path, "manifest.json"))))
  )
  expect_length(leftovers(x$dir), 0L)
})

test_that("the same input writes the same manifest bytes and the same fingerprint", {
  a <- new_writer()
  b <- new_writer()
  for (x in list(a, b)) {
    x$w$dataset("Demo", organism = "hg", description = "d")
  }
  fa <- a$w$finalize()
  fb <- b$w$finalize()
  expect_identical(fa, fb)
  expect_identical(
    readBin(file.path(a$path, "manifest.json"), "raw", 1e6),
    readBin(file.path(b$path, "manifest.json"), "raw", 1e6)
  )
})

test_that("the manifest has fixed keys in a fixed order and nothing about the machine", {
  x <- new_writer()
  x$w$dataset("Demo")
  x$w$finalize()
  m <- jsonlite::fromJSON(
    file.path(x$path, "manifest.json"),
    simplifyVector = FALSE
  )
  expect_identical(
    names(m),
    c(
      "format",
      "version",
      "dataset",
      "n_cells",
      "cells",
      "meta",
      "groups",
      "sample_column",
      "projections",
      "expression",
      "gene_lists",
      "spatial",
      "trajectories",
      "immune",
      "hla",
      "trekker",
      "tables",
      "defaults",
      "pages"
    )
  )
  expect_identical(m$format, "cnx")
  expect_identical(m$version, 1L)
  expect_identical(m$n_cells, 5L)
  expect_identical(m$pages, list())
  expect_identical(m$meta, list())
  txt <- paste(readLines(file.path(x$path, "manifest.json")), collapse = "\n")
  expect_false(grepl(x$dir, txt, fixed = TRUE))
  expect_false(grepl(format(Sys.Date(), "%Y"), txt, fixed = TRUE))
  # the cell-name resource is described like any other
  expect_identical(m$cells$names$path, "cells/names.txt.gz")
  expect_identical(m$cells$names$codec, "gzip")
})

test_that("build.json holds the facts that stay out of the fingerprint", {
  x <- new_writer()
  x$w$dataset("Demo")
  x$w$note("truncated_image", "spatial/000 shrunk to 8192 px")
  x$w$finalize()
  b <- jsonlite::fromJSON(
    file.path(x$path, "build.json"),
    simplifyVector = FALSE
  )
  expect_identical(b$tool, "CerebroNexus")
  expect_match(b$created, "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}Z$")
  expect_identical(b$fragment, FALSE)
  expect_identical(b$truncated_image, "spatial/000 shrunk to 8192 px")
})

test_that("a data set without a name gets the name of its directory", {
  x <- new_writer()
  x$w$finalize()
  m <- jsonlite::fromJSON(
    file.path(x$path, "manifest.json"),
    simplifyVector = FALSE
  )
  expect_identical(m$dataset$name, "demo")
})

test_that("an existing target is refused unless overwrite is asked for", {
  x <- new_writer()
  dir.create(x$path)
  writeLines("keep me", file.path(x$path, "old.txt"))
  expect_error(cnxWriter(x$path, c("a", "b")), class = "cnx_exists")
  expect_identical(readLines(file.path(x$path, "old.txt")), "keep me")
})

test_that("overwrite replaces the old data set, and a failure keeps it", {
  x <- new_writer()
  x$w$finalize()
  old <- readBin(file.path(x$path, "manifest.json"), "raw", 1e6)
  # a failing second write leaves the first untouched
  w2 <- cnxWriter(x$path, c("a", "b"), overwrite = TRUE)
  expect_error(w2$dataset(name = 3), class = "cnx_bad_dataset")
  expect_identical(readBin(file.path(x$path, "manifest.json"), "raw", 1e6), old)
  expect_length(leftovers(x$dir), 0L)
  # a good second write replaces it
  w3 <- cnxWriter(x$path, c("a", "b"), overwrite = TRUE)
  w3$dataset("Second")
  w3$finalize()
  m <- jsonlite::fromJSON(
    file.path(x$path, "manifest.json"),
    simplifyVector = FALSE
  )
  expect_identical(m$n_cells, 2L)
  expect_identical(m$dataset$name, "Second")
  expect_length(leftovers(x$dir), 0L)
})

test_that("an error in a method discards the writer and names the call", {
  x <- new_writer()
  expect_error(
    x$w$dataset(name = NULL),
    "dataset\\(\\):",
    class = "cnx_bad_dataset"
  )
  expect_false(dir.exists(x$path))
  expect_length(leftovers(x$dir), 0L)
  expect_error(x$w$finalize(), class = "cnx_writer_closed")
})

test_that("abort() removes everything and can be called twice", {
  x <- new_writer()
  expect_length(leftovers(x$dir), 1L)
  x$w$abort()
  expect_length(leftovers(x$dir), 0L)
  expect_silent(x$w$abort())
  expect_false(dir.exists(x$path))
})

test_that("finalize() twice is an error, the second does not touch the result", {
  x <- new_writer()
  x$w$finalize()
  before <- tools::md5sum(file.path(x$path, "manifest.json"))
  expect_error(x$w$finalize(), class = "cnx_writer_closed")
  expect_identical(tools::md5sum(file.path(x$path, "manifest.json")), before)
})

test_that("cell names are checked", {
  d <- tempfile("cnx-w-")
  dir.create(d)
  withr::defer(unlink(d, recursive = TRUE))
  p <- file.path(d, "x.cnx")
  expect_error(cnxWriter(p, character()), class = "cnx_bad_cells")
  expect_error(cnxWriter(p, c("a", NA)), class = "cnx_bad_cells")
  expect_error(cnxWriter(p, c("a", "")), class = "cnx_bad_cells")
  expect_error(
    cnxWriter(p, c("a", "b", "a")),
    "repeated",
    class = "cnx_bad_cells"
  )
  expect_error(cnxWriter(p, c("a", "b\nc")), class = "cnx_bad_cells")
  expect_length(list.files(d, all.files = TRUE, no.. = TRUE), 0L)
})

test_that("the target directory must exist", {
  expect_error(
    cnxWriter(file.path(tempfile(), "x.cnx"), "a"),
    class = "cnx_bad_path"
  )
})

test_that("a fragment writes fragment.json, no manifest, no fingerprint", {
  d <- tempfile("cnx-w-")
  dir.create(d)
  withr::defer(unlink(d, recursive = TRUE))
  p <- file.path(d, "ingest")
  w <- cnxWriter(p, c("a", "b", "c"), fragment = TRUE)
  expect_null(w$finalize())
  expect_setequal(
    list.files(p, recursive = TRUE),
    c("fragment.json", "build.json", "cells/names.txt.gz")
  )
  f <- jsonlite::fromJSON(file.path(p, "fragment.json"), simplifyVector = FALSE)
  expect_identical(f$format, "cnx-fragment")
  expect_identical(f$n_cells, 3L)
  expect_null(f$pages)
  b <- jsonlite::fromJSON(file.path(p, "build.json"), simplifyVector = FALSE)
  expect_true(b$fragment)
})

test_that("the file check finds a missing, a changed and an extra file", {
  x <- new_writer()
  x$w$finalize()
  m <- jsonlite::fromJSON(
    file.path(x$path, "manifest.json"),
    simplifyVector = FALSE
  )
  expect_identical(cnx_check_files(x$path, m), character())
  file.remove(file.path(x$path, "cells", "names.txt.gz"))
  expect_match(cnx_check_files(x$path, m), "missing: cells/names.txt.gz")
  writeBin(as.raw(1:3), file.path(x$path, "cells", "names.txt.gz"))
  expect_match(cnx_check_files(x$path, m), "size differs")
  writeBin(as.raw(1), file.path(x$path, "stray.bin"))
  expect_true(any(grepl(
    "not in the manifest: stray.bin",
    cnx_check_files(x$path, m)
  )))
})

test_that("a rename onto a path that appeared meanwhile is refused", {
  x <- new_writer()
  dir.create(x$path)
  expect_error(
    x$w$finalize(),
    "appeared while writing",
    class = "cnx_exists"
  )
  expect_length(leftovers(x$dir), 0L)
})

test_that("claiming a name twice is refused, and ids follow the order", {
  st <- new.env()
  st$names <- list()
  cnx_claim_name(st, "meta", "a")
  expect_identical(cnx_next_id(st, "meta"), "000")
  cnx_claim_name(st, "meta", "b")
  expect_identical(cnx_next_id(st, "meta"), "001")
  expect_error(cnx_claim_name(st, "meta", "a"), class = "cnx_duplicate_name")
  expect_error(cnx_claim_name(st, "meta", ""), class = "cnx_bad_name")
  expect_error(
    cnx_claim_name(st, "meta", NA_character_),
    class = "cnx_bad_name"
  )
})
