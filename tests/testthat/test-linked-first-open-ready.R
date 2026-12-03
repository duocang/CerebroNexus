## Linked views opened first in a session draws its panel after the first
## readiness report (panels are drawn in animation frames, and one behind the
## data set loading card waits off stage). Without a second report the page
## never finished loading.

test_that("a panel's first frame reports the linked workspace again", {
  source <- paste(
    readLines(viewer_test_path("www", "cell_views.js"), warn = FALSE),
    collapse = "\n"
  )
  expect_match(
    source,
    "firstDraw = Number\\(p\\.canvas\\.dataset\\.pointCount\\) !== D\\.n[\\s\\S]{0,200}if \\(firstDraw\\) notePanelDrawn\\(\\)",
    perl = TRUE
  )
  expect_match(
    source,
    "function notePanelDrawn\\(\\)[\\s\\S]{0,500}reportedPrimaryFor !== D[\\s\\S]{0,80}reportWorkspaceReady\\(\\)",
    perl = TRUE
  )
  expect_match(
    source,
    "function dispatchWorkspaceReady\\([\\s\\S]{0,120}if \\(summary\\.primaryReady\\) reportedPrimaryFor = D",
    perl = TRUE
  )
})

test_that("the primary projection asset is looked up by cell index", {
  source <- paste(
    readLines(viewer_test_path("coordinated_views", "server.R"), warn = FALSE),
    collapse = "\n"
  )
  expect_match(
    source,
    "viewerProjectionAsset\\(\\s*projection,\\s*seq_len\\(primary\\$n\\)\\s*\\)",
    perl = TRUE
  )
  expect_no_match(
    source,
    "viewerProjectionAsset\\(projection, primary\\$cells\\)"
  )
})
