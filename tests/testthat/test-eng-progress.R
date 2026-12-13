# Progress and cancelling of a task (spec 6.9.3).

prog_log <- function() {
  log <- new.env()
  log$done <- numeric()
  log$total <- numeric()
  log$calls <- 0L
  log
}

test_that("the hooks write a progress file and read a cancel request", {
  cache <- withr::local_tempdir()
  hooks <- eng_task_hooks(cache, "k1")
  expect_null(eng_progress_read(cache, "k1"))
  hooks$progress(0, 10, "reading")
  p <- eng_progress_read(cache, "k1")
  expect_identical(c(p$done, p$total, p$phase), c(0, 10, "reading"))
  # reports in quick succession are thinned out, the last one of a phase is not
  hooks$progress(3, 10, "reading")
  expect_equal(eng_progress_read(cache, "k1")$done, 0)
  hooks$progress(10, 10, "reading")
  expect_equal(eng_progress_read(cache, "k1")$done, 10)
  expect_silent(hooks$check())
  eng_cancel_request(cache, "k1")
  expect_error(hooks$check(), class = "eng_cancelled")
  eng_task_clear(cache, "k1")
  expect_null(eng_progress_read(cache, "k1"))
  expect_silent(hooks$check())
})

test_that("a step that is cancelled leaves nothing in the cache", {
  cache <- withr::local_tempdir()
  step <- eng_step(
    "long",
    run = function(ctx) {
      writeLines("half", file.path(ctx$dir, "out.txt"))
      for (i in 1:5) {
        ctx$progress(i, 5, "loop")
        if (i == 3) {
          file.create(file.path(dirname(dirname(ctx$dir)), "cancel", ctx$key))
        }
        ctx$check()
      }
    }
  )
  id <- list(bytes = 1000, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a.h5ad", format = "h5ad", identity = id)
  )
  plan <- eng_plan(recipe, list(step))
  dir.create(file.path(cache, "cancel"))
  events <- character()
  expect_error(
    eng_run(plan, cache, progress = function(e) events <<- c(events, e$status)),
    class = "eng_cancelled"
  )
  expect_identical(events, c("start", "cancelled"))
  expect_identical(list.files(file.path(cache, "res")), character())
  expect_identical(list.files(file.path(cache, "progress")), character())
  expect_identical(list.files(file.path(cache, "cancel")), character())
})

prog_expression_ctx <- function(file, dir, log, check = function() NULL) {
  id <- eng_identity(file)
  recipe <- eng_recipe_single(
    list(kind = "file", path = file, format = "h5ad", identity = id)
  )
  list(
    dataset = recipe$datasets[[1L]],
    dir = dir,
    progress = function(done, total, phase = NULL) {
      log$done <- c(log$done, done)
      log$total <- c(log$total, total)
    },
    check = function() {
      log$calls <- log$calls + 1L
      check()
    }
  )
}

prog_small <- function(env = parent.frame()) {
  skip_if_not_installed("rhdf5")
  skip_if_not_installed("SingleCellExperiment")
  f <- withr::local_tempfile(fileext = ".h5ad", .local_envir = env)
  file.copy(test_path("fixtures", "anndata", "small_csr.h5ad"), f)
  f
}

test_that("an expression step reports block by block up to the whole", {
  file <- prog_small()
  log <- prog_log()
  dir <- withr::local_tempdir()
  withr::local_options(
    cerebro.eng_stream_nnz = 1,
    cerebro.cnx_expr_budget = 8
  )
  eng_run_expression(prog_expression_ctx(file, dir, log))
  expect_gt(length(log$done), 2L)
  expect_false(is.unsorted(log$done))
  expect_identical(log$done[[length(log$done)]], 1000)
  expect_true(all(log$total == 1000))
  expect_gt(log$calls, 2L)
  expect_true(file.exists(file.path(dir, "fragment", "fragment.json")))
})

test_that("an expression step that is cancelled between blocks leaves no fragment", {
  file <- prog_small()
  log <- prog_log()
  dir <- withr::local_tempdir()
  withr::local_options(
    cerebro.eng_stream_nnz = 1,
    cerebro.cnx_expr_budget = 8
  )
  ctx <- prog_expression_ctx(
    file,
    dir,
    log,
    check = function() {
      if (log$calls >= 2L) {
        eng_abort("stop", class = "eng_cancelled")
      }
    }
  )
  expect_error(eng_run_expression(ctx), class = "eng_cancelled")
  expect_false(dir.exists(file.path(dir, "fragment")))
  expect_identical(list.files(dir, all.files = TRUE, no.. = TRUE), character())
})

# --- on workers ---------------------------------------------------------------

prog_steps <- function() {
  long <- function(ctx) {
    log <- Sys.getenv("CNX_JOBS_LOG")
    file.create(file.path(
      log,
      sprintf(
        "%.6f_%s_start_%s",
        as.numeric(Sys.time()),
        ctx$name,
        Sys.getpid()
      )
    ))
    writeLines("half", file.path(ctx$dir, "out.txt"))
    for (i in 1:200) {
      ctx$progress(i, 200, "counting")
      ctx$check()
      Sys.sleep(0.05)
    }
    # only a step that ran to its end leaves this
    file.create(file.path(
      log,
      sprintf("%.6f_%s_end_%s", as.numeric(Sys.time()), ctx$name, Sys.getpid())
    ))
  }
  environment(long) <- baseenv()
  quick <- function(ctx) {
    writeLines("x", file.path(ctx$dir, "out.txt"))
  }
  environment(quick) <- baseenv()
  list(
    eng_step("long", fields = "organism", run = long),
    eng_step("quick", run = quick)
  )
}

# workers that load the package under test, stopped when the test ends
prog_start <- function(cache, workers, log, env = parent.frame()) {
  dir.create(log, showWarnings = FALSE)
  withr::local_envvar(CNX_JOBS_LOG = log, .local_envir = env)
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

prog_recipe <- function(...) {
  id <- list(bytes = 1000, mtime = "2026-01-01T00:00:00.000Z", file_id = "1:2")
  recipe <- eng_recipe_single(
    list(kind = "file", path = "D:/x/a.h5ad", format = "h5ad", identity = id)
  )
  edits <- list(...)
  for (path in names(edits)) {
    recipe <- eng_recipe_edit(recipe, c("datasets", "d01", path), edits[[path]])
  }
  recipe
}

# What the long step wrote at its end: nothing, when it was stopped before.
prog_ended <- function(log) {
  list.files(log, pattern = "_long_end_")
}

prog_wait_for <- function(jobs, test, timeout = 60) {
  until <- Sys.time() + timeout
  repeat {
    status <- eng_jobs_poll(jobs)
    if (test(status) || Sys.time() > until) {
      return(status)
    }
    Sys.sleep(0.05)
  }
}

test_that("a running step shows how far it is, and cancelling it frees the worker", {
  skip_if_not_installed("mirai")
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- prog_start(cache, 1L, log)
  plan <- eng_plan(prog_recipe(), prog_steps())
  eng_jobs_want(jobs, "x", plan, "d01/long")
  status <- prog_wait_for(jobs, function(s) isTRUE(s$done > 10))
  expect_identical(status$state, "running")
  expect_identical(status$phase, "counting")
  expect_identical(status$total, 200)
  first <- status$done
  status <- prog_wait_for(jobs, function(s) isTRUE(s$done > first))
  expect_gt(status$done, first)
  # cancel it; a quick step behind it then runs at once
  eng_jobs_cancel(jobs, status$key)
  eng_jobs_want(jobs, "y", plan, "d01/quick")
  status <- eng_jobs_wait(jobs, "y", timeout = 60)
  expect_identical(status$state, "done")
  # one worker: the quick step could only start because the long one stopped,
  # which would otherwise have run for 10 s more; it left no end mark
  expect_identical(prog_ended(log), character())
  eng_jobs_poll(jobs)
  expect_identical(
    list.files(file.path(cache, "res")),
    plan$nodes[["d01/quick"]]$key
  )
  expect_identical(list.files(file.path(cache, "progress")), character())
  expect_identical(list.files(file.path(cache, "cancel")), character())
})

test_that("a step that nobody wants any more is stopped, and the new one runs", {
  skip_if_not_installed("mirai")
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- prog_start(cache, 1L, log)
  old <- eng_plan(prog_recipe(), prog_steps())
  eng_jobs_want(jobs, "recipe", old, "d01/long")
  prog_wait_for(jobs, function(s) isTRUE(s$done > 5))
  # the recipe is edited: the step has another key
  new <- eng_plan(prog_recipe(organism = "hg"), prog_steps())
  expect_false(identical(
    old$nodes[["d01/long"]]$key,
    new$nodes[["d01/long"]]$key
  ))
  eng_jobs_want(jobs, "recipe", new, "d01/quick")
  status <- eng_jobs_wait(jobs, "recipe", timeout = 60)
  expect_identical(status$state, "done")
  # one worker: the old step was stopped, not waited for
  expect_identical(prog_ended(log), character())
  expect_false(eng_result_exists(cache, old$nodes[["d01/long"]]$key))
  expect_identical(nrow(eng_jobs_poll(jobs)), 1L)
})

test_that("a cancelled step can be asked for again", {
  skip_if_not_installed("mirai")
  cache <- withr::local_tempdir()
  log <- file.path(withr::local_tempdir(), "log")
  jobs <- prog_start(cache, 1L, log)
  plan <- eng_plan(prog_recipe(), prog_steps())
  eng_jobs_want(jobs, "x", plan, "d01/long")
  status <- prog_wait_for(jobs, function(s) isTRUE(s$done > 3))
  eng_jobs_cancel(jobs, status$key)
  status <- prog_wait_for(jobs, function(s) nrow(s) == 0L)
  expect_identical(nrow(status), 0L)
  eng_jobs_want(jobs, "x", plan, "d01/long")
  status <- prog_wait_for(jobs, function(s) isTRUE(s$done > 3))
  expect_identical(status$state, "running")
  expect_identical(status$tries, 1L)
})
