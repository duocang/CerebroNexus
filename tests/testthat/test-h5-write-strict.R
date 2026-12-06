## rhdf5::h5write() runs the write itself inside try(): a write that fails (a
## full disk) is printed and the call returns as if it had worked, leaving a
## file with holes. Every write of the package goes through .h5WriteStrict(),
## which stops instead.

failing_h5dwrite <- function(...) {
  stop("HDF5. Dataset. Write failed.", call. = FALSE)
}

test_that("a failed HDF5 write stops instead of leaving a file with holes", {
  skip_if_not_installed("rhdf5")
  path <- withr::local_tempfile(fileext = ".h5")
  rhdf5::h5createFile(path)
  rhdf5::h5createDataset(path, "x", dims = 10L, storage.mode = "double")
  testthat::local_mocked_bindings(
    H5Dwrite = failing_h5dwrite,
    .package = "rhdf5"
  )
  expect_error(
    .h5WriteStrict(as.double(1:10), path, "x"),
    "Write failed"
  )
  expect_error(
    .h5adPutVector(path, "y", as.double(1:10), "double"),
    "Write failed"
  )
})

test_that("a write that works is written as rhdf5::h5write writes it", {
  skip_if_not_installed("rhdf5")
  path <- withr::local_tempfile(fileext = ".h5")
  rhdf5::h5createFile(path)
  rhdf5::h5createDataset(path, "x", dims = 10L, storage.mode = "double")
  expect_null(.h5WriteStrict(as.double(1:4), path, "x", start = 3, count = 4))
  expect_identical(
    as.double(rhdf5::h5read(path, "x")),
    c(0, 0, 1, 2, 3, 4, 0, 0, 0, 0)
  )
  .h5WriteStrict(c("a", "b"), path, "s", variableLengthString = TRUE)
  expect_identical(as.character(rhdf5::h5read(path, "s")), c("a", "b"))
  ## an error rhdf5 does not catch itself still reaches the caller
  expect_error(.h5WriteStrict(1, file.path(path, "missing.h5"), "x"))
})
