test_that("named demo paths retain labels and unnamed paths retain folder names", {
  path <- vapp_test_sample()
  paths <- c("HLA & TCR" = path, path, "  " = path)
  entries <- vapp_config_from_paths(paths)$config$datasets
  fallback <- tools::file_path_sans_ext(basename(path))
  expect_identical(vapply(entries, `[[`, "", "name"), c("HLA & TCR", fallback, fallback))
  expect_identical(vapply(entries, `[[`, "", "id"), c("d01", "d02", "d03"))
})
