# B-02: what the page is told: the status of each data set from the problems
# and the tasks, the build button, the problems and the tasks as lists.

task_table <- function(...) {
  rows <- list(...)
  out <- bapp_tasks_empty()
  for (r in rows) {
    out[nrow(out) + 1L, ] <- list(
      r$key %||% paste0(r$dataset, "/", r$step),
      r$key %||% paste0(r$dataset, "/", r$step),
      r$step,
      r$dataset,
      r$state,
      r$done %||% NA_real_,
      r$total %||% NA_real_,
      r$phase %||% NA_character_,
      r$reused %||% FALSE,
      r$error %||% ""
    )
  }
  out
}

task <- function(step, state, dataset = "d01", ...) {
  list(step = step, state = state, dataset = dataset, ...)
}

# problems of a recipe with one data set whose source is in the given state
problems_for <- function(state = "ok", ack = NULL) {
  dir <- withr::local_tempdir(.local_envir = parent.frame())
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  if (!is.null(ack)) {
    recipe$datasets[[1L]]$acknowledged <- ack
  }
  eng_issues(recipe, list(d01 = list(source = list(state = state))))
}

status_of <- function(issues, ...) {
  s <- bapp_dataset_status("d01", issues, task_table(...))
  s$status
}

test_that("a data set with no task is queued", {
  expect_equal(status_of(problems_for()), "queued")
})

test_that("the steps a data set goes through are shown as they come", {
  clean <- problems_for()
  expect_equal(status_of(clean, task("probe", "queued")), "queued")
  expect_equal(status_of(clean, task("probe", "running")), "probing")
  # the file's head is read: the data set can be configured, the values of the
  # metadata are written in the background (`values`)
  expect_equal(
    status_of(clean, task("probe", "done"), task("ingest", "queued")),
    "configurable"
  )
  expect_equal(
    status_of(clean, task("probe", "done"), task("ingest", "running")),
    "configurable"
  )
  # `probe` and `ingest` are asked for together: the second waits for the first
  expect_equal(
    status_of(clean, task("probe", "running"), task("ingest", "queued")),
    "probing"
  )
  expect_equal(
    status_of(
      clean,
      task("probe", "done"),
      task("ingest", "done"),
      task("expression", "running")
    ),
    "configurable"
  )
  expect_equal(
    status_of(clean, task("probe", "done"), task("ingest", "done")),
    "configurable"
  )
  expect_equal(
    status_of(
      clean,
      task("probe", "done"),
      task("ingest", "done"),
      task("expression", "done")
    ),
    "ready"
  )
  # an analysis that is still running does not hold the data set back
  expect_equal(
    status_of(
      clean,
      task("ingest", "done"),
      task("expression", "done"),
      task("analysis:markers", "running")
    ),
    "ready"
  )
})

test_that("a source that cannot be read, or has moved or changed, is shown as such", {
  done <- list(task("ingest", "done"), task("expression", "done"))
  s <- function(issues, ...) do.call(status_of, c(list(issues), ...))
  expect_equal(s(problems_for("missing"), done), "blocked")
  expect_equal(s(problems_for("unknown_format")), "blocked")
  expect_equal(s(problems_for("moved"), done), "relink")
  expect_equal(s(problems_for("changed"), done), "changed")
  # once the user has said it is all right, it is ready
  changed <- problems_for("changed")
  ack <- list(list(code = "BI-S06", fact = changed$fact[[1L]]))
  expect_equal(s(problems_for("changed", ack), done), "ready")
  # a changed source does not hide the step that is running
  expect_equal(s(changed, list(task("probe", "running"))), "probing")
})

test_that("a failed task, or a cancelled step, is an error", {
  clean <- problems_for()
  expect_equal(
    status_of(clean, task("ingest", "failed", error = "cannot read the file")),
    "failed"
  )
  expect_equal(status_of(clean, task("ingest", "cancelled")), "failed")
})

test_that("an analysis that failed or was stopped does not make the data set an error", {
  clean <- problems_for()
  done <- list(task("ingest", "done"), task("expression", "done"))
  for (state in c("failed", "cancelled")) {
    s <- bapp_dataset_status(
      "d01",
      clean,
      do.call(
        task_table,
        c(done, list(task("analysis:markers", state, error = "no network")))
      )
    )
    expect_equal(s$status, "ready")
    expect_null(s$detail)
  }
  # but the step the data set is made of still is: the analysis's failure does
  # not hide it
  s <- bapp_dataset_status(
    "d01",
    clean,
    task_table(
      task("ingest", "failed", error = "cannot read"),
      task("analysis:markers", "failed", error = "no network")
    )
  )
  expect_equal(s$status, "failed")
  expect_equal(s$detail, "cannot read")
})

test_that("a problem that blocks the build is shown once the head is read", {
  clean <- problems_for()
  blocking <- clean[0, ]
  blocking[1, ] <- list(
    "BI-M05",
    "blocking",
    "d01",
    "meta.main_group",
    "the main group is not a group",
    "x",
    FALSE
  )
  done <- list(task("ingest", "done"), task("expression", "done"))
  expect_equal(do.call(status_of, c(list(blocking), done)), "blocked")
  expect_equal(status_of(blocking, task("probe", "running")), "probing")
  expect_equal(
    status_of(blocking, task("probe", "done"), task("ingest", "running")),
    "blocked"
  )
  s <- bapp_dataset_status("d01", blocking, do.call(task_table, done))
  expect_equal(s$detail, "the main group is not a group")
  # a problem of another data set is not this one's
  other <- blocking
  other$dataset <- "d02"
  expect_equal(do.call(status_of, c(list(other), done)), "ready")
})

test_that("every status the page knows is one of eight", {
  expect_length(BAPP_STATUSES, 8L)
  expect_false("ingesting" %in% BAPP_STATUSES)
  expect_false(anyDuplicated(BAPP_STATUSES) > 0L)
})

test_that("the build is offered when nothing blocks it and no build runs", {
  none <- problems_for()
  expect_equal(
    bapp_build_state(none),
    list(enabled = TRUE, blocking = 0L, warnings = 0L, running = FALSE)
  )
  expect_false(bapp_build_state(none, running = TRUE)$enabled)
  expect_true(bapp_build_state(none, running = TRUE)$running)
  blocked <- problems_for("missing")
  expect_equal(bapp_build_state(blocked)$blocking, 1L)
  expect_false(bapp_build_state(blocked)$enabled)
  warned <- problems_for("changed")
  expect_true(bapp_build_state(warned)$enabled)
  expect_equal(bapp_build_state(warned)$warnings, 1L)
})

test_that("the build waits for the values of the metadata, and that is not a problem", {
  none <- problems_for()
  waiting <- bapp_build_state(none, values_pending = TRUE)
  expect_false(waiting$enabled)
  expect_equal(waiting$blocking, 0L)
  expect_equal(waiting$warnings, 0L)
  expect_true(bapp_build_state(none, values_pending = FALSE)$enabled)
})

test_that("problems are lists with their data set, or none for the output", {
  rows <- bapp_issue_rows(problems_for("missing"))
  expect_length(rows, 1L)
  expect_equal(rows[[1L]]$code, "BI-S02")
  expect_equal(rows[[1L]]$level, "blocking")
  expect_equal(rows[[1L]]$dataset, "d01")
  expect_false(rows[[1L]]$acknowledged)
  expect_equal(bapp_issue_rows(problems_for()), list())
  empty <- eng_issues(eng_recipe_empty("x"))
  expect_equal(bapp_issue_rows(empty)[[1L]]$code, "BI-S09")
  expect_equal(bapp_issue_rows(empty)[[1L]]$field, "datasets")
  frame <- empty
  frame$dataset <- NA_character_
  expect_null(bapp_issue_rows(frame)[[1L]]$dataset)
})

test_that("tasks go to the page with their progress", {
  none <- bapp_jobs_message(bapp_tasks_empty())
  expect_equal(none$jobs, list())
  tasks <- task_table(
    task("ingest", "running", done = 30, total = 120, phase = "reading"),
    task("expression", "queued"),
    task("analysis:markers", "failed", error = "no network"),
    task("probe", "done", reused = TRUE)
  )
  jobs <- bapp_jobs_message(tasks)$jobs
  expect_length(jobs, 4L)
  expect_equal(jobs[[1L]]$progress, 0.25)
  expect_equal(jobs[[1L]]$phase, "reading")
  expect_null(jobs[[2L]]$progress)
  expect_null(jobs[[2L]]$error)
  expect_equal(jobs[[3L]]$error, "no network")
  expect_true(jobs[[4L]]$cached)
  expect_false(jobs[[1L]]$cached)
})

test_that("the state message carries the recipe as the JSON of recipe.json", {
  dir <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  issues <- eng_issues(recipe)
  message <- bapp_state_message(recipe, 3L, issues)
  expect_equal(message$recipe, eng_recipe_json(recipe))
  expect_equal(message$version, 3L)
  expect_equal(
    message$datasets[[1L]][c("id", "name", "status")],
    list(id = "d01", name = "PBMC", status = "queued")
  )
  # and it is JSON a page can read back to the same recipe
  expect_equal(eng_recipe_read(message$recipe), recipe)
})

# GB-03: configurable from the file's head, the values come after

test_that("the values of the metadata are pending until ingest is done, whatever the state", {
  clean <- problems_for()
  values <- function(...) {
    bapp_dataset_status("d01", clean, task_table(...))$values
  }
  expect_false(values())
  expect_false(values(task("probe", "running"), task("ingest", "queued")))
  expect_false(values(task("probe", "done"), task("ingest", "running")))
  expect_true(values(task("probe", "done"), task("ingest", "done")))
  expect_true(values(
    task("probe", "done"),
    task("ingest", "done"),
    task("expression", "running")
  ))
})

test_that("the state message says which data sets wait for their values, and lists the head", {
  dir <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  issues <- eng_issues(recipe, list(d01 = list(source = list(state = "ok"))))
  head <- list(
    columns = list(
      list(name = "cell_type", type = "character"),
      list(name = "nCount", type = "numeric")
    ),
    reductions = list(list(name = "umap", dims = 2L))
  )
  working <- task_table(task("probe", "done"), task("ingest", "running"))
  m <- bapp_state_message(recipe, 1L, issues, working, heads = list(d01 = head))
  d <- m$datasets[[1L]]
  expect_equal(d$status, "configurable")
  expect_equal(d$values, "pending")
  expect_equal(d$columns, head$columns)
  expect_equal(d$reductions, head$reductions)
  written <- task_table(task("probe", "done"), task("ingest", "done"))
  m <- bapp_state_message(recipe, 1L, issues, written, heads = list(d01 = head))
  expect_equal(m$datasets[[1L]]$values, "ready")
  # before the head is read there is nothing to list
  m <- bapp_state_message(
    recipe,
    1L,
    issues,
    task_table(task("probe", "running"))
  )
  expect_null(m$datasets[[1L]]$columns)
  expect_equal(m$datasets[[1L]]$values, "pending")
})

test_that("the build button waits until the values of every data set are written", {
  dir <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(
    PBMC = bapp_test_file(dir, "a.rds"),
    Brain = bapp_test_file(dir, "b.rds")
  ))
  issues <- eng_issues(
    recipe,
    list(
      d01 = list(source = list(state = "ok")),
      d02 = list(source = list(state = "ok"))
    )
  )
  written <- function(dataset) {
    list(
      task("ingest", "done", dataset = dataset),
      task("expression", "done", dataset = dataset)
    )
  }
  # d02 is configurable and its values are being written: nothing blocks, and
  # the button is still off
  tasks <- do.call(
    task_table,
    c(
      written("d01"),
      list(task("probe", "done", "d02"), task("ingest", "running", "d02"))
    )
  )
  m <- bapp_state_message(recipe, 1L, issues, tasks)
  expect_equal(
    vapply(m$datasets, function(d) d$values, ""),
    c("ready", "pending")
  )
  expect_equal(m$build$blocking, 0L)
  expect_false(m$build$enabled)
  # once d02's values are written it is on
  tasks <- do.call(task_table, c(written("d01"), written("d02")))
  m <- bapp_state_message(recipe, 1L, issues, tasks)
  expect_equal(m$build$blocking, 0L)
  expect_true(m$build$enabled)
})

test_that("a workspace given tasks and heads (a fixture) tells the page both", {
  dir <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  head <- list(
    columns = list(list(name = "cell_type", type = "character")),
    reductions = list(list(name = "umap", dims = 2L))
  )
  ws <- bapp_workspace(
    recipe,
    tasks = function() {
      task_table(task("probe", "done"), task("ingest", "running"))
    },
    heads = list(d01 = head)
  )
  state <- bapp_ws_state(ws)
  expect_equal(state$datasets[[1L]]$columns, head$columns)
  expect_equal(state$datasets[[1L]]$values, "pending")
  expect_false(state$build$enabled)
  expect_equal(state$build$blocking, 0L)
  # without heads a workspace that runs no queue lists none
  bare <- bapp_workspace(recipe)
  expect_null(bapp_ws_state(bare)$datasets[[1L]]$columns)
})

test_that("the head of a probe result is its columns with their types and its projections", {
  file <- withr::local_tempfile(fileext = ".json")
  writeLines(
    cnx_to_json(list(
      format = "seurat_rds",
      n_cells = 3L,
      meta = list(cell_type = "factor", nCount = "numeric"),
      embeddings = list(umap = 2L, pca = 30L)
    )),
    file
  )
  head <- bapp_head_of(file)
  expect_equal(
    vapply(head$columns, function(c) c$name, ""),
    c("cell_type", "nCount")
  )
  expect_equal(
    vapply(head$columns, function(c) c$type, ""),
    c("factor", "numeric")
  )
  expect_equal(
    vapply(head$reductions, function(r) r$dims, 1L),
    c(2L, 30L)
  )
})

# FP-08: a data set that failed to be read is a blocking problem

test_that("a data set that failed to be read is in the problem list and blocks the build", {
  dir <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  issues <- eng_issues(recipe, list(d01 = list(source = list(state = "ok"))))
  failed <- task_table(task(
    "probe",
    "failed",
    error = "step probe failed: unknown input format"
  ))
  with <- bapp_issues_with_failed(issues, recipe, failed)
  expect_equal(nrow(with), 1L)
  expect_equal(with$code, BAPP_READ_FAILED)
  expect_equal(with$level, "blocking")
  expect_equal(with$dataset, "d01")
  expect_equal(with$field, "source")
  expect_equal(with$message, "step probe failed: unknown input format")
  message <- bapp_state_message(recipe, 1L, with, failed)
  expect_equal(message$datasets[[1L]]$status, "failed")
  expect_equal(message$build$blocking, 1L)
  expect_false(message$build$enabled)
  expect_equal(message$issues[[1L]]$code, "BI-S11")
  # stopped by the user counts too; trying again (no task) takes it away
  cancelled <- task_table(task("ingest", "cancelled"))
  expect_equal(
    nrow(bapp_issues_with_failed(issues, recipe, cancelled)),
    1L
  )
  expect_equal(
    nrow(bapp_issues_with_failed(issues, recipe, bapp_tasks_empty())),
    0L
  )
  # a data set that is only being read has none
  running <- task_table(task("probe", "running"))
  expect_equal(nrow(bapp_issues_with_failed(issues, recipe, running)), 0L)
})

test_that("a preview that could not be made says why, in the data set's entry", {
  dir <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  issues <- eng_issues(recipe)
  message <- bapp_state_message(
    recipe,
    1L,
    issues,
    preview_errors = list(d01 = "the fragment has no projection")
  )
  expect_equal(
    message$datasets[[1L]]$preview_error,
    "the fragment has no projection"
  )
  expect_null(
    bapp_state_message(recipe, 1L, issues)$datasets[[1L]]$preview_error
  )
  json <- as.character(jsonlite::toJSON(
    message$datasets[[1L]],
    auto_unbox = TRUE,
    null = "null"
  ))
  expect_match(json, "\"preview_error\":\"the fragment has no projection\"")
  # the workspace gives it from what the preview recorded
  ws <- bapp_workspace(recipe)
  ws$previews <- list(d01 = list(key = "k", name = "n", error = "boom"))
  expect_equal(bapp_ws_state(ws)$datasets[[1L]]$preview_error, "boom")
  expect_null(bapp_ws_state(ws)$datasets[[1L]]$preview)
})

test_that("the steps a queue ran are noted, and only those", {
  ws <- bapp_workspace()
  tasks <- task_table(
    task("probe", "done", key = "k1"),
    task("ingest", "done", key = "k2", reused = TRUE),
    task("expression", "running", key = "k3"),
    task("assemble", "failed", key = "k4")
  )
  bapp_ws_note_ran(ws, tasks)
  expect_equal(names(ws$ran), "k1")
  # once a build has reported them they are not noted again, unless the queue
  # runs the step anew
  ws$spent[["k1"]] <- TRUE
  ws$ran <- list()
  bapp_ws_note_ran(ws, tasks)
  expect_length(ws$ran, 0L)
  tasks$state[tasks$key == "k1"] <- "running"
  bapp_ws_note_ran(ws, tasks)
  expect_null(ws$spent[["k1"]])
  tasks$state[tasks$key == "k1"] <- "done"
  bapp_ws_note_ran(ws, tasks)
  expect_equal(names(ws$ran), "k1")
})
