# B-20: the table of bundled examples is the only place that says which ids
# exist and where their files are.

test_that("every example has what the page and the engine need, and the ids are their own", {
  examples <- eng_examples()
  ids <- vapply(examples, function(e) e$id, "")
  expect_false(anyDuplicated(ids) > 0L)
  expect_true(all(grepl("^[a-z0-9_]+$", ids)))
  for (e in examples) {
    expect_true(nzchar(e$label), info = e$id)
    expect_true(nzchar(e$detail), info = e$id)
    expect_true(is.logical(e$fetch) && length(e$fetch) == 1L, info = e$id)
    # no path of the machine, and nothing that leads out of the package
    expect_false(grepl("^[/\\\\]|^[A-Za-z]:|\\.\\.", e$file), info = e$id)
  }
})

test_that("a file that is fetched on first use is one the demo files can download", {
  for (e in Filter(function(e) e$fetch, eng_examples())) {
    expect_true(e$file %in% .demo_data_files$path, info = e$id)
  }
  # and one that comes with the package is there
  for (e in Filter(function(e) !e$fetch, eng_examples())) {
    expect_true(file.exists(eng_example_path(e$id)), info = e$id)
  }
})

test_that("an example is found by its id, and only by an id of the table", {
  path <- eng_example_path("pbmc_seurat")
  expect_equal(basename(path), "pbmc_seurat.rds")
  expect_equal(basename(eng_example_path("pbmc_sce")), "pbmc_SCE.rds")
  for (bad in c(
    "../../DESCRIPTION",
    "..\\..\\DESCRIPTION",
    "pbmc_seurat.rds",
    "pbmc_seurat/../pbmc_seurat",
    "pbmc",
    "demo_spatial_visium",
    "example",
    "",
    NA_character_
  )) {
    expect_error(
      eng_example_path(bad),
      class = "eng_missing_file",
      info = deparse(bad)
    )
  }
  expect_error(eng_example_path(NULL), class = "eng_missing_file")
  expect_error(
    eng_example_path(c("pbmc_seurat", "pbmc_sce")),
    class = "eng_missing_file"
  )
})

test_that("a file that is not in the package is downloaded, and a download that fails says so", {
  e <- Filter(function(e) e$fetch, eng_examples())[[1L]]
  fetched <- NULL
  testthat::local_mocked_bindings(
    .demoDataPath = function(path) file.path(tempdir(), "no-such", path),
    .demoDataFetch = function(paths, quiet = FALSE, refs = NULL) {
      fetched <<- paths
      stop("Could not download the demo file x. Check the internet connection.")
    }
  )
  expect_error(eng_example_path(e$id), "Could not download")
  expect_equal(fetched, e$file)
  # an example that is not fetched is not downloaded: its file is missing
  fetched <- NULL
  expect_error(eng_example_path("pbmc_seurat"), class = "eng_missing_file")
  expect_null(fetched)
})

test_that("the check before publishing can be the full one", {
  seen <- character()
  testthat::local_mocked_bindings(
    validateCerebro = function(path, level = "manifest") {
      seen <<- c(seen, level)
      list(ok = TRUE)
    }
  )
  expect_null(eng_validate_cnx("x"))
  expect_null(eng_validate_cnx("x", "full"))
  expect_equal(seen, c("manifest", "full"))
  expect_error(
    buildCerebro(eng_recipe_empty("x"), validation = "everything"),
    "should be one of"
  )
})

test_that("a demonstration builds with the full check and a local Builder with the manifest one", {
  expect_equal(
    bapp_build_validation(bapp_workspace(tasks = bapp_tasks_empty)),
    "manifest"
  )
  root <- withr::local_tempdir()
  ws <- bapp_workspace(
    NULL,
    scratch = bapp_demo_session_dir(root),
    tasks = bapp_tasks_empty,
    demo = bapp_demo_new(bapp_demo_limits(4L, 15))
  )
  expect_equal(bapp_build_validation(ws), "full")
  seen <- NULL
  testthat::local_mocked_bindings(
    buildCerebro = function(recipe, ..., validation = "manifest") {
      seen <<- validation
      stop("stop here")
    }
  )
  bapp_publish_run(list(), tempdir(), NULL, character(), validation = "full")
  expect_equal(seen, "full")
})
