read_writer <- function(n_cells, envir = parent.frame()) {
  dir <- tempfile("cnx-r-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(w = cnxWriter(path, sprintf("c%d", seq_len(n_cells))), path = path)
}

read_matrix <- function(genes, cells, density = 0.15, seed = 1) {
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

open_space <- function(path, expr = NULL) {
  cnx_expr_open(path, cnx_read_json(file.path(path, "manifest.json")), expr)
}

# the source as the reader should give it back: f32 values
as_f32 <- function(mat) {
  matrix(
    cnx_round_f32(as.numeric(as.matrix(mat))),
    nrow(mat),
    dimnames = dimnames(mat)
  )
}

test_that("1, 9 and 200 genes come back equal to the source, for all cells and for a subset", {
  withr::local_options(cerebro.cnx_chunk_bytes = 6000)
  mat <- read_matrix(300, 400, density = 0.1, seed = 31)
  x <- read_writer(400)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  want <- as_f32(mat)
  rows <- c(399L, 5L, 0L, 200L, 17L, 18L, 301L)
  for (n in c(1L, 9L, 200L)) {
    genes <- rownames(mat)[sort(sample(300, n))]
    got <- cnx_expr_expression(fs, genes)
    expect_s4_class(got, "dgCMatrix")
    expect_identical(rownames(got), genes)
    expect_identical(
      as.matrix(got),
      unname(want[genes, , drop = FALSE]) |> `dimnames<-`(list(genes, NULL))
    )
    sub <- cnx_expr_expression(fs, genes, rows = rows)
    expect_identical(
      as.matrix(sub),
      unname(want[genes, rows + 1L, drop = FALSE]) |>
        `dimnames<-`(list(genes, NULL))
    )
  }
})

test_that("genes come back in the order asked, repeats included; dense form works", {
  mat <- read_matrix(20, 50, density = 0.4, seed = 32)
  x <- read_writer(50)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  genes <- c("g7", "g2", "g7")
  got <- cnx_expr_expression(fs, genes, form = "dense")
  expect_true(is.matrix(got))
  expect_identical(got[1, ], got[3, ])
  expect_identical(unname(got[2, ]), as_f32(mat)["g2", ] |> unname())
})

test_that("the mean over genes is added up one gene at a time and equals the dense mean", {
  mat <- read_matrix(60, 120, density = 0.2, seed = 33)
  x <- read_writer(120)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  genes <- rownames(mat)[c(3, 9, 10, 40, 59)]
  want <- colMeans(as_f32(mat)[genes, ])
  expect_equal(
    cnx_expr_expression_mean(fs, genes),
    unname(want),
    tolerance = 1e-12
  )
  rows <- c(100L, 3L, 50L)
  expect_equal(
    cnx_expr_expression_mean(fs, genes, rows = rows),
    unname(want[rows + 1L]),
    tolerance = 1e-12
  )
  all_genes <- rownames(mat)
  expect_equal(
    cnx_expr_expression_mean(fs, all_genes),
    unname(colMeans(as_f32(mat))),
    tolerance = 1e-12
  )
  # a gene named twice counts twice
  expect_equal(
    cnx_expr_expression_mean(fs, c("g3", "g3", "g9")),
    unname((2 * as_f32(mat)["g3", ] + as_f32(mat)["g9", ]) / 3),
    tolerance = 1e-12
  )
})

test_that("gene names and per-gene statistics are read from the index", {
  mat <- read_matrix(30, 80, density = 0.2, seed = 34)
  x <- read_writer(80)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  expect_identical(cnx_expr_genes(fs), rownames(mat))
  st <- cnx_expr_gene_stats(fs)
  dense <- as_f32(mat)
  expect_identical(st$gene, rownames(mat))
  expect_identical(st$nnz, as.integer(rowSums(dense != 0)))
  expect_equal(st$max, pmax(0, apply(dense, 1, max)))
  expect_equal(st$mean, unname(rowMeans(dense)), tolerance = 1e-6)
})

test_that("a matrix written by the stream path reads back the same", {
  withr::local_options(
    cerebro.cnx_expr_budget = 100,
    cerebro.cnx_chunk_bytes = 3000
  )
  mat <- read_matrix(50, 100, density = 0.3, seed = 35)
  x <- read_writer(100)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  got <- cnx_expr_expression(fs, rownames(mat), form = "dense")
  expect_identical(unname(got), unname(as_f32(mat)))
})

test_that("genes with no value read as empty", {
  mat <- read_matrix(10, 30, density = 0.3, seed = 36)
  mat[c(1, 5), ] <- 0
  mat <- Matrix::drop0(mat)
  x <- read_writer(30)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  got <- cnx_expr_expression(fs, c("g1", "g5", "g2"))
  expect_equal(unname(Matrix::rowSums(got != 0)[1:2]), c(0, 0))
  expect_equal(unname(cnx_expr_expression_mean(fs, c("g1", "g5"))), rep(0, 30))
})

test_that("two feature spaces are told apart by name or id", {
  a <- read_matrix(5, 20, density = 0.5, seed = 37)
  b <- read_matrix(8, 20, density = 0.5, seed = 38)
  rownames(b) <- paste0("s", rownames(b))
  x <- read_writer(20)
  x$w$write_expression(a, name = "RNA")
  x$w$write_expression(b, name = "Spatial")
  x$w$finalize()
  m <- cnx_read_json(file.path(x$path, "manifest.json"))
  expect_error(cnx_expr_open(x$path, m), class = "cnx_no_expression")
  expect_error(cnx_expr_open(x$path, m, "nope"), class = "cnx_no_expression")
  expect_identical(
    cnx_expr_genes(cnx_expr_open(x$path, m, "Spatial")),
    rownames(b)
  )
  expect_identical(cnx_expr_genes(cnx_expr_open(x$path, m, "000")), rownames(a))
  expect_identical(cnx_expr_genes(cnx_expr_open(x$path, m, "001")), rownames(b))
  y <- read_writer(20)
  y$w$finalize()
  expect_error(
    cnx_expr_open(y$path, cnx_read_json(file.path(y$path, "manifest.json"))),
    class = "cnx_no_expression"
  )
})

test_that("bad genes and rows are refused", {
  mat <- read_matrix(10, 30, seed = 39)
  x <- read_writer(30)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  expect_error(cnx_expr_expression(fs, "nope"), class = "cnx_bad_genes")
  expect_error(cnx_expr_expression(fs, NA_character_), class = "cnx_bad_genes")
  expect_error(
    cnx_expr_expression(fs, "g1", rows = 30L),
    class = "cnx_bad_rows"
  )
  expect_error(
    cnx_expr_expression(fs, "g1", rows = -1L),
    class = "cnx_bad_rows"
  )
  expect_error(
    cnx_expr_expression(fs, "g1", rows = c(1L, 1L)),
    class = "cnx_bad_rows"
  )
  expect_error(
    cnx_expr_expression(fs, "g1", rows = 1.5),
    class = "cnx_bad_rows"
  )
  expect_error(
    cnx_expr_expression_mean(fs, character()),
    class = "cnx_bad_genes"
  )
})

test_that("a missing or short chunk is an error, not wrong numbers", {
  withr::local_options(cerebro.cnx_chunk_bytes = 2000)
  mat <- read_matrix(40, 100, density = 0.3, seed = 40)
  x <- read_writer(100)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  victim <- file.path(x$path, cnx_chunk_path("000", 1))
  writeBin(readBin(victim, "raw", 12), victim)
  idx <- cnx_expr_index(fs)
  g <- rownames(mat)[which(idx$chunk == 1L & idx$nnz > 0)[1]]
  expect_error(cnx_expr_expression(fs, g), class = "cnx_corrupt")
  unlink(victim)
  expect_error(cnx_expr_expression(fs, g), class = "cnx_missing_file")
})

test_that("group statistics come back named by gene and level, and only where written", {
  mat <- read_matrix(12, 60, density = 0.3, seed = 41)
  grp <- rep(c("b", "a", "c"), 20)
  x <- read_writer(60)
  x$w$add_meta("cluster", grp, group = TRUE)
  x$w$add_meta("other", rep(c("u", "v"), 30), group = TRUE)
  x$w$write_expression(mat, group_columns = "cluster")
  x$w$finalize()
  fs <- open_space(x$path)
  m <- cnx_expr_group_stats(fs, "cluster", "mean")
  p <- cnx_expr_group_stats(fs, "cluster", "pct")
  expect_identical(dimnames(m), list(rownames(mat), c("a", "b", "c")))
  dense <- as_f32(mat)
  expect_equal(m[, "b"], rowMeans(dense[, grp == "b"]), tolerance = 1e-6)
  expect_equal(p[, "c"], rowMeans(dense[, grp == "c"] != 0), tolerance = 1e-6)
  expect_error(cnx_expr_group_stats(fs, "other"), class = "cnx_missing_stats")
  expect_error(cnx_expr_group_stats(fs, "nope"), class = "cnx_bad_meta")
})

test_that("levels kept in a file are used when a column has more than 256", {
  mat <- read_matrix(5, 300, density = 0.5, seed = 42)
  lv <- sprintf("L%03d", 1:300)
  x <- read_writer(300)
  x$w$add_meta("many", lv, group = TRUE)
  x$w$write_expression(mat)
  x$w$finalize()
  fs <- open_space(x$path)
  m <- cnx_expr_group_stats(fs, "many")
  expect_identical(colnames(m), lv)
  expect_identical(dim(m), c(5L, 300L))
})
