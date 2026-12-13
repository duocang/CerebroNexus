# ST-16: long computations in worker processes (spec 7.3).

# Waits for the promise (the event loop runs it) and gives its value or error.
task_value <- function(p, timeout = 60) {
  out <- new.env()
  out$done <- FALSE
  promises::then(
    p,
    function(v) {
      out$value <- v
      out$done <- TRUE
    },
    function(e) {
      out$error <- e
      out$done <- TRUE
    }
  )
  t0 <- Sys.time()
  while (
    !out$done && as.numeric(difftime(Sys.time(), t0, units = "secs")) < timeout
  ) {
    later::run_now(0.05)
  }
  out
}

# Worker processes that load this source tree.
with_workers <- function(n, envir = parent.frame()) {
  root <- normalizePath(testthat::test_path("..", ".."), winslash = "/")
  init <- eval(
    bquote(function() pkgload::load_all(.(root), quiet = TRUE)),
    globalenv()
  )
  withr::local_options(
    cerebro.viewer_task_workers = n,
    cerebro.viewer_task_init = init,
    .local_envir = envir
  )
  withr::defer(vapp_task_stop(), envir = envir)
}

test_that("with no workers the computation runs in this process and its error rejects the promise", {
  withr::local_options(cerebro.viewer_task_workers = 0L)
  v <- task_value(vapp_task_run("vapp_task_wait", list(seconds = 0)))
  expect_equal(v$value, Sys.getpid())
  e <- suppressWarnings(task_value(vapp_task_run(
    "vapp_task_wait",
    list(seconds = "x")
  )))
  expect_s3_class(e$error, "error")
  none <- task_value(vapp_task_run("no_such_function_here", list()))
  expect_s3_class(none$error, "error")
})

test_that("a computation runs in a worker process, and the process that asked is not held up (ST-16)", {
  skip_if_not_installed("mirai")
  with_workers(1L)
  # the start of the worker is not part of what is measured here
  invisible(task_value(vapp_task_run("vapp_task_wait", list(seconds = 0))))
  asked <- system.time(
    p <- vapp_task_run("vapp_task_wait", list(seconds = 2))
  )[["elapsed"]]
  expect_lt(asked, 1)
  # meanwhile this process goes on with its work
  busy <- system.time(
    for (i in 1:50) {
      later::run_now(0)
    }
  )[["elapsed"]]
  expect_lt(busy, 1)
  v <- task_value(p)
  expect_null(v$error)
  expect_false(identical(v$value, Sys.getpid()))
  # the worker is the one that loaded the package, and a function of it runs
  ds_path <- vapp_test_sample()
  r <- task_value(vapp_task_run("vapp_immune_job_rows", list(path = ds_path)))
  expect_null(r$error)
  expect_equal(r$value$fingerprint, cnx_open_dataset(ds_path)$fingerprint)
  expect_equal(r$value$rows, vapp_immune_read(cnx_open_dataset(ds_path)))
  # an error of the computation comes back as a rejection, not a crash
  bad <- task_value(vapp_task_run(
    "vapp_immune_job_rows",
    list(path = file.path(tempdir(), "not-a-dataset"))
  ))
  expect_s3_class(bad$error, "error")
  vapp_task_stop()
  expect_false(vapp_task_state$running)
})

test_that("the rows of a data set are read once, in the background, and kept for the next session (ST-16)", {
  ds <- vapp_stats_sample()
  withr::local_options(cerebro.viewer_task_workers = 0L)
  vapp_immune_store$rows <- list()
  withr::defer(vapp_immune_store$rows <- list())
  needed <- shiny::reactiveVal(FALSE)
  shiny::testServer(
    function(id) {
      shiny::moduleServer(id, function(input, output, session) {
        session$userData$loader <- vapp_immune_loader(function() ds, needed)
      })
    },
    {
      loader <- session$userData$loader
      session$flushReact()
      # a page that is not open asks for nothing
      expect_false(loader$reading())
      expect_null(vapp_immune_cached(ds))
      needed(TRUE)
      session$flushReact()
      expect_true(loader$reading())
      expect_error(loader$rows(), class = "shiny.silent.error")
      for (i in 1:200) {
        later::run_now(0.01)
        session$flushReact()
        if (!loader$reading()) break
      }
      expect_false(loader$reading())
      expect_equal(loader$failed(), "")
      expect_equal(nrow(loader$rows()), 120L + 60L)
      expect_false(is.null(vapp_immune_cached(ds)))
      expect_equal(loader$rows(), vapp_immune_read(ds))
    },
    args = list(id = "x")
  )
})

test_that("a data set whose rows are there is not read again", {
  ds <- vapp_stats_sample()
  vapp_immune_rows(ds)
  withr::defer(vapp_immune_store$rows <- list())
  needed <- shiny::reactiveVal(TRUE)
  shiny::testServer(
    function(id) {
      shiny::moduleServer(id, function(input, output, session) {
        session$userData$loader <- vapp_immune_loader(function() ds, needed)
      })
    },
    {
      session$flushReact()
      expect_false(session$userData$loader$reading())
      expect_equal(nrow(session$userData$loader$rows()), 180L)
    },
    args = list(id = "y")
  )
})

test_that("a repertoire that cannot be read is said so, and the page goes on (ST-16)", {
  ds <- vapp_stats_sample()
  vapp_immune_store$rows <- list()
  withr::defer(vapp_immune_store$rows <- list())
  withr::local_options(cerebro.viewer_task_workers = 0L)
  broken <- as.list.environment(ds, all.names = TRUE)
  broken$path <- file.path(tempdir(), "no-such-dataset")
  needed <- shiny::reactiveVal(TRUE)
  shiny::testServer(
    function(id) {
      shiny::moduleServer(id, function(input, output, session) {
        session$userData$loader <- vapp_immune_loader(function() broken, needed)
      })
    },
    {
      # shiny warns of the error it hands to the page
      suppressWarnings(
        for (i in 1:200) {
          later::run_now(0.01)
          session$flushReact()
          if (nzchar(session$userData$loader$failed())) break
        }
      )
      expect_equal(
        session$userData$loader$failed(),
        "The immune repertoire could not be read."
      )
      expect_false(session$userData$loader$reading())
    },
    args = list(id = "z")
  )
})

test_that("a figure of many traces is built in a worker, a small one where it is drawn, and both come out the same", {
  skip_if_not_installed("mirai")
  fig <- function(n) {
    out <- plotly::plot_ly()
    for (k in seq_len(n)) {
      out <- plotly::add_trace(
        out,
        type = "scatter",
        mode = "lines",
        x = 1:5,
        y = (1:5) * k,
        name = paste0("s", k)
      )
    }
    out
  }
  small <- fig(3L)
  expect_identical(vapp_immune_figure(small), small)
  expect_null(vapp_immune_figure(NULL))
  many <- fig(VAPP_IMMUNE_BUILD_TRACES + 5L)
  with_workers(1L)
  p <- vapp_immune_figure(many)
  expect_true(promises::is.promising(p))
  built <- task_value(p, timeout = 120)
  expect_null(built$error)
  direct <- plotly::plotly_build(many)
  expect_equal(length(built$value$x$data), length(direct$x$data))
  expect_equal(
    plotly::plotly_json(plotly::plotly_build(built$value), FALSE),
    plotly::plotly_json(direct, FALSE)
  )
})
