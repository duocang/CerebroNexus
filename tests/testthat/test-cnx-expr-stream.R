stream_writer <- function(n_cells, envir = parent.frame()) {
  dir <- tempfile("cnx-s-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  path <- file.path(dir, "demo.cnx")
  list(
    w = cnxWriter(path, sprintf("c%d", seq_len(n_cells))),
    path = path,
    dir = dir
  )
}

stream_matrix <- function(genes, cells, density = 0.1, seed = 1) {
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

# every file of a data set with its checksum, build.json left out (it holds the
# time)
tree_sums <- function(path) {
  files <- setdiff(list.files(path, recursive = TRUE), "build.json")
  stats::setNames(unname(tools::md5sum(file.path(path, files))), files)
}

write_with_budget <- function(
  mat,
  budget,
  ...,
  n_cells = ncol(mat),
  envir = parent.frame()
) {
  withr::local_options(cerebro.cnx_expr_budget = budget)
  x <- stream_writer(n_cells, envir)
  x$w$write_expression(mat, ...)
  x$w$finalize()
  x
}

test_that("the stream path writes the same bytes as the memory path", {
  withr::local_options(cerebro.cnx_chunk_bytes = 4000)
  mat <- stream_matrix(60, 300, density = 0.2, seed = 11)
  mem <- write_with_budget(mat, 2^26)
  expect_gt(length(mat@x), 1000)
  for (budget in c(20, 500, 5000)) {
    str <- write_with_budget(mat, budget)
    expect_identical(tree_sums(str$path), tree_sums(mem$path))
  }
  d <- cnx_read_json(file.path(mem$path, "manifest.json"))
  expect_gt(d$expression[[1]]$n_chunks, 5L)
})

test_that("the stream path handles many genes in several slices", {
  mat <- stream_matrix(2500, 150, density = 0.03, seed = 12)
  mem <- write_with_budget(mat, 2^26)
  str <- write_with_budget(mat, 800)
  expect_identical(tree_sums(str$path), tree_sums(mem$path))
})

test_that("genes with no value, explicit zeros and tiny values do not change the bytes", {
  mat <- stream_matrix(40, 100, density = 0.15, seed = 13)
  mat[c(1, 7, 40), ] <- 0
  mat[3, 5] <- 1e-60
  mat <- methods::as(mat, "CsparseMatrix")
  mat@x[2] <- 0 # a stored zero
  mem <- write_with_budget(mat, 2^26)
  str <- write_with_budget(mat, 300)
  expect_identical(tree_sums(str$path), tree_sums(mem$path))
})

test_that("a dense matrix and shuffled columns take the stream path too", {
  withr::local_options(cerebro.cnx_chunk_bytes = 2000)
  mat <- stream_matrix(30, 80, density = 0.3, seed = 14)
  shuffled <- mat[, sample(ncol(mat))]
  mem <- write_with_budget(mat, 2^26)
  str <- write_with_budget(shuffled, 400)
  expect_identical(tree_sums(str$path), tree_sums(mem$path))
  dense <- write_with_budget(as.matrix(mat), 400)
  expect_identical(tree_sums(dense$path), tree_sums(mem$path))
})

test_that("a source read in blocks, with no count of values, is streamed", {
  mat <- stream_matrix(50, 200, density = 0.2, seed = 15)
  reads <- list()
  src <- cnx_cell_source(
    n_cells = ncol(mat),
    n_genes = nrow(mat),
    read = function(from, to) {
      reads[[length(reads) + 1L]] <<- c(from, to)
      mat[, from:to, drop = FALSE]
    },
    genes = rownames(mat)
  )
  withr::local_options(cerebro.cnx_expr_budget = 400)
  x <- stream_writer(200)
  x$w$write_expression(src)
  x$w$finalize()
  mem <- write_with_budget(mat, 2^26)
  expect_identical(tree_sums(x$path), tree_sums(mem$path))
  # read once, in order, with no overlap and nothing missed
  ranges <- do.call(rbind, reads)
  expect_gt(nrow(ranges), 3L)
  expect_identical(ranges[1, 1], 1)
  expect_identical(ranges[nrow(ranges), 2], 200)
  expect_identical(ranges[-1, 1], ranges[-nrow(ranges), 2] + 1)
})

test_that("blocks follow the density of the cells so a dense stretch stays small", {
  mat <- stream_matrix(40, 400, density = 0.05, seed = 16)
  mat[, 201:400] <- stream_matrix(40, 200, density = 0.9, seed = 17)
  sizes <- list()
  src <- cnx_cell_source(
    n_cells = 400,
    n_genes = 40,
    read = function(from, to) {
      sizes[[length(sizes) + 1L]] <<- Matrix::nnzero(mat[, from:to])
      mat[, from:to, drop = FALSE]
    },
    nnz = Matrix::nnzero(mat),
    genes = rownames(mat)
  )
  withr::local_options(cerebro.cnx_expr_budget = 2000)
  x <- stream_writer(400)
  x$w$write_expression(src)
  x$w$finalize()
  # a block aims at a quarter of the budget; the first dense block may be over
  # by what the earlier density did not predict, the later ones are not
  sizes <- unlist(sizes)
  expect_lt(median(sizes), 2000 / 4 * 1.5)
  expect_lt(sizes[length(sizes)], 2000)
})

test_that("the scratch files are removed", {
  mat <- stream_matrix(20, 60, density = 0.3, seed = 18)
  x <- write_with_budget(mat, 100)
  expect_identical(list.files(x$dir, all.files = TRUE, no.. = TRUE), "demo.cnx")
})

test_that("a failing source leaves nothing behind", {
  src <- cnx_cell_source(
    n_cells = 6,
    n_genes = 3,
    read = function(from, to) matrix(1, 2, to - from + 1), # wrong rows
    nnz = 100,
    genes = c("a", "b", "c")
  )
  x <- stream_writer(6)
  withr::local_options(cerebro.cnx_expr_budget = 10)
  expect_error(x$w$write_expression(src), class = "cnx_bad_expression")
  expect_identical(
    list.files(x$dir, all.files = TRUE, no.. = TRUE),
    character()
  )
  bad <- cnx_cell_source(
    n_cells = 6,
    n_genes = 2,
    read = function(from, to) {
      m <- matrix(1, 2, to - from + 1)
      m[1, 1] <- NA
      m
    },
    nnz = 100,
    genes = c("a", "b")
  )
  y <- stream_writer(6)
  expect_error(y$w$write_expression(bad), class = "cnx_bad_expression")
})

test_that("a source with the wrong number of cells is refused", {
  src <- cnx_cell_source(
    n_cells = 5,
    n_genes = 2,
    read = function(from, to) matrix(1, 2, to - from + 1),
    nnz = 10,
    genes = c("a", "b")
  )
  x <- stream_writer(6)
  expect_error(x$w$write_expression(src), class = "cnx_bad_expression")
})

test_that("the budget option is checked", {
  withr::local_options(cerebro.cnx_expr_budget = 1)
  expect_error(cnx_expr_budget(), class = "cnx_bad_option")
})
