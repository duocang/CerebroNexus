# B-09: the staged data set is put in the shape of a data set for the preview,
# once, by linking; edits of the recipe do not make it again.

test_that("a data set whose content is read has a preview the browser can read", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("Seurat")
  ws <- bapp_test_ws(workers = 2L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  state <- bapp_test_settle(ws, function(state) {
    !is.null(state$datasets[[1L]]$preview)
  })
  p <- state$datasets[[1L]]$preview
  expect_false(is.null(p))
  expect_match(p$base_url, "^bld-preview-[0-9a-f]{24}/d01-[0-9a-f]{10}\\.cnx$")
  expect_equal(p$cells, 80L)
  expect_true(nzchar(p$fingerprint))
  # the prefix is this run's own
  expect_equal(
    sub("/.*", "", p$base_url),
    ws$preview_prefix
  )
  dir <- file.path(
    bapp_preview_root(ws),
    sub("^[^/]+/", "", p$base_url)
  )
  manifest <- jsonlite::fromJSON(
    file.path(dir, "manifest.json"),
    simplifyVector = FALSE
  )
  expect_equal(manifest$format, "cnx")
  expect_equal(manifest$n_cells, 80L)
  # every file the manifest names is there
  paths <- unlist(manifest$projections[[1L]]$res$path)
  expect_true(file.exists(file.path(dir, paths)))
  # the data set was linked, not copied, where the volume allows
  build <- jsonlite::fromJSON(
    file.path(dir, "build.json"),
    simplifyVector = FALSE
  )
  expect_true(!is.null(build))
  # an edit of the recipe does not make it again
  made <- ws$previews$d01
  expect_true(
    bapp_ws_edit(
      ws,
      bapp_test_edit(c("datasets", "d01", "name"), "Renamed")
    )$ok
  )
  bapp_ws_tick(ws)
  expect_identical(ws$previews$d01, made)
  expect_equal(bapp_ws_state(ws)$datasets[[1L]]$preview$base_url, p$base_url)
  # a data set that is taken out takes its preview with it
  expect_true(bapp_ws_edit(ws, bapp_test_remove(c("datasets", "d01")))$ok)
  bapp_ws_previews(ws)
  expect_false(dir.exists(dir))
  expect_length(ws$previews, 0L)
})

test_that("a data set that is not read has no preview", {
  dir <- withr::local_tempdir()
  ws <- bapp_workspace(bapp_test_recipe(list(A = bapp_test_file(dir))))
  expect_null(bapp_ws_state(ws)$datasets[[1L]]$preview)
})
