group_writer <- function(n_cells, envir = parent.frame()) {
  dir <- tempfile("cnx-g-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n_cells))), path = path)
}

group_matrix <- function(genes, cells, density = 0.3, seed = 1) {
  set.seed(seed)
  m <- Matrix::rsparsematrix(
    genes,
    cells,
    density = density,
    rand.x = function(n) round(stats::rexp(n) * 3 + 0.01, 3)
  )
  dimnames(m) <- list(
    sprintf("g%d", seq_len(genes)),
    sprintf("c%d", seq_len(cells))
  )
  m
}

read_gs <- function(path, which = 1L, expr = 1L) {
  m <- cnx_read_json(file.path(path, "manifest.json"))
  e <- m[["expression"]][[expr]]
  g <- e[["groupstats"]][[which]]
  read1 <- function(res) {
    cnx_read_array(
      file.path(path, res[["path"]]),
      res[["dtype"]],
      unlist(res[["shape"]]),
      res[["codec"]]
    )
  }
  list(
    id = g[["id"]],
    mean = read1(g[["mean"]]),
    pct = read1(g[["pct"]]),
    entry = e,
    manifest = m
  )
}

expected_stats <- function(mat, level) {
  dense <- matrix(cnx_round_f32(as.matrix(mat)), nrow(mat))
  lv <- sort(unique(level))
  list(
    mean = vapply(
      lv,
      function(l) rowMeans(dense[, level == l, drop = FALSE]),
      double(nrow(mat))
    ),
    pct = vapply(
      lv,
      function(l) rowMeans(dense[, level == l, drop = FALSE] != 0),
      double(nrow(mat))
    )
  )
}

test_that("group statistics are the mean and the share of cells with a value", {
  mat <- group_matrix(25, 90, seed = 2)
  grp <- rep(c("b", "a", "c"), length.out = 90)
  x <- group_writer(90)
  x$w$add_meta("cluster", grp, group = TRUE)
  x$w$write_expression(mat)
  x$w$finalize()
  s <- read_gs(x$path)
  want <- expected_stats(mat, grp)
  expect_identical(s$id, "000")
  expect_identical(dim(s$mean), c(25L, 3L))
  expect_equal(unname(s$mean), unname(want$mean), tolerance = 1e-6)
  expect_equal(unname(s$pct), unname(want$pct), tolerance = 1e-6)
  e <- s$entry
  expect_identical(
    e[["groupstats"]][[1]][["mean"]][["path"]],
    "groupstats/000/000.mean.f32"
  )
  expect_identical(
    e[["groupstats"]][[1]][["pct"]][["path"]],
    "groupstats/000/000.pct.f32"
  )
  expect_identical(
    unlist(e[["groupstats"]][[1]][["mean"]][["shape"]]),
    c(25L, 3L)
  )
})

test_that("levels follow the metadata column, including an N/A level and unused levels", {
  mat <- group_matrix(10, 40, seed = 3)
  f <- factor(
    rep(c("x", NA, "y"), length.out = 40),
    levels = c("x", "unused", "y")
  )
  x <- group_writer(40)
  x$w$add_meta("f", f, group = TRUE)
  x$w$write_expression(mat)
  x$w$finalize()
  s <- read_gs(x$path)
  expect_identical(dim(s$mean), c(10L, 4L)) # x, unused, y, N/A
  expect_true(all(is.na(s$mean[, 2])))
  expect_true(all(is.na(s$pct[, 2])))
  dense <- matrix(cnx_round_f32(as.matrix(mat)), 10)
  na_cells <- is.na(f)
  expect_equal(s$mean[, 4], rowMeans(dense[, na_cells]), tolerance = 1e-6)
  expect_equal(
    s$pct[, 3],
    rowMeans(dense[, which(f == "y")] != 0),
    tolerance = 1e-6
  )
})

test_that("two grouping columns, in the order they were added, and a numeric column is left out", {
  mat <- group_matrix(12, 60, seed = 4)
  a <- rep(c("p", "q"), 30)
  b <- rep(c("u", "v", "w"), 20)
  x <- group_writer(60)
  x$w$add_meta("a", a, group = TRUE)
  x$w$add_meta("n", seq_len(60))
  x$w$add_meta("b", b, group = TRUE)
  x$w$write_expression(mat)
  x$w$finalize()
  s1 <- read_gs(x$path, 1)
  s2 <- read_gs(x$path, 2)
  expect_identical(s1$id, "000")
  expect_identical(s2$id, "002")
  expect_equal(
    unname(s2$mean),
    unname(expected_stats(mat, b)$mean),
    tolerance = 1e-6
  )
  expect_length(s1$entry[["groupstats"]], 2L)
})

test_that("group_columns picks, skips or refuses columns", {
  mat <- group_matrix(8, 30, seed = 5)
  g1 <- rep(c("a", "b"), 15)
  g2 <- rep(c("c", "d", "e"), 10)
  make <- function(envir = parent.frame()) {
    x <- group_writer(30, envir)
    x$w$add_meta("g1", g1, group = TRUE)
    x$w$add_meta("g2", g2, group = TRUE)
    x$w$add_meta("plain", g1)
    x
  }
  x <- make()
  x$w$write_expression(mat, group_columns = "g2")
  x$w$finalize()
  s <- read_gs(x$path)
  expect_identical(s$id, "001")
  expect_length(s$entry[["groupstats"]], 1L)
  y <- make()
  y$w$write_expression(mat, group_columns = character())
  y$w$finalize()
  expect_length(
    read_gs_entry <- cnx_read_json(file.path(y$path, "manifest.json"))[[
      "expression"
    ]][[1]][["groupstats"]],
    0L
  )
  expect_false(dir.exists(file.path(y$path, "groupstats")))
  z <- make()
  expect_error(
    z$w$write_expression(mat, group_columns = "plain"),
    class = "cnx_bad_expression"
  )
  zz <- make()
  expect_error(
    zz$w$write_expression(mat, group_columns = "nope"),
    class = "cnx_bad_expression"
  )
})

test_that("a column added after the expression has no statistics", {
  mat <- group_matrix(8, 30, seed = 6)
  x <- group_writer(30)
  x$w$write_expression(mat)
  x$w$add_meta("late", rep(c("a", "b"), 15), group = TRUE)
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_length(m[["expression"]][[1]][["groupstats"]], 0L)
})

test_that("the stream path gives the same group statistics, byte for byte", {
  withr::local_options(cerebro.cnx_chunk_bytes = 3000)
  mat <- group_matrix(80, 200, density = 0.2, seed = 7)
  grp <- sample(c("a", "b", "c", "d"), 200, replace = TRUE)
  write <- function(budget) {
    withr::local_options(cerebro.cnx_expr_budget = budget)
    x <- group_writer(200, envir = parent.frame())
    x$w$add_meta("g", grp, group = TRUE)
    x$w$write_expression(mat)
    x$w$finalize()
    x
  }
  a <- write(2^26)
  b <- write(300)
  files <- function(p) {
    f <- setdiff(list.files(p, recursive = TRUE), "build.json")
    stats::setNames(unname(tools::md5sum(file.path(p, f))), f)
  }
  expect_identical(files(a$path), files(b$path))
  expect_true("groupstats/000/000.mean.f32" %in% names(files(a$path)))
})

test_that("a gene with no value has zero mean and zero share in every level", {
  mat <- group_matrix(5, 20, seed = 8)
  mat[2, ] <- 0
  mat <- Matrix::drop0(mat)
  x <- group_writer(20)
  x$w$add_meta("g", rep(c("a", "b"), 10), group = TRUE)
  x$w$write_expression(mat)
  x$w$finalize()
  s <- read_gs(x$path)
  expect_identical(s$mean[2, ], c(0, 0))
  expect_identical(s$pct[2, ], c(0, 0))
})

test_that("the statistics are fast enough for tens of thousands of genes", {
  skip_on_cran()
  mat <- group_matrix(6000, 400, density = 0.05, seed = 9)
  x <- group_writer(400)
  x$w$add_meta("g", sprintf("L%02d", rep(1:40, 10)), group = TRUE)
  t <- system.time(x$w$write_expression(mat))[["elapsed"]]
  x$w$finalize()
  expect_lt(t, 30)
})

test_that("statistics and the gene index are right across the batches the chunker works in", {
  # more genes than a batch (512) several times over, some of them empty, two
  # grouping columns of different sizes
  mat <- group_matrix(1300, 60, density = 0.2, seed = 11)
  mat[c(1, 512, 513, 1024, 1300), ] <- 0
  g1 <- rep(c("b", "a", "c", "d", "a"), length.out = 60)
  g2 <- rep(c("x", "y"), 30)
  x <- group_writer(60)
  x$w$add_meta("g1", g1, group = TRUE)
  x$w$add_meta("g2", g2, group = TRUE)
  x$w$write_expression(mat)
  x$w$finalize()
  for (which in 1:2) {
    s <- read_gs(x$path, which)
    want <- expected_stats(mat, list(g1, g2)[[which]])
    expect_equal(unname(s$mean), unname(want$mean), tolerance = 1e-6)
    expect_equal(unname(s$pct), unname(want$pct), tolerance = 1e-6)
  }
  e <- s$entry
  idx <- cnx_read_packed(file.path(x$path, e$index$path), e$index$parts)
  dense <- matrix(cnx_round_f32(as.matrix(mat)), nrow(mat))
  expect_identical(idx$nnz, as.integer(rowSums(dense != 0)))
  expect_equal(idx$max, cnx_round_f32(pmax(0, apply(dense, 1, max))))
  expect_equal(
    idx$mean,
    cnx_round_f32(rowSums(dense) / ncol(dense)),
    tolerance = 1e-6
  )
  empty <- c(1, 512, 513, 1024, 1300)
  expect_true(all(idx$nnz[empty] == 0L))
  expect_true(all(idx$chunk[empty] == 0L))
  expect_true(all(idx$offset[empty] == 0L))
})
