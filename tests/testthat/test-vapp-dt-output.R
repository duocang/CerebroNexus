test_that("vapp_dt_output renders a lightweight native table container with zero dependencies", {
  out <- vapp_dt_output("tbl")
  html <- as.character(htmltools::renderTags(out)$html)
  expect_match(html, 'id="tbl"', fixed = TRUE)
  expect_match(html, 'class="cnx-table-output"', fixed = TRUE)
  expect_length(htmltools::findDependencies(out), 0L)
})

test_that("vapp_table_payload serializes columnar data and options without loading DT", {
  df <- data.frame(
    group = factor(c("A", "B")),
    gene = c("TP53", "MYC"),
    p_val = c(1e-5, 0.04),
    flag = c(TRUE, FALSE),
    stringsAsFactors = FALSE
  )
  p <- vapp_table_payload(
    df,
    highlight = TRUE,
    colors = c(A = "#ff0000", B = "#00ff00")
  )
  expect_identical(unlist(p$columns), c("group", "gene", "p_val", "flag"))
  expect_identical(
    unlist(p$types),
    c("factor", "character", "numeric", "logical")
  )
  expect_length(p$data, 4L)
  expect_identical(as.vector(p$data[[1L]]), c("A", "B"))
  expect_true(p$highlight)
})

test_that("vapp_dt_output does not load the DT namespace in a fresh R process", {
  rscript <- file.path(
    R.home("bin"),
    if (.Platform$OS.type == "windows") "Rscript.exe" else "Rscript"
  )
  skip_if_not(file.exists(rscript))
  pkg_root <- normalizePath(testthat::test_path("..", ".."), winslash = "/")
  tf <- tempfile(fileext = ".R")
  on.exit(unlink(tf), add = TRUE)
  writeLines(
    c(
      "env <- new.env(parent = baseenv())",
      sprintf("sys.source('%s/R/vapp_dt_output.R', envir = env)", pkg_root),
      "out <- env$vapp_dt_output('tbl')",
      "invisible(htmltools::renderTags(out))",
      "cat('DT' %in% loadedNamespaces())"
    ),
    tf
  )
  res <- system2(rscript, c("--vanilla", tf), stdout = TRUE, stderr = TRUE)
  expect_identical(attr(res, "status"), NULL)
  expect_identical(tail(trimws(res), 1L), "FALSE")
})
