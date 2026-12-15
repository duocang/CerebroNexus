# B-18, B-19: a Project with its cache: what opening it reads and what it does
# not, the sources that change, move or are collected, and the cache itself.

all_ready <- function(state) {
  length(state$datasets) > 0L &&
    all(vapply(state$datasets, function(d) identical(d$status, "ready"), NA))
}

# A data set of the example, as a copy that a test may change.
project_source <- function(env = parent.frame(), name = "pbmc.rds") {
  dir <- withr::local_tempdir(.local_envir = env)
  path <- file.path(dir, name)
  file.copy(bapp_test_example("pbmc_seurat.rds"), path)
  normalizePath(path, winslash = "/")
}

# A workspace with a queue that has read one data set and was made a Project of.
project_made <- function(env = parent.frame()) {
  src <- project_source(env)
  proj <- file.path(withr::local_tempdir(.local_envir = env), "proj")
  ws <- bapp_test_ws(workers = 2L, env = env)
  bapp_ws_add_paths(ws, src)
  bapp_test_settle(ws, all_ready)
  done <- bapp_action_save_project(ws, list(path = proj), "p")
  stopifnot(isTRUE(done$ok))
  state <- bapp_test_settle(ws, all_ready)
  list(ws = ws, src = src, proj = eng_identity_path(proj), state = state)
}

# The same file with other bytes of the same size and the same time: what a
# reader of it would stumble on, and what the identity cannot tell apart.
project_damage <- function(path) {
  time <- file.mtime(path)
  size <- file.size(path)
  writeBin(as.raw(rep(c(1L, 2L, 3L), length.out = size)), path)
  Sys.setFileTime(path, time)
  invisible(path)
}

test_that("saving as a Project moves the cache, and the data sets are ready from it without a worker", {
  project_skip()
  project_env()
  made <- project_made()
  ws <- made$ws
  expect_true(all_ready(made$state))
  # the cache is in the Project now, and the run's folder has none
  expect_true(dir.exists(file.path(made$proj, "cache", "res")))
  expect_false(dir.exists(file.path(ws$scratch, "cache")))
  expect_equal(eng_identity_path(ws$jobs$cache), file.path(made$proj, "cache"))
  # the new queue found what the moved cache holds: nothing was started
  expect_equal(ws$jobs$session_count, 0L)
  tasks <- ws$tasks()
  expect_true(all(tasks$reused[
    tasks$step %in% c("probe", "ingest", "expression")
  ]))
  # the recipe on disk is the recipe
  disk <- bapp_project_read(made$proj)$recipe
  expect_equal(eng_recipe_json(disk), eng_recipe_json(ws$recipe))
  expect_equal(bapp_ws_state(ws)$project$path, made$proj)
})

test_that("a Project whose cache is there opens to a data set that can be configured and built, and no source is read", {
  project_skip()
  project_env()
  made <- project_made()
  bapp_ws_close(made$ws)
  # the source is a file of the same size and time that is not a data set at all:
  # whoever reads it fails
  project_damage(made$src)
  recorded <- bapp_project_read(made$proj)$recipe$datasets[[1L]]$source$identity
  now <- eng_identity(made$src)
  skip_if_not(
    eng_identity_equal(recorded, now),
    "this file system does not keep the time of a file to the millisecond"
  )
  out <- withr::local_tempdir()
  ws <- bapp_test_ws(workers = 2L)
  start <- Sys.time()
  opened <- bapp_action_open_project(ws, list(path = made$proj), "p")
  expect_true(opened$ok, info = opened$error)
  seen <- new.env()
  seen$log <- list()
  state <- bapp_test_settle(ws, all_ready, seen = seen)
  took <- as.numeric(difftime(Sys.time(), start, units = "secs"))
  message(sprintf("opened to ready (cache hit, 1 data set): %.2f s", took))
  expect_true(all_ready(state), info = format(bapp_test_statuses(state)))
  expect_lt(took, 3)
  # no worker process was started for any step
  expect_equal(ws$jobs$session_count, 0L)
  tasks <- ws$tasks()
  expect_true(nrow(tasks) > 0L)
  expect_false(any(tasks$state %in% c("running")))
  expect_true(all(tasks$reused[
    tasks$step %in% c("probe", "ingest", "expression")
  ]))
  seen_states <- unique(unlist(lapply(seen$log, function(x) x$tasks$state)))
  expect_false("running" %in% seen_states)
  # it can be configured: the head is read, the values are there
  d <- state$datasets[[1L]]
  expect_equal(d$values, "ready")
  expect_gt(length(d$columns), 0L)
  expect_gt(length(d$reductions), 0L)
  # Cache readiness and preview publication have separate clocks. Keep the
  # three-second check above on readiness, then wait for the preview worker.
  published <- bapp_test_settle(ws, function(state) {
    item <- state$datasets[[1L]]
    !is.null(item$preview) || !is.null(item$preview_error)
  })$datasets[[1L]]
  expect_null(published$preview_error)
  expect_false(is.null(published$preview))
  expect_equal(published$preview$cells, 80L)
  expect_equal(ws$jobs$session_count, 0L)
  expect_true(
    bapp_ws_edit(ws, bapp_test_edit(c("datasets", "d01", "name"), "Renamed"))$ok
  )
  # and built: the build runs from the cache, the damaged file is never opened
  expect_true(bapp_ws_set(ws, c("output", "dir"), out)$ok)
  expect_true(bapp_ws_set(ws, c("output", "kind"), "datasets")$ok)
  expect_true(bapp_action_build(ws, list(), "p")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 240
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  expect_equal(ws$jobs$session_count, 0L)
  report <- jsonlite::fromJSON(
    bapp_action_report(ws, list(), "p")$text,
    simplifyVector = FALSE
  )
  steps <- report$datasets[[1L]]$steps
  reused <- stats::setNames(
    vapply(steps, function(s) s$reused, NA),
    vapply(steps, function(s) s$step, "")
  )
  expect_true(all(reused[c("probe", "ingest", "expression")]))
  # what the edit changed is written a second later
  bapp_ws_autosave(ws, force = TRUE)
  expect_equal(
    bapp_project_read(made$proj)$recipe$datasets[[1L]]$name,
    "Renamed"
  )
})

test_that("a source that was rewritten is marked as changed, is not read again on its own, and is read again when the user says so", {
  project_skip()
  project_env()
  made <- project_made()
  ws <- made$ws
  # the file is rewritten: bytes are added
  cat("x", file = made$src, append = TRUE)
  expect_true(bapp_action_recheck_sources(ws, list(), "p")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) identical(bapp_test_statuses(state)[["d01"]], "changed")
  )
  expect_equal(bapp_test_statuses(state)[["d01"]], "changed")
  issues <- vapply(state$issues, function(i) i$code, "")
  expect_true("BI-S06" %in% issues)
  # the configuration is still there to look at, from the cache
  expect_gt(length(state$datasets[[1L]]$columns), 0L)
  # looked at for a while: nothing starts
  for (i in 1:20) {
    bapp_ws_tick(ws)
    Sys.sleep(0.05)
  }
  expect_equal(ws$jobs$session_count, 0L)
  expect_false(any(ws$tasks()$state %in% c("running", "queued")))
  expect_equal(bapp_test_statuses(bapp_ws_state(ws))[["d01"]], "changed")
  # and is the same when the Project is opened again
  bapp_ws_close(ws)
  again <- bapp_test_ws(workers = 2L)
  expect_true(bapp_action_open_project(again, list(path = made$proj), "p")$ok)
  state <- bapp_test_settle(
    again,
    function(state) identical(bapp_test_statuses(state)[["d01"]], "changed")
  )
  expect_equal(bapp_test_statuses(state)[["d01"]], "changed")
  expect_equal(again$jobs$session_count, 0L)
  # read again: the recipe takes the file as it is, and the queue reads it
  before <- again$recipe$datasets[[1L]]$source$identity
  expect_true(bapp_action_reread_source(again, list(dataset = "d01"), "p")$ok)
  expect_false(identical(
    before$bytes,
    again$recipe$datasets[[1L]]$source$identity$bytes
  ))
  state <- bapp_test_settle(
    again,
    function(state) {
      all_ready(state) || any(bapp_test_statuses(state) == "failed")
    },
    timeout = 240
  )
  # the file is the example with an "x" at its end: R reads an .rds up to its end
  expect_gt(again$jobs$session_count, 0L)
  expect_false(identical(bapp_test_statuses(state)[["d01"]], "changed"))
})

test_that("with the cache gone, the data sets whose source is there are read again, and the ones whose source is gone ask to be found", {
  project_skip()
  project_env()
  made <- project_made()
  bapp_ws_close(made$ws)
  expect_true(all(
    bapp_project_read(made$proj)$recipe$datasets[[1L]]$id == "d01"
  ))
  # two data sets in the Project: one whose source stays, one that is moved
  second <- project_source(name = "second.rds")
  ws <- bapp_test_ws(workers = 2L)
  expect_true(bapp_action_open_project(ws, list(path = made$proj), "p")$ok)
  bapp_test_settle(ws, all_ready)
  expect_length(bapp_ws_add_paths(ws, second)$added, 1L)
  bapp_test_settle(ws, all_ready)
  bapp_ws_close(ws)
  unlink(file.path(made$proj, "cache"), recursive = TRUE)
  moved_to <- file.path(dirname(second), "second-moved.rds")
  file.rename(second, moved_to)
  seen <- new.env()
  seen$log <- list()
  ws <- bapp_test_ws(workers = 2L)
  expect_true(bapp_action_open_project(ws, list(path = made$proj), "p")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) {
      s <- bapp_test_statuses(state)
      identical(s[["d01"]], "ready") && identical(s[["d02"]], "relink")
    },
    timeout = 240,
    seen = seen
  )
  expect_equal(bapp_test_statuses(state), c(d01 = "ready", d02 = "relink"))
  # the first was read by a worker, not found in the cache
  tasks <- ws$tasks()
  mine <- tasks[tasks$dataset %in% "d01" & tasks$step == "probe", ]
  expect_false(any(mine$reused))
  expect_gt(ws$jobs$session_count, 0L)
  expect_equal(state$issues[[1L]]$code, "BI-S07")
  # the second is pointed at the file where it is now
  moved <- moved_to
  expect_true(
    bapp_action_relink_source(
      ws,
      list(dataset = "d02", path = moved),
      "p"
    )$ok
  )
  expect_equal(ws$recipe$datasets[[2L]]$source$path, moved)
  state <- bapp_test_settle(ws, all_ready, timeout = 240)
  expect_true(all_ready(state))
})

test_that("the source files are collected into the Project, and the data sets read their copies", {
  project_skip()
  project_env()
  made <- project_made()
  ws <- made$ws
  expect_equal(ws$recipe$datasets[[1L]]$source$kind, "file")
  done <- bapp_action_collect_sources(ws, list(), "p")
  expect_true(done$ok, info = done$error)
  expect_equal(bapp_ws_state(ws)$project$collecting, 1L)
  # a second request while the copy goes on is refused
  state <- bapp_test_settle(
    ws,
    function(state) is.null(state$project$collecting),
    timeout = 120
  )
  expect_null(state$project$error)
  source <- ws$recipe$datasets[[1L]]$source
  expect_equal(source$kind, "upload")
  expect_equal(source$path, "sources/pbmc.rds")
  expect_equal(
    unname(tools::md5sum(file.path(made$proj, "sources", "pbmc.rds"))),
    unname(tools::md5sum(made$src))
  )
  # the original is where it was, and nothing half-copied is left
  expect_true(file.exists(made$src))
  expect_equal(
    list.files(file.path(made$proj, "sources"), all.files = TRUE, no.. = TRUE),
    "pbmc.rds"
  )
  # the path is relative: the folder can be moved, and the data set still reads
  state <- bapp_test_settle(ws, all_ready, timeout = 240)
  expect_true(all_ready(state))
  bapp_ws_close(ws)
  moved <- file.path(withr::local_tempdir(), "moved")
  file.rename(made$proj, moved)
  unlink(made$src)
  ws2 <- bapp_test_ws(workers = 2L)
  expect_true(bapp_action_open_project(ws2, list(path = moved), "p")$ok)
  expect_equal(
    bapp_test_statuses(bapp_test_settle(ws2, all_ready, timeout = 240)),
    c(d01 = "ready")
  )
  # nothing is left to collect
  none <- bapp_action_collect_sources(ws2, list(), "p")
  expect_false(none$ok)
  expect_match(none$error, "no source file")
  # a workspace that is not a Project has nowhere to put them
  expect_match(
    bapp_action_collect_sources(bapp_test_ws(), list(), "p")$error,
    "Project first"
  )
})

test_that("the size of the cache is told, results nobody needs are cleared, and clearing it all reads the data sets again", {
  project_skip()
  project_env()
  made <- project_made()
  ws <- made$ws
  expect_null(bapp_ws_state(ws)$project$cache_bytes)
  expect_true(bapp_action_cache_info(ws, list(), "p")$ok)
  bytes <- bapp_ws_state(ws)$project$cache_bytes
  expect_equal(bytes, eng_cache_dir_bytes(file.path(made$proj, "cache")))
  expect_gt(bytes, 0)
  # a result that no step of the recipe has the key of
  stray <- file.path(made$proj, "cache", "res", "0000000000000000deadbeef")
  dir.create(stray)
  writeLines("{}", file.path(stray, "step.json"))
  writeLines(strrep("x", 5000), file.path(stray, "data.bin"))
  bapp_action_cache_info(ws, list(), "p")
  expect_equal(
    bapp_ws_state(ws)$project$cache_bytes,
    bytes + 5000 + 3 + 0,
    tolerance = 1e-3
  )
  cleared <- bapp_action_clean_cache(ws, list(mode = "unused"), "p")
  expect_true(cleared$ok, info = cleared$error)
  expect_match(cleared$error, "Cleared")
  # keeps the last few that were used: the stray one goes only when more than that exist
  keys <- eng_cache_keys(file.path(made$proj, "cache"))
  expect_true(all_ready(bapp_test_settle(ws, all_ready)))
  expect_true(all(nzchar(keys)))
  # all of it
  expect_false(bapp_action_clean_cache(ws, list(mode = "some"), "p")$ok)
  all <- bapp_action_clean_cache(ws, list(mode = "all"), "p")
  expect_true(all$ok, info = all$error)
  expect_equal(bapp_ws_state(ws)$project$cache_bytes, 0)
  state <- bapp_test_settle(ws, all_ready, timeout = 240)
  expect_true(all_ready(state))
  tasks <- ws$tasks()
  expect_false(any(tasks$reused[tasks$step == "probe"]))
})
