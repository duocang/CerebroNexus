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
  expect_equal(
    status_of(clean, task("probe", "done"), task("ingest", "queued")),
    "queued"
  )
  expect_equal(
    status_of(clean, task("probe", "done"), task("ingest", "running")),
    "ingesting"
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
  expect_equal(s(changed, list(task("ingest", "running"))), "ingesting")
})

test_that("a failed task, or a cancelled step, is an error", {
  clean <- problems_for()
  expect_equal(
    status_of(clean, task("ingest", "failed", error = "cannot read the file")),
    "failed"
  )
  s <- bapp_dataset_status(
    "d01",
    clean,
    task_table(task("analysis:markers", "failed", error = "no network"))
  )
  expect_equal(s$status, "failed")
  expect_equal(s$detail, "no network")
  expect_equal(status_of(clean, task("ingest", "cancelled")), "failed")
})

test_that("a problem that blocks the build is shown once the data set has been read", {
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
  expect_equal(status_of(blocking, task("ingest", "running")), "ingesting")
  s <- bapp_dataset_status("d01", blocking, do.call(task_table, done))
  expect_equal(s$detail, "the main group is not a group")
  # a problem of another data set is not this one's
  other <- blocking
  other$dataset <- "d02"
  expect_equal(do.call(status_of, c(list(other), done)), "ready")
})

test_that("every status the page knows is one of nine", {
  expect_length(BAPP_STATUSES, 9L)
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
