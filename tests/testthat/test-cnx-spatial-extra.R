xw <- function(n = 6, envir = parent.frame()) {
  dir <- tempfile("cnx-x-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n))), path = path)
}

section_entry <- function(x) {
  cnx_read_json(file.path(x$path, "manifest.json"))$spatial$sections[[1]]
}

read_packed <- function(x, res) {
  cnx_read_packed(file.path(x$path, res$path), res$parts, res$codec)
}

tri <- function(cell, x0, y0, part = "1") {
  data.frame(
    cell = cell,
    x = x0 + c(0, 2, 1),
    y = y0 + c(0, 0, 2),
    part = part
  )
}

test_that("outlines are stored per polygon, in cell order, with vertex ranges", {
  x <- xw()
  b <- rbind(tri("c3", 30, 0), tri("c1", 10, 0), tri("c2", 20, 0))
  x$w$add_section("S", rows = 1:3, xy = cbind(1:3, 1:3), boundaries = b)
  x$w$finalize()
  s <- section_entry(x)
  expect_identical(s$boundaries$n_polygons, 3L)
  expect_identical(s$boundaries$n_vertices, 9L)
  expect_identical(s$boundaries$res$path, "spatial/000/bounds.bin")
  p <- read_packed(x, s$boundaries$res)
  expect_identical(p$cell, c(0L, 1L, 2L))
  expect_identical(p$start, c(0L, 3L, 6L, 9L))
  xy <- matrix(p$xy, ncol = 2, byrow = TRUE)
  expect_equal(xy[1:3, ], cbind(10 + c(0, 2, 1), c(0, 0, 2)))
  expect_equal(xy[7:9, 1], 30 + c(0, 2, 1))
})

test_that("a cell with several pieces has one polygon per piece, in order given", {
  x <- xw()
  b <- rbind(tri("c1", 0, 0, "a"), tri("c2", 10, 0), tri("c1", 5, 5, "b"))
  x$w$add_section("S", rows = 1:2, xy = cbind(1:2, 1:2), boundaries = b)
  x$w$finalize()
  p <- read_packed(x, section_entry(x)$boundaries$res)
  expect_identical(p$cell, c(0L, 0L, 1L))
  expect_identical(p$start, c(0L, 3L, 6L, 9L))
  xy <- matrix(p$xy, ncol = 2, byrow = TRUE)
  expect_equal(xy[4, ], c(5, 5))
})

test_that("vertices keep their order within a polygon", {
  x <- xw()
  b <- data.frame(
    cell = "c1",
    x = c(3, 1, 2, 9),
    y = c(0, 0, 1, 9)
  )
  x$w$add_section("S", rows = 1L, xy = cbind(1, 1), boundaries = b)
  x$w$finalize()
  p <- read_packed(x, section_entry(x)$boundaries$res)
  expect_equal(matrix(p$xy, ncol = 2, byrow = TRUE)[, 1], c(3, 1, 2, 9))
})

test_that("y_axis = 'up' flips the outlines with the points", {
  x <- xw()
  x$w$add_section(
    "S",
    rows = 1:3,
    xy = cbind(1:3, c(1, 2, 3)),
    y_axis = "up",
    boundaries = tri("c1", 0, 10)
  )
  x$w$finalize()
  p <- read_packed(x, section_entry(x)$boundaries$res)
  expect_equal(matrix(p$xy, ncol = 2, byrow = TRUE)[, 2], -c(10, 10, 12))
})

test_that("polygons with fewer than three vertices are dropped and counted", {
  x <- xw()
  b <- rbind(
    tri("c1", 0, 0),
    data.frame(cell = "c2", x = c(1, 2), y = c(1, 2), part = "1")
  )
  x$w$add_section("S", rows = 1:2, xy = cbind(1:2, 1:2), boundaries = b)
  x$w$finalize()
  s <- section_entry(x)
  expect_identical(s$boundaries$n_polygons, 1L)
  notes <- cnx_read_json(file.path(x$path, "build.json"))
  expect_identical(notes$boundaries_dropped[[1]]$polygons, 1L)
})

test_that("outlines of cells outside the section are refused", {
  x <- xw()
  expect_error(
    x$w$add_section(
      "S",
      rows = 1:2,
      xy = cbind(1:2, 1:2),
      boundaries = tri("c5", 0, 0)
    ),
    class = "cnx_bad_section"
  )
  y <- xw()
  expect_error(
    y$w$add_section(
      "S",
      rows = 1:2,
      xy = cbind(1:2, 1:2),
      boundaries = tri("nope", 0, 0)
    ),
    class = "cnx_bad_section"
  )
  z <- xw()
  bad <- tri("c1", 0, 0)
  bad$x[2] <- NA
  expect_error(
    z$w$add_section("S", rows = 1:2, xy = cbind(1:2, 1:2), boundaries = bad),
    class = "cnx_bad_section"
  )
  w <- xw()
  expect_error(
    w$w$add_section(
      "S",
      rows = 1:2,
      xy = cbind(1:2, 1:2),
      boundaries = data.frame(a = 1)
    ),
    class = "cnx_bad_section"
  )
})

test_that("molecules are sorted by gene with a start index and a gene list", {
  x <- xw()
  m <- data.frame(
    gene = c("B", "A", "B", "C", "A"),
    x = c(1, 2, 3, 4, 5),
    y = c(10, 20, 30, 40, 50)
  )
  x$w$add_section("S", rows = 1:2, xy = cbind(1:2, 1:2), molecules = m)
  x$w$finalize()
  s <- section_entry(x)
  expect_identical(s$molecules$n, 5L)
  expect_identical(s$molecules$total_count, 5L)
  expect_false(s$molecules$truncated)
  p <- read_packed(x, s$molecules$res)
  expect_identical(p$gene, c(0L, 0L, 1L, 1L, 2L))
  expect_identical(p$start, c(0L, 2L, 4L, 5L))
  xy <- matrix(p$xy, ncol = 2, byrow = TRUE)
  expect_equal(xy[, 1], c(2, 5, 1, 3, 4))
  genes <- cnx_read_text(file.path(x$path, s$molecules$genes$path))
  expect_identical(genes, c("A", "B", "C"))
})

test_that("more than 200,000 molecules are thinned evenly and marked truncated", {
  x <- xw()
  n <- 450000
  m <- data.frame(
    gene = rep(c("a", "b", "c"), length.out = n),
    x = seq_len(n),
    y = 0
  )
  x$w$add_section("S", rows = 1:2, xy = cbind(1:2, 1:2), molecules = m)
  x$w$finalize()
  s <- section_entry(x)
  expect_identical(s$molecules$n, 200000L)
  expect_identical(s$molecules$total_count, 450000L)
  expect_true(s$molecules$truncated)
  p <- read_packed(x, s$molecules$res)
  expect_identical(sum(diff(p$start)), 200000L)
  xs <- matrix(p$xy, ncol = 2, byrow = TRUE)[, 1]
  # evenly spread: the kept x run from the first to the last
  expect_equal(range(xs), c(1, n))
})

test_that("a caller that sampled already can say how many there were", {
  x <- xw()
  m <- list(
    data = data.frame(gene = c("a", "b"), x = 1:2, y = 1:2),
    total_count = 1e6
  )
  x$w$add_section("S", rows = 1:2, xy = cbind(1:2, 1:2), molecules = m)
  x$w$finalize()
  s <- section_entry(x)
  expect_identical(s$molecules$total_count, 1000000L)
  expect_true(s$molecules$truncated)
  y <- xw()
  expect_error(
    y$w$add_section(
      "S",
      rows = 1:2,
      xy = cbind(1:2, 1:2),
      molecules = list(data = m$data, total_count = 1)
    ),
    class = "cnx_bad_section"
  )
})

test_that("a section may have outlines, molecules and neither", {
  x <- xw()
  x$w$add_section("A", rows = 1:2, xy = cbind(1:2, 1:2))
  x$w$add_section(
    "B",
    rows = 1:2,
    xy = cbind(1:2, 1:2),
    boundaries = tri("c1", 0, 0)
  )
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_null(m$spatial$sections[[1]]$boundaries)
  expect_null(m$spatial$sections[[1]]$molecules)
  expect_false(is.null(m$spatial$sections[[2]]$boundaries))
  expect_true(file.exists(file.path(x$path, "spatial", "001", "bounds.bin")))
})
