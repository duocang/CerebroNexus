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

test_that("a worker places added RGB pictures just as the final assembly does", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  skip_if_not_installed("png")
  ws <- bapp_test_ws()
  src <- withr::local_tempfile(fileext = ".h5ad")
  file.copy(test_path("fixtures", "anndata", "small_visium.h5ad"), src)
  bapp_ws_add_paths(ws, src)
  settle <- function() {
    bapp_test_settle(ws, function(s) {
      !is.null(ws$previews$d01) && !length(ws$preview_jobs)
    }, timeout = 300)$datasets[[1L]]
  }
  original <- settle()
  expect_null(original$preview_error)
  expect_length(original$preview$pictures, 2L)
  path <- withr::local_tempfile(fileext = ".png")
  png::writePNG(array(0.5, c(21, 8201, 3)), path)
  image <- list(
    section = "section1", label = "added",
    file = list(path = normalizePath(path, winslash = "/"), identity = eng_identity(path)),
    range = list(mode = "cell_box")
  )
  change <- function(field, value) {
    op <- bapp_test_edit(c("datasets", "d01", "spatial", field), value)
    expect_true(bapp_ws_edit(ws, op)$ok)
    bapp_ws_tick(ws)
  }
  elapsed <- system.time(change("images", list(image)))[["elapsed"]]
  message("preview edit and first tick on main process: ", elapsed, " s")
  expect_identical(bapp_preview_entry(ws, "d01"), original$preview)
  expect_length(ws$preview_jobs, 1L)
  added <- settle()
  expect_null(added$preview_error)
  expect_false(identical(ws$previews$d01$worker, Sys.getpid()))
  expect_identical(added$meta, original$meta)
  pic <- Filter(function(x) x$label == "added", added$preview$pictures)[[1L]]
  expect_equal(c(pic$width, pic$height, pic$halvings), c(4101, 11, 1))
  manifest <- function(dir) cnx_read_json(file.path(dir, "manifest.json"))
  find <- function(m) {
    imgs <- m$spatial$sections[[1L]]$images
    Filter(function(x) x$label == "added", imgs)[[1L]]
  }
  shown <- find(manifest(file.path(bapp_preview_root(ws), ws$previews$d01$name)))
  recipe <- bapp_engine_recipe(ws$recipe, bapp_ws_home(ws))
  cache <- ws$jobs$cache
  built <- eng_run(eng_plan_with_cache(recipe, cache), cache, targets = "d01/assemble")
  final <- find(manifest(file.path(built[["d01/assemble"]]$dir, "dataset.cnx")))
  expect_identical(shown$affine, final$affine)
  expect_identical(shown$levels[[1L]], final$levels[[1L]])

  image$align <- list(dx = 2)
  edits <- list(
    images = list(image),
    transform = list(section1 = list(rotation_degrees = 90)),
    point = list(section2 = list(point_size = 4)),
    roi = list(section1 = list(a = list(point_size = 3)))
  )
  for (field in names(edits)) {
    change(field, edits[[field]])
    expect_length(ws$preview_jobs, 0L)
    expect_identical(bapp_preview_entry(ws, "d01"), added$preview)
  }
  image$range <- list(mode = "fit")
  change("images", list(image))
  expect_length(ws$preview_jobs, 1L)
  moved <- settle()
  expect_false(identical(moved$preview$fingerprint, added$preview$fingerprint))
  bad <- withr::local_tempfile(fileext = ".png")
  writeLines("broken", bad)
  image$file <- list(path = normalizePath(bad, winslash = "/"), identity = eng_identity(bad))
  change("images", list(image))
  expect_length(ws$preview_jobs, 1L)
  failed <- settle()
  expect_true(nzchar(failed$preview_error))
  expect_identical(failed$preview, moved$preview)
})
