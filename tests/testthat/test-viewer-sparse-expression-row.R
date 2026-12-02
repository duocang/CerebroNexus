## A gene of an embedded dgCMatrix is read by bisecting each cell's sorted row
## indices instead of `matrix[gene, ]`, which scans every stored value.

sparse_row_fixture <- function() {
  skip_if_not_installed("Matrix")
  set.seed(11L)
  dense <- matrix(0, nrow = 40L, ncol = 60L)
  dense[sample(length(dense), 500L)] <- round(stats::rexp(500L), 3)
  dense[7L, ] <- 0
  dense[, 13L] <- 0
  dense[40L, 60L] <- 2.5
  dense[1L, 1L] <- 1.5
  dimnames(dense) <- list(paste0("g", seq_len(40L)), paste0("c", seq_len(60L)))
  list(dense = dense, sparse = methods::as(dense, "CsparseMatrix"))
}

test_that("a sparse row equals the Matrix row for every gene and cell order", {
  fixture <- sparse_row_fixture()
  scope <- viewer_runtime_env()
  for (row in seq_len(nrow(fixture$dense))) {
    expect_identical(
      scope$viewerSparseRow(fixture$sparse, row),
      unname(fixture$dense[row, ])
    )
  }
  for (cols in list(c(60L, 1L, 13L, 13L, 30L), 5L, integer())) {
    expect_identical(
      scope$viewerSparseRow(fixture$sparse, 3L, cols),
      unname(fixture$dense[3L, cols])
    )
  }
})

test_that("an embedded dataset reads its genes through the sparse rows", {
  fixture <- sparse_row_fixture()
  scope <- viewer_runtime_env()
  dataset <- new.env()
  dataset$expression <- fixture$sparse
  dataset$getExpressionRow <- function(...) stop("R6 row read")
  dataset$getExpressionMatrix <- function(...) stop("R6 matrix read")

  expect_identical(
    scope$viewerExpressionRow(dataset, NULL, "g5"),
    unname(fixture$dense["g5", ])
  )
  cells <- c(9L, 2L, 44L)
  expect_identical(
    scope$viewerExpressionValues(dataset, cells, c("g40", "g1")),
    list(
      g40 = unname(fixture$dense["g40", cells]),
      g1 = unname(fixture$dense["g1", cells])
    )
  )
  expect_true(isTRUE(attr(dataset, "cerebro_sparse_rows", exact = TRUE)))
})

test_that("requests the sparse rows cannot answer go to the R6 accessors", {
  fixture <- sparse_row_fixture()
  scope <- viewer_runtime_env()
  dataset <- new.env()
  dataset$expression <- fixture$sparse
  expect_null(scope$viewerSparseExpressionRows(dataset, NULL, "absent"))
  expect_null(scope$viewerSparseExpressionRows(dataset, c("c1", "c2"), "g1"))
  expect_null(scope$viewerSparseExpressionRows(dataset, c(1, 61), "g1"))
  expect_null(scope$viewerSparseExpressionRows(dataset, c(1, NA), "g1"))
  expect_null(
    scope$viewerSparseExpressionRows(dataset, NULL, paste0("g", 1:9))
  )

  dense <- new.env()
  dense$expression <- fixture$dense
  expect_null(scope$viewerSparseExpressionRows(dense, NULL, "g1"))

  ## Row indices out of order within a cell: not a valid dgCMatrix, so the
  ## bisection is not used (and the check is not repeated).
  unsorted <- new.env()
  unsorted$expression <- fixture$sparse
  first <- which(diff(fixture$sparse@p) > 1L)[[1L]]
  at <- fixture$sparse@p[[first]] + 1:2
  unsorted$expression@i[at] <- rev(unsorted$expression@i[at])
  expect_null(scope$viewerSparseExpressionRows(unsorted, NULL, "g1"))
  expect_false(attr(unsorted, "cerebro_sparse_rows", exact = TRUE))
})

test_that("the sparse row helpers are shared with the process-owned readers", {
  ## viewerExpressionRow() and viewerExpressionValues() are evaluated once per
  ## process, where only the helpers named here exist.
  scope <- new.env()
  sys.source(viewer_test_path("source_cache.R"), envir = scope)
  expect_true(all(
    c("viewerSparseRow", "viewerSparseExpressionRows") %in%
      scope$.viewer_process_function_names
  ))
})
