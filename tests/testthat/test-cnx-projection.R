proj_writer <- function(n = 4, envir = parent.frame()) {
  dir <- tempfile("cnx-p-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n))), path = path)
}

read_proj <- function(x, i = 1L) {
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  e <- m$projections[[i]]
  list(
    entry = e,
    data = cnx_read_array(
      file.path(x$path, e$res$path),
      e$res$dtype,
      unlist(e$res$shape),
      e$res$codec
    )
  )
}

test_that("a 2D projection is written point by point with its bounds", {
  x <- proj_writer(4)
  xy <- cbind(c(0, 1, 2, 3), c(10, -5, 0.5, 8))
  x$w$add_projection("UMAP", xy, axes = c("UMAP 1", "UMAP 2"))
  x$w$finalize()
  r <- read_proj(x)
  e <- r$entry
  expect_identical(e$id, "000")
  expect_identical(e$name, "UMAP")
  expect_identical(e$dims, 2L)
  expect_identical(unlist(e$axes), c("UMAP 1", "UMAP 2"))
  expect_identical(unlist(e$bounds[[1]]), c(0L, 3L))
  expect_identical(unlist(e$bounds[[2]]), c(-5L, 10L))
  expect_identical(e$res$path, "proj/000.f32")
  expect_identical(unlist(e$res$shape), c(4L, 2L))
  expect_equal(r$data, xy)
  # the file holds x0 y0 x1 y1 ...
  raw <- readBin(
    file.path(x$path, "proj", "000.f32"),
    "numeric",
    n = 8,
    size = 4
  )
  expect_equal(raw, c(0, 10, 1, -5, 2, 0.5, 3, 8))
})

test_that("a 3D projection has three axes and bounds", {
  x <- proj_writer(3)
  xyz <- matrix(
    c(1, 2, 3, 4, 5, 6, 7, 8, 9),
    3,
    dimnames = list(NULL, c("a", "b", "c"))
  )
  x$w$add_projection("PCA3", xyz)
  x$w$finalize()
  r <- read_proj(x)
  expect_identical(r$entry$dims, 3L)
  expect_identical(unlist(r$entry$axes), c("a", "b", "c"))
  expect_length(r$entry$bounds, 3L)
  expect_identical(unlist(r$entry$bounds[[3]]), c(7L, 9L))
  expect_equal(unname(r$data), unname(xyz))
})

test_that("axis titles default to the projection name", {
  x <- proj_writer(2)
  x$w$add_projection("tSNE", cbind(1:2, 3:4))
  x$w$finalize()
  expect_identical(unlist(read_proj(x)$entry$axes), c("tSNE_1", "tSNE_2"))
})

test_that("missing coordinates are kept as missing and left out of the bounds", {
  x <- proj_writer(4)
  xy <- cbind(c(1, NA, 3, NaN), c(NA, NA, 5, 7))
  x$w$add_projection("p", xy)
  x$w$finalize()
  r <- read_proj(x)
  expect_identical(unlist(r$entry$bounds[[1]]), c(1L, 3L))
  expect_identical(unlist(r$entry$bounds[[2]]), c(5L, 7L))
  expect_identical(is.na(r$data), is.na(xy) | is.nan(xy))
})

test_that("an axis with no coordinate at all has null bounds", {
  x <- proj_writer(2)
  x$w$add_projection("p", cbind(c(1, 2), c(NA_real_, NA_real_)))
  x$w$finalize()
  r <- read_proj(x)
  expect_null(r$entry$bounds[[2]])
  expect_identical(unlist(r$entry$bounds[[1]]), c(1L, 2L))
})

test_that("bounds are f32 values with 9 significant digits", {
  x <- proj_writer(2)
  x$w$add_projection("p", cbind(c(0.1, 0.7), c(1, 2)))
  x$w$finalize()
  r <- read_proj(x)
  b <- unlist(r$entry$bounds[[1]])
  expect_identical(cnx_round_f32(b), r$data[, 1])
})

test_that("row names put the coordinates in cell order", {
  x <- proj_writer(3)
  xy <- cbind(c(3, 1, 2), c(30, 10, 20))
  rownames(xy) <- c("c3", "c1", "c2")
  x$w$add_projection("p", as.data.frame(xy))
  x$w$finalize()
  expect_equal(read_proj(x)$data, cbind(c(1, 2, 3), c(10, 20, 30)))
})

test_that("row names that do not match the cells are refused", {
  x <- proj_writer(3)
  xy <- cbind(c(1, 2, 3), c(1, 2, 3))
  rownames(xy) <- c("c1", "c2", "zzz")
  expect_error(x$w$add_projection("p", xy), class = "cnx_bad_projection")
  expect_false(dir.exists(x$path))
})

test_that("bad projections are refused", {
  chk <- function(...) {
    x <- proj_writer(3)
    expect_error(x$w$add_projection("p", ...), class = "cnx_bad_projection")
  }
  chk(cbind(1:2, 1:2)) # wrong number of rows
  chk(matrix(1:3, 3)) # one column
  chk(matrix(1:12, 3)) # four columns
  chk(matrix(c("a", "b", "c", "d", "e", "f"), 3)) # text
  chk(cbind(c(1, Inf, 3), 1:3)) # infinite
  chk(cbind(1:3, 1:3), axes = "x") # wrong axis count
  chk(cbind(1:3, 1:3), axes = c("x", NA)) # NA axis
})

test_that("two projections get ids in order and a name cannot repeat", {
  x <- proj_writer(2)
  x$w$add_projection("a", cbind(1:2, 1:2))
  x$w$add_projection("b", cbind(1:2, 1:2))
  expect_error(
    x$w$add_projection("a", cbind(1:2, 1:2)),
    class = "cnx_duplicate_name"
  )
})

test_that("two projections are listed in the order they were added", {
  x <- proj_writer(2)
  x$w$add_projection("a", cbind(1:2, 1:2))
  x$w$add_projection("b", cbind(1:2, 1:2))
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(vapply(m$projections, function(e) e$id, ""), c("000", "001"))
  expect_identical(vapply(m$projections, function(e) e$name, ""), c("a", "b"))
  expect_true("projection" %in% unlist(m$pages))
  expect_true("linked_views" %in% unlist(m$pages))
})

test_that("a projection and a metadata column can share one data set", {
  x <- proj_writer(3)
  x$w$add_meta("g", c("a", "b", "a"), group = TRUE)
  x$w$add_projection("p", cbind(1:3, 3:1))
  fp <- x$w$finalize()
  expect_match(fp, "^cnx1-")
  expect_true(file.exists(file.path(x$path, "proj", "000.f32")))
  expect_true(file.exists(file.path(x$path, "meta", "000.u8")))
})
