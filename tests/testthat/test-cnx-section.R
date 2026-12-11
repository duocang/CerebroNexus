sec_writer <- function(n = 6, envir = parent.frame()) {
  dir <- tempfile("cnx-s-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n))), path = path)
}

read_section <- function(x, i = 1L) {
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  s <- m$spatial$sections[[i]]
  list(
    entry = s,
    manifest = m,
    rows = cnx_read_array(
      file.path(x$path, s$rows$path),
      s$rows$dtype,
      unlist(s$rows$shape)
    ),
    xy = cnx_read_array(
      file.path(x$path, s$xy$path),
      s$xy$dtype,
      unlist(s$xy$shape)
    )
  )
}

test_that("a section is written as ascending 0-based rows and positions", {
  x <- sec_writer(6)
  x$w$add_section(
    "S1",
    rows = c(5, 2, 4),
    xy = cbind(c(50, 20, 40), c(5, 2, 4))
  )
  x$w$finalize()
  r <- read_section(x)
  expect_identical(r$entry$id, "000")
  expect_identical(r$entry$name, "S1")
  expect_identical(r$entry$n, 3L)
  expect_identical(r$rows, c(1L, 3L, 4L))
  expect_equal(r$xy, cbind(c(20, 40, 50), c(2, 4, 5)))
  expect_identical(r$entry$rows$path, "spatial/000/rows.u32")
  expect_identical(r$entry$xy$path, "spatial/000/xy.f32")
  expect_identical(unlist(r$entry$bounds[[1]]), c(20L, 50L))
  expect_identical(unlist(r$entry$bounds[[2]]), c(2L, 5L))
})

test_that("rows can be cell names", {
  x <- sec_writer(6)
  x$w$add_section("S", rows = c("c6", "c1"), xy = cbind(c(6, 1), c(6, 1)))
  x$w$finalize()
  r <- read_section(x)
  expect_identical(r$rows, c(0L, 5L))
  expect_equal(r$xy, cbind(c(1, 6), c(1, 6)))
})

test_that("y_axis = 'up' puts the section in the frame with y downwards", {
  x <- sec_writer(3)
  x$w$add_section(
    "S",
    rows = 1:3,
    xy = cbind(c(0, 1, 2), c(10, 20, 30)),
    y_axis = "up"
  )
  x$w$finalize()
  r <- read_section(x)
  expect_equal(r$xy, cbind(c(0, 1, 2), c(-10, -20, -30)))
  expect_identical(unlist(r$entry$bounds[[2]]), c(-30L, -10L))
})

test_that("a section is a subset of the cells, and cells may belong to many sections", {
  x <- sec_writer(6)
  x$w$add_section("A", rows = 1:3, xy = cbind(1:3, 1:3))
  x$w$add_section("B", rows = 2:6, xy = cbind(1:5, 1:5))
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(
    vapply(m$spatial$sections, function(s) s$id, ""),
    c("000", "001")
  )
  expect_identical(vapply(m$spatial$sections, function(s) s$n, 0L), c(3L, 5L))
  expect_true(all(c("spatial", "linked_views") %in% unlist(m$pages)))
  expect_null(m$spatial$sample_column)
})

test_that("the point size is given, or taken from the spacing of the points", {
  grid <- as.matrix(expand.grid(
    x = seq(0, 90, by = 10),
    y = seq(0, 90, by = 10)
  ))
  expect_equal(cnx_default_point_size(grid), 8)
  # the same grid, scaled
  expect_equal(cnx_default_point_size(grid * 0.5), 4)
  # irregular points still land near the typical spacing
  set.seed(1)
  pts <- cbind(runif(5000, 0, 1000), runif(5000, 0, 1000))
  d <- cnx_default_point_size(pts)
  expect_gt(d, 4)
  expect_lt(d, 20)
  x <- sec_writer(100)
  x$w$add_section("S", rows = 1:100, xy = grid)
  x$w$add_section("T", rows = 1:100, xy = grid, point_size = 3.5)
  x$w$finalize()
  expect_identical(read_section(x, 1)$entry$point_size, 8L)
  expect_identical(read_section(x, 2)$entry$point_size, 3.5)
})

test_that("point size works for a single point, a line and repeated points", {
  expect_identical(cnx_default_point_size(cbind(1, 1)), 1)
  line <- cbind(seq(0, 9), 0)
  expect_gt(cnx_default_point_size(line), 0)
  same <- cbind(c(1, 1, 1), c(2, 2, 2))
  expect_gt(cnx_default_point_size(same), 0)
})

test_that("presets are checked and kept in a fixed order", {
  x <- sec_writer(3)
  x$w$add_section(
    "S",
    rows = 1:3,
    xy = cbind(1:3, 1:3),
    presets = list(flip_y = TRUE, rotation_degrees = 90)
  )
  x$w$finalize()
  p <- read_section(x)$entry$presets
  expect_identical(names(p), c("rotation_degrees", "flip_y"))
  expect_identical(p$rotation_degrees, 90L)
  expect_identical(p$flip_y, TRUE)
})

test_that("the feature space is resolved to its id", {
  mat <- Matrix::sparseMatrix(
    i = c(1, 2),
    j = c(1, 2),
    x = c(1, 2),
    dims = c(2, 3),
    dimnames = list(c("g1", "g2"), sprintf("c%d", 1:3))
  )
  x <- sec_writer(3)
  x$w$write_expression(mat, name = "RNA")
  x$w$write_expression(mat, name = "Spatial")
  x$w$add_section("A", rows = 1:3, xy = cbind(1:3, 1:3), expr = "Spatial")
  x$w$add_section("B", rows = 1:3, xy = cbind(1:3, 1:3))
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(m$spatial$sections[[1]]$expr_id, "001")
  expect_identical(m$spatial$sections[[2]]$expr_id, "000")
  expect_null(m$spatial$sections[[1]][["expr"]])
  expect_identical(
    names(m$spatial$sections[[1]])[1:5],
    c("id", "name", "n", "expr_id", "rows")
  )
})

test_that("a section without any expression has a null feature space", {
  x <- sec_writer(3)
  x$w$add_section("A", rows = 1:3, xy = cbind(1:3, 1:3))
  x$w$finalize()
  expect_null(read_section(x)$entry$expr_id)
})

test_that("a section that names a missing feature space stops finalize()", {
  x <- sec_writer(3)
  x$w$add_section("A", rows = 1:3, xy = cbind(1:3, 1:3), expr = "nope")
  expect_error(x$w$finalize(), class = "cnx_bad_section")
  expect_false(dir.exists(x$path))
})

test_that("sample and ROI columns are declared once the columns exist", {
  x <- sec_writer(4)
  x$w$add_meta("sample", c("a", "a", "b", "b"), group = TRUE)
  x$w$add_meta("roi", c("r1", "r2", "r1", "r2"))
  x$w$add_meta("score", c(1, 2, 3, 4))
  x$w$add_section("S", rows = 1:4, xy = cbind(1:4, 1:4))
  x$w$set_spatial(sample_column = "sample", roi_column = "roi")
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_identical(m$spatial$sample_column, "sample")
  expect_identical(m$spatial$roi_column, "roi")
  y <- sec_writer(4)
  y$w$add_meta("score", c(1, 2, 3, 4))
  expect_error(
    y$w$set_spatial(sample_column = "score"),
    class = "cnx_bad_section"
  )
  z <- sec_writer(4)
  expect_error(z$w$set_spatial(roi_column = "nope"), class = "cnx_bad_section")
})

test_that("bad sections are refused", {
  chk <- function(...) {
    x <- sec_writer(5)
    expect_error(x$w$add_section("S", ...), class = "cnx_bad_section")
    expect_false(dir.exists(x$path))
  }
  chk(rows = c(1, 1), xy = cbind(1:2, 1:2)) # a cell twice
  chk(rows = c(1, 9), xy = cbind(1:2, 1:2)) # out of range
  chk(rows = c(0, 2), xy = cbind(1:2, 1:2)) # row 0
  chk(rows = c("c1", "zzz"), xy = cbind(1:2, 1:2)) # unknown cell
  chk(rows = 1:2, xy = cbind(1:3, 1:3)) # wrong number of positions
  chk(rows = 1:2, xy = cbind(1:2, 1:2, 1:2)) # three columns
  chk(rows = 1:2, xy = cbind(c(1, NA), 1:2)) # missing position
  chk(rows = 1:2, xy = cbind(c(1, Inf), 1:2)) # infinite position
  chk(rows = integer(), xy = matrix(numeric(), 0, 2)) # empty
  chk(rows = 1:2, xy = cbind(1:2, 1:2), point_size = -1)
  chk(rows = 1:2, xy = cbind(1:2, 1:2), presets = list(spin = 1))
  chk(rows = 1:2, xy = cbind(1:2, 1:2), presets = list(flip_x = "yes"))
  chk(
    rows = 1:2,
    xy = cbind(1:2, 1:2),
    presets = list(rotation_degrees = NA_real_)
  )
})
