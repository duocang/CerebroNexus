par_writer <- function(n_cells, envir = parent.frame()) {
  dir <- tempfile("cnx-pp-")
  dir.create(dir)
  withr::defer(unlink(dir, recursive = TRUE), envir = envir)
  list(
    w = cnxWriter(file.path(dir, "demo.cnx"), sprintf("c%d", seq_len(n_cells))),
    path = file.path(dir, "demo.cnx")
  )
}

par_files <- function(p) {
  f <- setdiff(list.files(p, recursive = TRUE), "build.json")
  stats::setNames(unname(tools::md5sum(file.path(p, f))), f)
}

test_that("the worker count follows the option and the number of tasks", {
  withr::local_options(cerebro.h5ad_stream_workers = 3)
  expect_identical(cnx_expr_workers(10), 3L)
  expect_identical(cnx_expr_workers(2), 2L)
  expect_identical(cnx_expr_workers(0.5), 1L)
  withr::local_options(cerebro.h5ad_stream_workers = NULL)
  n <- cnx_expr_workers(100)
  expect_true(n >= 1L && n <= 4L)
  withr::local_options(cerebro.h5ad_stream_workers = "x")
  expect_error(cnx_expr_workers(5), class = "cnx_bad_option")
})

test_that("a chunk is written to the same bytes by the worker task and by cnx_write_bytes", {
  dir <- tempfile("cnx-gz-")
  dir.create(dir)
  on.exit(unlink(dir, recursive = TRUE))
  bytes <- as.raw(rep(c(1:200, 7:90), 50))
  a <- cnx_gz_task(list(file = file.path(dir, "x", "a.gz"), bytes = bytes))
  b <- cnx_write_bytes(dir, "b.gz", bytes, NULL, "gzip")
  expect_identical(
    unname(tools::md5sum(file.path(dir, "x", "a.gz"))),
    unname(tools::md5sum(file.path(dir, "b.gz")))
  )
  expect_identical(a$bytes, b$bytes)
  expect_identical(paste0("md5:", a$hash), b$hash)
})

test_that("one worker and four workers write the same bytes", {
  withr::local_options(cerebro.cnx_chunk_bytes = 3000)
  set.seed(21)
  mat <- Matrix::rsparsematrix(
    80,
    300,
    density = 0.4,
    rand.x = function(n) round(stats::rexp(n) * 3 + 0.01, 3)
  )
  dimnames(mat) <- list(sprintf("g%d", 1:80), sprintf("c%d", 1:300))
  write <- function(workers, envir = parent.frame()) {
    withr::local_options(cerebro.h5ad_stream_workers = workers)
    x <- par_writer(300, envir)
    x$w$add_meta("g", rep(c("a", "b", "c"), 100), group = TRUE)
    x$w$write_expression(mat)
    x$w$finalize()
    x$path
  }
  one <- write(1)
  four <- write(4)
  expect_gt(length(par_files(one)), 20L)
  expect_identical(par_files(one), par_files(four))
})

test_that("the stream path with workers gives the same bytes too", {
  withr::local_options(cerebro.cnx_chunk_bytes = 3000)
  set.seed(22)
  mat <- Matrix::rsparsematrix(
    60,
    200,
    density = 0.25,
    rand.x = function(n) round(stats::rexp(n) * 3 + 0.01, 3)
  )
  dimnames(mat) <- list(sprintf("g%d", 1:60), sprintf("c%d", 1:200))
  write <- function(workers, budget, envir = parent.frame()) {
    withr::local_options(
      cerebro.h5ad_stream_workers = workers,
      cerebro.cnx_expr_budget = budget
    )
    x <- par_writer(200, envir)
    x$w$write_expression(mat)
    x$w$finalize()
    x$path
  }
  expect_identical(par_files(write(1, 2^26)), par_files(write(3, 400)))
})

test_that("the daemons of the caller are left alone and the workers are ended", {
  skip_if(mirai::status()$connections > 0, "daemons are already running")
  withr::local_options(
    cerebro.cnx_chunk_bytes = 2000,
    cerebro.h5ad_stream_workers = 2
  )
  set.seed(23)
  mat <- Matrix::rsparsematrix(40, 150, density = 0.3)
  dimnames(mat) <- list(sprintf("g%d", 1:40), sprintf("c%d", 1:150))
  x <- par_writer(150)
  x$w$write_expression(mat)
  x$w$finalize()
  expect_identical(mirai::status()$connections, 0L)
})

test_that("a failing worker is reported and nothing is left behind", {
  skip_on_cran()
  root <- tempfile("cnx-bad-")
  writeLines("a file, not a directory", root)
  on.exit(unlink(root))
  comp <- cnx_expr_compressor(root, workers = 2L)
  on.exit(comp$close(), add = TRUE)
  comp$submit(0, "c/000.bin.gz", as.raw(1:10))
  expect_error(comp$finish(), class = "cnx_worker_failed")
})

test_that("CSR cell partitions preserve empty genes, cell order and chunk bytes", {
  skip_if_not_installed("rhdf5")
  file <- tempfile(fileext = ".h5ad")
  on.exit(unlink(file))
  rhdf5::h5createFile(file)
  rhdf5::h5createGroup(file, "X")
  set.seed(87)
  mat <- Matrix::rsparsematrix(31, 123, density = 0.21)
  mat[5, ] <- 0
  mat[, 59:63] <- 0
  mat <- Matrix::drop0(mat)
  rhdf5::h5write(mat@p, file, "X/indptr")
  rhdf5::h5write(mat@i, file, "X/indices")
  rhdf5::h5write(mat@x, file, "X/data")
  src <- eng_h5_stream(
    list(file = file, prefix = ""),
    "X",
    123L,
    paste0("g", 1:31)
  )
  write <- function(n, bytes = 700, envir = parent.frame()) {
    withr::local_options(
      cerebro.cnx_expr_budget = 160,
      cerebro.cnx_chunk_bytes = bytes,
      cerebro.h5ad_stream_workers = n
    )
    x <- par_writer(123, envir)
    x$w$add_meta("sample", rep(c("one", "two", "three"), 41), group = TRUE)
    x$w$write_expression(src)
    x$w$finalize()
    par_files(x$path)
  }
  reference <- write(1L)
  progress <- numeric()
  src$report <- function(fraction) {
    progress <<- c(progress, fraction)
  }
  expect_identical(reference, write(3L))
  expect_true(all(diff(progress) >= 0))
  expect_equal(tail(progress, 1L), 1)
  expect_true(any(progress > 0 & progress <= 0.5))

  # Every nonempty record exceeds this threshold. All chunks must be
  # compressed by the merge workers, including the final one.
  src$report <- NULL
  expect_identical(write(1L, 8), write(3L, 8))

  # Cancel while the partition tasks are outstanding, not before pool startup.
  requests <- 0L
  cancelled <- NULL
  src$check <- function() {
    requests <<- requests + 1L
    if (requests > 1L) {
      cancelled <<- proc.time()[["elapsed"]]
      stop("cancelled by test")
    }
  }
  expect_error(write(2L), "cancelled by test")
  expect_lt(proc.time()[["elapsed"]] - cancelled, 5)
})
