# The expansion levels of the clonal projection are one definition used by the writer and by the Viewer. The file
# tests/specialist-fixtures/clone-bins.json is the copy both sides are held to (the Viewer's unit test compares its
# constants with the same file).
test_that("the writer's expansion levels are the ones the Viewer is held to", {
  want <- jsonlite::read_json(
    test_path("..", "specialist-fixtures", "clone-bins.json"),
    simplifyVector = FALSE
  )
  bins <- CNX_CLONE_BINS
  expect_identical(
    vapply(want$bins, function(b) b$level, ""),
    bins$level
  )
  expect_identical(
    vapply(want$bins, function(b) b$color, ""),
    bins$color
  )
  upper <- vapply(
    want$bins,
    function(b) if (is.null(b$upper)) Inf else b$upper,
    0
  )
  expect_identical(upper, bins$upper)
  expect_identical(want$other, CNX_CLONE_OTHER_COLOR)
})
