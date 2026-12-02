## The H5 expression sidecar is written from the arrays of a dgCMatrix. The
## file must be the one HDF5Array::writeTENxMatrix() writes: the Viewer reads
## it as a TENxMatrix and its speed depends on the chunk layout.

h5_dataset_layout <- function(path, dataset) {
  file <- rhdf5::H5Fopen(path, flags = "H5F_ACC_RDONLY")
  on.exit(rhdf5::H5Fclose(file), add = TRUE)
  handle <- rhdf5::H5Dopen(file, dataset)
  on.exit(rhdf5::H5Dclose(handle), add = TRUE, after = FALSE)
  properties <- rhdf5::H5Dget_create_plist(handle)
  on.exit(rhdf5::H5Pclose(properties), add = TRUE, after = FALSE)
  type <- rhdf5::H5Dget_type(handle)
  list(
    chunk = rhdf5::H5Pget_chunk(properties),
    filters = rhdf5::H5Pget_nfilters(properties),
    class = rhdf5::H5Tget_class(type),
    size = rhdf5::H5Tget_size(type)
  )
}

test_that("the H5 expression writer matches writeTENxMatrix", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  set.seed(3)
  cells_by_genes <- abs(Matrix::rsparsematrix(700L, 40L, 0.1))
  ## thirds are not exact as 32-bit floats, so the values stay doubles
  cells_by_genes@x <- (round(cells_by_genes@x * 10) + 1) / 3
  ## a gene nobody expresses, first, last and in the middle
  cells_by_genes[, c(1L, 17L, 40L)] <- 0
  cells_by_genes <- Matrix::drop0(cells_by_genes)
  dimnames(cells_by_genes) <- list(paste0("c", 1:700), paste0("g", 1:40))

  for (level in list(0L, 6L)) {
    expected <- withr::local_tempfile(fileext = ".h5")
    HDF5Array::writeTENxMatrix(
      cells_by_genes,
      expected,
      group = "expression",
      level = level
    )
    ## slices that do not divide the arrays evenly
    for (slice in c(2^24, 97)) {
      written <- withr::local_tempfile(fileext = ".h5")
      .writeTENxExpression(
        cells_by_genes,
        written,
        group = "expression",
        level = level,
        slice = slice
      )
      for (dataset in c(
        "data",
        "indices",
        "indptr",
        "shape",
        "genes",
        "barcodes"
      )) {
        name <- paste0("expression/", dataset)
        info <- paste("level", level, "slice", slice, dataset)
        expect_identical(
          as.vector(rhdf5::h5read(written, name)),
          as.vector(rhdf5::h5read(expected, name)),
          info = info
        )
        expect_identical(
          h5_dataset_layout(written, name),
          h5_dataset_layout(expected, name),
          info = info
        )
      }
      expect_identical(
        as.matrix(HDF5Array::TENxMatrix(written, group = "expression")),
        as.matrix(cells_by_genes)
      )
    }
  }
})

test_that("the H5 expression writer handles a matrix without values", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  empty <- Matrix::sparseMatrix(
    i = integer(),
    j = integer(),
    x = numeric(),
    dims = c(5L, 3L),
    dimnames = list(paste0("c", 1:5), paste0("g", 1:3))
  )
  written <- withr::local_tempfile(fileext = ".h5")
  .writeTENxExpression(empty, written, group = "expression", level = 0L)
  expect_identical(
    as.matrix(HDF5Array::TENxMatrix(written, group = "expression")),
    as.matrix(empty)
  )
})

test_that("a matrix that is not a dgCMatrix goes through writeTENxMatrix", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  dense <- matrix(
    c(0, 2, 0, 1, 0, 3),
    nrow = 3L,
    dimnames = list(paste0("c", 1:3), paste0("g", 1:2))
  )
  written <- withr::local_tempfile(fileext = ".h5")
  .writeTENxExpression(
    DelayedArray::DelayedArray(dense),
    written,
    group = "expression",
    level = 0L
  )
  expect_identical(
    as.matrix(HDF5Array::TENxMatrix(written, group = "expression")),
    dense
  )
})

test_that("values exact as 32-bit floats are stored as floats and read back the same", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  set.seed(8)
  cells_by_genes <- abs(Matrix::rsparsematrix(200L, 30L, 0.2))
  ## eighths (and the counts of a count matrix) are exact in 32 bits
  cells_by_genes@x <- round(cells_by_genes@x * 8) / 8 + 1
  dimnames(cells_by_genes) <- list(paste0("c", 1:200), paste0("g", 1:30))
  expect_true(.float32Exact(cells_by_genes@x))
  expect_true(.float32Exact(cells_by_genes@x, slice = 7))
  expect_false(.float32Exact(c(cells_by_genes@x, 1 / 3)))
  expect_false(.float32Exact(c(1, NA_real_)))
  expect_false(.float32Exact(c(1, 1e300)))
  expect_false(.float32Exact(numeric()))

  written <- withr::local_tempfile(fileext = ".h5")
  .writeTENxExpression(cells_by_genes, written, group = "expression")
  layout <- h5_dataset_layout(written, "expression/data")
  expect_identical(layout$size, 4L)
  expect_identical(layout$chunk, 16384L)
  expect_identical(layout$filters, 2L)
  expect_identical(
    as.vector(rhdf5::h5read(written, "expression/data")),
    cells_by_genes@x
  )
  expect_identical(
    as.matrix(HDF5Array::TENxMatrix(written, group = "expression")),
    as.matrix(cells_by_genes)
  )
})

test_that("a genes x cells matrix is written transposed, a range of genes at a time", {
  skip_if_not_installed("HDF5Array")
  skip_if_not_installed("rhdf5")
  datasets <- c("data", "indices", "indptr", "shape", "genes", "barcodes")
  read_all <- function(path) {
    lapply(stats::setNames(datasets, datasets), function(dataset) {
      as.vector(rhdf5::h5read(path, paste0("expression/", dataset)))
    })
  }
  set.seed(9)
  cases <- list(
    doubles = function(x) x / 3,
    floats = function(x) round(x * 8) / 8 + 1
  )
  for (case in names(cases)) {
    for (cells in c(300L, 1L)) {
      genes_by_cells <- abs(Matrix::rsparsematrix(57L, cells, 0.2))
      genes_by_cells@x <- cases[[case]](genes_by_cells@x)
      ## genes nobody expresses, first, last and in the middle
      genes_by_cells[c(1L, 20L, 57L), ] <- 0
      genes_by_cells <- Matrix::drop0(genes_by_cells)
      dimnames(genes_by_cells) <- list(
        paste0("g", 1:57),
        paste0("c", seq_len(cells))
      )
      expected <- withr::local_tempfile(fileext = ".h5")
      .writeTENxExpression(
        methods::as(Matrix::t(genes_by_cells), "CsparseMatrix"),
        expected,
        group = "expression"
      )
      ## every gene in one range, one gene per range, and ranges in between
      for (budget in c(2^26, 1, 37, 500)) {
        for (slice in c(2^24, 13)) {
          info <- paste(case, cells, "cells, budget", budget, "slice", slice)
          written <- withr::local_tempfile(fileext = ".h5")
          .writeTENxExpression(
            genes_by_cells,
            written,
            group = "expression",
            slice = slice,
            by_gene = TRUE,
            budget = budget
          )
          expect_identical(read_all(written), read_all(expected), info = info)
          for (dataset in c("data", "indices", "indptr")) {
            name <- paste0("expression/", dataset)
            expect_identical(
              h5_dataset_layout(written, name),
              h5_dataset_layout(expected, name),
              info = paste(info, dataset)
            )
          }
        }
      }
      expect_identical(
        as.matrix(HDF5Array::TENxMatrix(written, group = "expression")),
        as.matrix(Matrix::t(genes_by_cells))
      )
    }
  }

  empty <- Matrix::sparseMatrix(
    i = integer(),
    j = integer(),
    x = numeric(),
    dims = c(3L, 5L),
    dimnames = list(paste0("g", 1:3), paste0("c", 1:5))
  )
  written <- withr::local_tempfile(fileext = ".h5")
  .writeTENxExpression(empty, written, group = "expression", by_gene = TRUE)
  expect_identical(
    as.matrix(HDF5Array::TENxMatrix(written, group = "expression")),
    as.matrix(Matrix::t(empty))
  )
})

test_that("the rows of a dgCMatrix are counted and bounded in every column", {
  set.seed(10)
  x <- abs(Matrix::rsparsematrix(23L, 40L, 0.3))
  x[, c(1L, 40L)] <- 0
  x <- Matrix::drop0(x)
  expect_identical(.cscRowCounts(x), as.numeric(Matrix::rowSums(x != 0)))
  expect_identical(
    .cscRowCounts(x, slice = 5),
    as.numeric(Matrix::rowSums(x != 0))
  )
  from <- x@p[-length(x@p)]
  to <- x@p[-1L]
  for (target in c(0L, 1L, 11L, 22L, 23L)) {
    ## values of the rows before `target` in each column
    expect_identical(
      .cscLowerBound(x@i, from, to, target) - from,
      as.integer(Matrix::colSums(x[seq_len(target), , drop = FALSE] != 0)),
      info = paste("target", target)
    )
  }
})
