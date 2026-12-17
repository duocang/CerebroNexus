test_that("the DataTables output is the one DT writes, without loading DT", {
  skip_if_not_installed("DT")
  ours <- vapp_dt_output("tbl")
  theirs <- DT::DTOutput("tbl")
  expect_identical(
    as.character(htmltools::renderTags(ours)$html),
    as.character(htmltools::renderTags(theirs)$html)
  )
  deps <- function(x) {
    d <- htmltools::resolveDependencies(htmltools::findDependencies(x))
    vapply(d, function(e) {
      paste(e$name, e$version, e$src$file, paste(e$script, collapse = ","),
        paste(e$stylesheet, collapse = ","), sep = "|")
    }, "")
  }
  expect_identical(deps(ours), deps(theirs))
})
