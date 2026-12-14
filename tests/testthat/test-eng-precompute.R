# Work done ahead (spec 6.6, decision 17).

pre_skip <- function() {
  skip_if_not_installed("mirai")
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
}

pre_source <- function(name = "small_csr.h5ad", env = parent.frame()) {
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", name), f)
  normalizePath(f, winslash = "/")
}

pre_recipe <- function(file, ...) {
  recipe <- eng_recipe_single(
    list(
      kind = "file",
      path = file,
      format = "h5ad",
      identity = eng_identity(file)
    ),
    output = list(dir = tempfile("out"), kind = "datasets")
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", "d01", strsplit(path, ".", fixed = TRUE)[[1L]]),
      edits[[path]]
    )
  }
  recipe
}

pre_start <- function(cache, workers = 2L, env = parent.frame()) {
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  init <- function() NULL
  body(init) <- bquote(
    suppressMessages(pkgload::load_all(.(root), quiet = TRUE))
  )
  environment(init) <- baseenv()
  jobs <- eng_jobs_start(
    cache,
    workers,
    init = init,
    estimate = function(task, cache) 0
  )
  withr::defer(eng_jobs_stop(jobs), envir = env)
  jobs
}

# Calls `eng_precompute()` and waits until it has nothing more to ask for.
pre_settle <- function(jobs, recipe, ..., rounds = 12L) {
  for (i in seq_len(rounds)) {
    out <- eng_precompute(jobs, "o", recipe, ...)
    status <- eng_jobs_wait(jobs, timeout = 120)
    again <- eng_precompute(jobs, "o", recipe, ...)
    if (identical(out$ahead, again$ahead) && identical(out$now, again$now)) {
      return(again)
    }
  }
  again
}

test_that("after the source is added the build is left with assemble only", {
  pre_skip()
  file <- pre_source()
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache)
  recipe <- pre_recipe(file)
  out <- pre_settle(jobs, recipe)
  expect_true(all(c("d01/probe", "d01/ingest") %in% out$now))
  expect_true("d01/expression" %in% out$ahead)
  status <- eng_jobs_status(jobs)
  expect_true(all(status$state == "done"))
  # the tasks of the work ahead are in the record, none of them assemble
  expect_true(all(
    c("probe", "ingest", "expression") %in% status$step
  ))
  expect_false("assemble" %in% status$step)
  # the defaults are counted in the pass over the blocks: no step reads the
  # blocks again for the statistics of the default groups
  expect_false(any(startsWith(status$step, "groupstats")))
  # now the build: everything but assemble is found in the cache
  built <- buildCerebro(recipe, cache = cache, progress = FALSE)
  steps <- built$datasets[[1L]]$steps
  expect_identical(steps$step[!steps$reused], "assemble")
})

test_that("editing the spatial part asks for no work ahead and starts no task", {
  pre_skip()
  file <- pre_source("small_visium.h5ad")
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache)
  first <- pre_settle(jobs, pre_recipe(file))
  tasks <- eng_jobs_status(jobs)
  expect_true(all(c("probe", "ingest", "expression") %in% tasks$step))
  edited <- pre_recipe(
    file,
    spatial.images = list(list(
      section = "section1",
      label = "any",
      align = list(rotation = 5, dx = 2)
    )),
    spatial.transform = list(section1 = list(rotation_degrees = 30)),
    spatial.point = list(section2 = list(point_size = 4)),
    spatial.roi = list(section1 = list(a = list(point_size = 3))),
    spatial.sample_column = "library_id",
    spatial.roi_column = "layer"
  )
  out <- pre_settle(jobs, edited)
  expect_identical(out$now, first$now)
  expect_identical(out$ahead, first$ahead)
  expect_identical(nrow(eng_jobs_status(jobs)), nrow(tasks))
})

test_that("with working ahead switched off only what configuring needs is done", {
  pre_skip()
  file <- pre_source()
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache)
  recipe <- pre_recipe(file)
  out <- pre_settle(jobs, recipe, enabled = FALSE)
  expect_identical(out$ahead, character())
  expect_identical(out$skipped$reason, "disabled")
  status <- eng_jobs_status(jobs)
  expect_setequal(status$step, c("probe", "ingest"))
  expect_false(eng_result_exists(
    cache,
    eng_plan_with_cache(out$recipe, cache)$nodes[["d01/expression"]]$key
  ))
})

test_that("the option is the switch when it is not given", {
  pre_skip()
  withr::local_options(cerebro.precompute = FALSE)
  file <- pre_source()
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache)
  out <- pre_settle(jobs, pre_recipe(file))
  expect_identical(out$skipped$reason, "disabled")
})

test_that("without room on the volume nothing is started ahead", {
  pre_skip()
  file <- pre_source()
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache)
  out <- pre_settle(jobs, pre_recipe(file), free = 1000)
  expect_identical(out$skipped$reason, "disk")
  expect_identical(out$skipped$id, "d01/expression")
  expect_setequal(eng_jobs_status(jobs)$step, c("probe", "ingest"))
  # room again: it goes on
  out <- pre_settle(jobs, pre_recipe(file), free = 1e12)
  expect_identical(nrow(out$skipped), 0L)
  expect_true("expression" %in% eng_jobs_status(jobs)$step)
})

test_that("what the user attached is read when ingest is done, before the matrix", {
  pre_skip()
  file <- pre_source()
  csv <- withr::local_tempfile(fileext = ".csv")
  writeLines(c("id,score", "a,1", "b,2"), csv)
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache)
  recipe <- pre_recipe(
    file,
    attachments.tables = list(list(
      file = list(path = csv, identity = eng_identity(csv))
    ))
  )
  # no room for the matrix: the attached table is read all the same
  out <- pre_settle(jobs, recipe, free = 1000)
  expect_identical(out$skipped$id, "d01/expression")
  status <- eng_jobs_status(jobs)
  expect_setequal(status$step, c("probe", "ingest", "attach"))
  expect_true(all(status$state == "done"))
  # a file that cannot be read says so from the same step
  bad <- withr::local_tempfile(fileext = ".csv")
  writeLines(c("id,score", "a,1,2"), bad)
  recipe <- pre_recipe(
    file,
    attachments.tables = list(list(
      file = list(path = bad, identity = eng_identity(bad))
    ))
  )
  eng_precompute(jobs, "o", recipe, free = 1000)
  eng_jobs_wait(jobs, timeout = 120)
  failed <- eng_jobs_status(jobs)
  failed <- failed[failed$state == "failed", ]
  expect_identical(failed$step, "attach")
  expect_match(failed$error, "line 2", fixed = TRUE)
})

test_that("a changed layer is asked for instead of the old one", {
  pre_skip()
  file <- pre_source()
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache)
  recipe <- pre_recipe(file)
  first <- pre_settle(jobs, recipe)
  layers <- cnx_read_json(
    file.path(
      eng_result_dir(cache, eng_plan(recipe)$nodes[["d01/probe"]]$key),
      "probe.json"
    )
  )$layers$assays$main$layers
  other <- setdiff(unlist(layers), first$recipe$datasets[[1L]]$expression$layer)
  skip_if(length(other) == 0L, "the fixture has one layer")
  changed <- pre_recipe(file, expression.layer = other[[1L]])
  second <- pre_settle(jobs, changed)
  key <- function(r) {
    eng_plan_with_cache(r, cache)$nodes[["d01/expression"]]$key
  }
  expect_false(identical(key(first$recipe), key(second$recipe)))
  wanted <- jobs$wanted[["o/ahead"]]
  expect_true(key(second$recipe) %in% wanted)
  expect_false(key(first$recipe) %in% wanted)
  expect_true(eng_result_exists(cache, key(second$recipe)))
})

test_that("what failed or was stopped is not asked for again", {
  jobs <- new.env()
  jobs$tasks <- list(aaa = list(state = "failed"), bbb = list(state = "done"))
  jobs$stopped_keys <- "ccc"
  plan <- list(
    nodes = list(
      "d01/x" = list(key = "aaa"),
      "d01/y" = list(key = "bbb"),
      "d01/z" = list(key = "ccc"),
      "d01/w" = list(key = "ddd")
    )
  )
  out <- eng_precompute_filter(jobs, plan, names(plan$nodes))
  expect_identical(out$ids, c("d01/y", "d01/w"))
  expect_identical(out$skipped$reason, c("failed", "stopped"))
  expect_identical(out$skipped$id, c("d01/x", "d01/z"))
})

test_that("stopping a step by hand is remembered, asking for it by hand is not stopped", {
  pre_skip()
  file <- pre_source()
  cache <- withr::local_tempdir()
  jobs <- pre_start(cache, 1L)
  plan <- eng_plan(pre_recipe(file))
  eng_jobs_want(jobs, "a", plan, "d01/probe")
  key <- plan$nodes[["d01/probe"]]$key
  eng_jobs_cancel(jobs, key)
  expect_true(key %in% jobs$stopped_keys)
  eng_jobs_want(jobs, "b", plan, "d01/probe")
  expect_false(key %in% jobs$stopped_keys)
})

test_that("the free space of a directory can be read", {
  free <- eng_disk_free(tempdir())
  expect_true(is.na(free) || free > 0)
})

test_that("the room work ahead needs follows what is stored, not only the file", {
  cache <- withr::local_tempdir()
  dir.create(file.path(cache, "p"))
  writeLines(
    cnx_to_json(list(
      layers = list(
        default_assay = "main",
        assays = list(
          main = list(
            layers = list("X"),
            logical = list("X"),
            stored = list(X = 5e9)
          )
        )
      )
    )),
    file.path(cache, "p", "probe.json")
  )
  id <- list(bytes = 100, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a.h5ad", format = "h5ad", identity = id)
  )
  expect_equal(
    eng_precompute_space(recipe$datasets[[1L]], file.path(cache, "p")),
    12 * 5e9
  )
  expect_equal(
    eng_precompute_space(recipe$datasets[[1L]], file.path(cache, "none")),
    2^30
  )
})

test_that("the mitochondrial step waits for the species instead of failing", {
  pre_skip()
  recipe <- pre_recipe(pre_source(), analyses.percent_mt_ribo = TRUE)
  wanted <- function(recipe) {
    names(eng_plan(eng_precompute_runnable(recipe))$nodes)
  }
  expect_false("d01/analysis:percent_mt_ribo" %in% wanted(recipe))
  other <- eng_recipe_edit(recipe, c("datasets", "d01", "organism"), "other")
  expect_false("d01/analysis:percent_mt_ribo" %in% wanted(other))
  mouse <- eng_recipe_edit(recipe, c("datasets", "d01", "organism"), "mm")
  expect_true("d01/analysis:percent_mt_ribo" %in% wanted(mouse))
})
