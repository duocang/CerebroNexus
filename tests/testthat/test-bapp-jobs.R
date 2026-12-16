# B-06: how far the work is, how often the page is told, and stopping it. The
# queue's state is the truth; the page is told what it is.

jobs_row <- function(done, state = "running") {
  data.frame(
    key = "k1",
    id = "ingest d01",
    step = "ingest",
    dataset = "d01",
    state = state,
    done = done,
    total = 1000,
    phase = "reading",
    reused = FALSE,
    error = NA_character_,
    stringsAsFactors = FALSE
  )
}

test_that("progress reaches the page a few times a second, however often it changes", {
  now <- 0
  current <- jobs_row(0)
  file <- bapp_test_file(withr::local_tempdir(), "a.rds")
  ws <- bapp_workspace(
    bapp_test_recipe(list(A = file)),
    tasks = function() current
  )
  ws$clock <- function() now
  heard <- list()
  bapp_ws_listen(ws, function(type, message) {
    if (identical(type, "bld_jobs")) {
      heard[[length(heard) + 1L]] <<- list(at = now, message = message)
    }
  })
  # the file the queue writes changes every 10 ms for two seconds
  for (i in 1:200) {
    now <- i / 100
    current <- jobs_row(i * 5)
    bapp_ws_publish_progress(ws)
  }
  expect_lte(length(heard), 9L)
  expect_gte(length(heard), 7L)
  gaps <- diff(vapply(heard, function(h) h$at, 0))
  expect_true(all(gaps >= 0.25 - 1e-9))
  # the page ends on the last state: a moment later what was held back goes out
  now <- 2.5
  bapp_ws_publish_progress(ws)
  last <- heard[[length(heard)]]$message$jobs[[1L]]
  expect_equal(last$progress, 1)
  # nothing is sent when nothing changed
  count <- length(heard)
  now <- 5
  bapp_ws_publish_progress(ws)
  expect_length(heard, count)
})

test_that("a task that starts or ends is told at once, and progress is rounded", {
  now <- 0
  current <- bapp_tasks_empty()
  ws <- bapp_workspace(
    bapp_test_recipe(list(A = bapp_test_file(withr::local_tempdir()))),
    tasks = function() current
  )
  ws$clock <- function() now
  heard <- list()
  bapp_ws_listen(ws, function(type, message) {
    if (identical(type, "bld_jobs")) heard[[length(heard) + 1L]] <<- message
  })
  current <- jobs_row(1 / 3 * 1000)
  now <- 0.01
  bapp_ws_publish_progress(ws, force = TRUE)
  expect_length(heard, 1L)
  expect_equal(heard[[1L]]$jobs[[1L]]$progress, 0.333)
  current <- jobs_row(1000, state = "done")
  now <- 0.02
  bapp_ws_publish_progress(ws, force = TRUE)
  expect_length(heard, 2L)
  expect_equal(heard[[2L]]$jobs[[1L]]$state, "done")
})

test_that("a data set that is cancelled stops, says so, and what the page shows is what the queue holds", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("Seurat")
  ws <- bapp_test_ws(workers = 2L)
  # Hold the workers at startup until the cancellation is issued. Without
  # this barrier a fast probe can finish before the test asks it to stop.
  gate <- withr::local_tempfile()
  init <- ws$queue_options$init
  body(init) <- bquote({
    .(body(init))
    limit <- Sys.time() + 60
    while (!file.exists(.(gate))) {
      if (Sys.time() > limit) stop("worker startup barrier timed out")
      Sys.sleep(0.02)
    }
  })
  ws$queue_options$init <- init
  # two different files: the same file twice would share its steps, and
  # stopping one would stop the other
  files <- c(
    bapp_test_example("pbmc_seurat.rds"),
    bapp_test_example("pbmc_SCE.rds")
  )
  bapp_ws_add_paths(ws, files)
  expect_true(all(
    bapp_test_statuses(bapp_ws_state(ws)) %in% c("queued", "probing")
  ))
  # d01 is asked to stop while the worker is still starting
  bapp_ws_tick(ws)
  heard <- list()
  bapp_ws_listen(ws, function(type, message) {
    heard[[length(heard) + 1L]] <<- list(type = type, message = message)
  })
  reply <- bapp_action_cancel(ws, list(dataset = "d01"), "x")
  expect_true(file.create(gate))
  expect_true(reply$ok)
  seen <- new.env()
  seen$log <- list()
  state <- bapp_test_settle(
    ws,
    function(state) {
      statuses <- bapp_test_statuses(state)
      identical(unname(statuses[["d01"]]), "failed") &&
        statuses[["d02"]] %in% c("ready", "configurable")
    },
    seen = seen
  )
  statuses <- bapp_test_statuses(state)
  expect_equal(unname(statuses[["d01"]]), "failed")
  expect_match(state$datasets[[1L]]$detail, "cancelled")
  # the other one was not touched
  expect_true(statuses[["d02"]] %in% c("ready", "configurable"))
  # the queue holds nothing live for the cancelled one, and starts nothing for it
  tasks <- ws$tasks()
  expect_false(any(
    tasks$dataset[tasks$state %in% c("queued", "running")] %in% "d01"
  ))
  Sys.sleep(1)
  bapp_ws_tick(ws)
  expect_false(any(
    ws$tasks()$state %in% c("queued", "running") & ws$tasks()$dataset %in% "d01"
  ))
  # a running task that was asked to stop is shown as such until it has
  states <- unlist(lapply(seen$log, function(x) {
    x$tasks$state[x$tasks$dataset %in% "d01"]
  }))
  expect_true(all(
    states %in% c("queued", "running", "cancelling", "cancelled", "failed")
  ))
  # asking again reads it
  retry <- bapp_action_retry(ws, list(dataset = "d01"), "x")
  expect_true(retry$ok)
  state <- bapp_test_settle(ws, function(state) {
    all(bapp_test_statuses(state) %in% c("ready", "configurable"))
  })
  expect_true(all(bapp_test_statuses(state) %in% c("ready", "configurable")))
  expect_true(any(vapply(
    heard,
    function(h) identical(h$type, "bld_state"),
    NA
  )))
})

test_that("cancelling with nothing running changes nothing, and refuses what is not a data set id", {
  ws <- bapp_workspace(bapp_test_recipe(list(
    A = bapp_test_file(withr::local_tempdir())
  )))
  expect_false(bapp_action_cancel(ws, list(), "x")$ok)
  ws <- bapp_test_ws()
  none <- bapp_action_cancel(ws, list(), "x")
  expect_true(none$ok)
  bad <- bapp_action_cancel(ws, list(dataset = 3), "x")
  expect_false(bad$ok)
})

test_that("an acknowledged warning stays so through other edits and returns when its fact changes", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("Seurat")
  ws <- bapp_test_ws(workers = 2L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  state <- bapp_test_settle(ws, function(state) {
    all(bapp_test_statuses(state) %in% c("ready", "failed"))
  })
  expect_equal(unname(bapp_test_statuses(state)), "ready")
  edit <- function(path, value) {
    reply <- bapp_ws_edit(ws, bapp_test_edit(path, value))
    expect_true(reply$ok, info = reply$error)
  }
  codes <- function(state, acknowledged) {
    rows <- Filter(
      function(i) identical(i$acknowledged, acknowledged),
      state$issues
    )
    vapply(rows, function(i) paste(i$code, i$fact), "")
  }
  # leaving the only projection out leaves the data set without one: a warning
  # the user may accept
  edit(c("datasets", "d01", "projections", "exclude"), list("umap"))
  edit(c("datasets", "d01", "projections", "default"), "pca")
  state <- bapp_ws_state(ws)
  open <- codes(state, FALSE)
  expect_equal(open, "BI-J05 none")
  issue <- state$issues[[1L]]
  expect_equal(issue$level, "warning")
  expect_equal(state$build$warnings, 1L)
  expect_true(state$build$enabled)
  edit(
    c("datasets", "d01", "acknowledged"),
    list(list(code = issue$code, fact = issue$fact))
  )
  after <- bapp_ws_state(ws)
  expect_equal(codes(after, TRUE), open)
  expect_equal(after$build$warnings, 0L)
  # an edit of something else leaves it acknowledged
  edit(c("output", "name"), "elsewhere")
  edit(c("datasets", "d01", "name"), "renamed")
  after <- bapp_ws_state(ws)
  expect_equal(codes(after, TRUE), open)
  expect_equal(after$build$warnings, 0L)
  # what was acknowledged is a fact: an acknowledgement of another fact does
  # not cover this one, so it asks again
  edit(
    c("datasets", "d01", "acknowledged"),
    list(list(code = issue$code, fact = "something else"))
  )
  after <- bapp_ws_state(ws)
  expect_equal(codes(after, FALSE), open)
  expect_equal(after$build$warnings, 1L)
})

test_that("a data set that shares its steps with another finds them in its own list", {
  ws <- new.env()
  ws$plan_nodes <- data.frame(
    key = c("k1", "k2", "k1", "k2", "k3"),
    id = c(
      "d01/probe",
      "d01/ingest",
      "d02/probe",
      "d02/ingest",
      "d02/expression"
    ),
    step = c("probe", "ingest", "probe", "ingest", "expression"),
    dataset = c("d01", "d01", "d02", "d02", "d02"),
    stringsAsFactors = FALSE
  )
  tasks <- bapp_tasks_empty()
  tasks[1:2, ] <- NA
  tasks$key <- c("k1", "k2")
  tasks$id <- c("d01/probe", "d01/ingest")
  tasks$step <- c("probe", "ingest")
  tasks$dataset <- "d01"
  tasks$state <- "done"
  by <- bapp_ws_tasks_by_dataset(ws, tasks)
  expect_equal(nrow(by), 4L)
  mine <- by[by$dataset == "d02", ]
  expect_equal(sort(mine$step), c("ingest", "probe"))
  expect_equal(unique(mine$state), "done")
  # a step nobody has a task for is not made up
  expect_false("expression" %in% by$step)
  # the list the page gets is not doubled
  expect_equal(nrow(tasks), 2L)
  expect_equal(
    bapp_ws_tasks_by_dataset(ws, bapp_tasks_empty()),
    bapp_tasks_empty()
  )
})
