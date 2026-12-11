## Fixtures that each load complete viewer scripts under Node and exit non-zero
## on the first failed assertion.

test_that("GPU renderers upload only attributes whose arrays changed", {
  expect_node_fixture(
    "gpu-attribute-upload.js",
    viewer_test_path("www", "cell_points_gpu.js")
  )
})

test_that("Indexed point picking matches the full scan across views and filters", {
  expect_node_fixture("point-grid.js", viewer_test_path("www", "cv-geom.js"))
})

test_that("background image flips in its own frame, rotates with the cells and converts version-1 views", {
  expect_node_fixture(
    "background-rotation.js",
    viewer_test_path("www", "cell_views.js")
  )
})

test_that("shared renderer restores every page and retains late Linked supplements", {
  expect_node_fixture(
    "cell-view-navigation.js",
    viewer_test_path("www", "cell_views.js")
  )
})

test_that("gene selectors search a local list and reject late selections and choices", {
  expect_node_fixture(
    "gene-selector.js",
    viewer_test_path("www", "gene-selector.js")
  )
})

test_that("shared cluster labels are text without background boxes", {
  expect_node_fixture(
    "group-label-text.js",
    viewer_test_path("www", "cell_views.js")
  )
})

test_that("shared lifecycle and background models preserve view semantics", {
  expect_node_fixture(
    "viewer-shared-models.js",
    dirname(viewer_test_path("www", "cell_views.js")),
    pass = "PASS backgrounds"
  )
})

test_that("Linked background settings isolate ROI images and deferred state", {
  expect_node_fixture(
    "linked-background-controls.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS linked background"
  )
})

test_that("Linked views defaults to individual spatial scenes and preserves edits", {
  expect_node_fixture(
    "linked-spatial-defaults.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS individual-scene defaults"
  )
})

test_that("startup waits for the active page and releases errors and empty results", {
  expect_node_fixture(
    "startup-lifecycle.js",
    viewer_test_path("www", "startup.js"),
    pass = "PASS startup readiness"
  )
})

test_that("the browser table of selected cells matches the DT table's rules", {
  expect_node_fixture(
    "selection-table.js",
    viewer_test_path("www", "selection-table.js")
  )
})

test_that("a colour-only change of a panel's GPU points writes the bytes the byte-by-byte version wrote", {
  expect_node_fixture(
    "gpu-colours-fast.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS the colour update writes the bytes"
  )
})

test_that("a panel's paint sequence by radix sort is the one the float-key sort found", {
  expect_node_fixture(
    "paint-sequence-radix.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS a panel paint sequence by radix sort"
  )
})

test_that("cell names are decoded in slices that give way to the event loop and are the names one decode gives", {
  expect_node_fixture(
    "cell-names-sliced.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS the cell names decoded in slices"
  )
})

test_that("only a streaming Spatial grid paints before its cell names arrive", {
  expect_node_fixture(
    "defer-frame-cell-names.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS only a streaming grid defers its cell names"
  )
})

test_that("deferred cell names still reach a grid recoloured before they arrive", {
  expect_node_fixture(
    "deferred-names-recolour.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS deferred cell names reach a recoloured grid"
  )
})

test_that("a deferred grid picture is asked for before the panel's point size is chosen", {
  expect_node_fixture(
    "deferred-image-point-size.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS a deferred grid picture is asked for before the point size"
  )
})

test_that("a superseded background picture that fails leaves the newer one's state", {
  expect_node_fixture(
    "stale-image-error.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS a superseded picture that fails does not mark the newer one failed"
  )
})

test_that("a selection made before a grid's cell names arrive is kept by row", {
  expect_node_fixture(
    "selection-stash-pending-names.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS a selection made before the cell names arrive is kept by row"
  )
})

test_that("a Details card opened before a grid's cell names asks once they arrive", {
  expect_node_fixture(
    "card-pending-cell-name.js",
    viewer_test_path("www", "cell_views.js"),
    pass = "PASS a Details card opened before the cell names asks once they arrive"
  )
})

test_that("a page whose WebGPU gave no adapter says so", {
  expect_node_fixture(
    "webgpu-adapter-missing.js",
    viewer_test_path("www", "cell_points_gpu.js"),
    pass = "PASS a page without a WebGPU adapter says so"
  )
})
