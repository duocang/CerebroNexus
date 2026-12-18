test_that("the DataTables output matches DT::DTOutput() including all dependency metadata", {
  skip_if_not_installed("DT")
  ours <- vapp_dt_output("tbl")
  theirs <- DT::DTOutput("tbl")
  expect_identical(
    as.character(htmltools::renderTags(ours)$html),
    as.character(htmltools::renderTags(theirs)$html)
  )
  ours_deps <- htmltools::resolveDependencies(htmltools::findDependencies(ours))
  theirs_deps <- htmltools::resolveDependencies(htmltools::findDependencies(theirs))
  expect_identical(ours_deps, theirs_deps)
  expect_identical(
    as.character(htmltools::renderDependencies(ours_deps)),
    as.character(htmltools::renderDependencies(theirs_deps))
  )
})

test_that("vapp_dt_output does not load the DT namespace in a fresh R process", {
  skip_if_not_installed("DT")
  rscript <- file.path(R.home("bin"), if (.Platform$OS.type == "windows") "Rscript.exe" else "Rscript")
  skip_if_not(file.exists(rscript))
  pkg_root <- normalizePath(testthat::test_path("..", ".."), winslash = "/")
  tf <- tempfile(fileext = ".R")
  on.exit(unlink(tf), add = TRUE)
  writeLines(c(
    "env <- new.env(parent = baseenv())",
    sprintf("sys.source('%s/R/vapp_dt_output.R', envir = env)", pkg_root),
    "out <- env$vapp_dt_output('tbl')",
    "invisible(htmltools::renderTags(out))",
    "cat('DT' %in% loadedNamespaces())"
  ), tf)
  res <- system2(rscript, c("--vanilla", tf), stdout = TRUE, stderr = TRUE)
  expect_identical(trimws(paste(res, collapse = "")), "FALSE")
})
