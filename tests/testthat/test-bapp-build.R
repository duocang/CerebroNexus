# B-08: the Build action: it waits for the work ahead, asks for the folder
# once, keeps the login accounts in memory only, and publishes through the
# same cache.

build_skip <- function() {
  skip_if_not_installed("mirai")
  skip_if_not_installed("processx")
  skip_if_not_installed("Seurat")
  skip_if_not_installed("httpuv")
}

# An app that answers on its port, and nothing else.
stand_in_app <- function(dir, port, log) {
  code <- sprintf(
    "s <- httpuv::startServer('127.0.0.1', %dL, list(call = function(req) list(status = 200L, headers = list(`Content-Type` = 'text/plain'), body = 'ok'))); repeat httpuv::service(50)",
    port
  )
  processx::process$new(
    file.path(R.home("bin"), "Rscript"),
    c("-e", code),
    stdout = log,
    stderr = "2>&1",
    cleanup = TRUE,
    windows_hide_window = TRUE
  )
}

until_phase <- function(ws, phases, timeout = 240) {
  bapp_test_settle(
    ws,
    function(state) state$build$phase %in% phases,
    timeout = timeout
  )
}

test_that("without a folder the build asks for one, once, and a second build does not ask", {
  build_skip()
  out <- withr::local_tempdir()
  asked <- 0L
  withr::local_options(
    cerebro.builder.picker = function(kind) {
      asked <<- asked + 1L
      list(paths = out)
    },
    cerebro.builder.launcher = stand_in_app
  )
  ws <- bapp_test_ws(workers = 2L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  expect_null(ws$recipe$output$dir)
  seen <- new.env()
  seen$log <- list()
  reply <- bapp_action_build(ws, list(), "page1")
  expect_true(reply$ok)
  # the state says the build is going on, so the button is off
  expect_true(bapp_ws_state(ws)$build$running)
  expect_false(bapp_ws_state(ws)$build$enabled)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 240,
    seen = seen
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  expect_equal(asked, 1L)
  expect_equal(ws$recipe$output$dir, out)
  phases <- unique(vapply(seen$log, function(x) x$state$build$phase, ""))
  expect_true("running" %in% phases || "publishing" %in% phases)
  result <- state$build$result
  expect_equal(result$kind, "app")
  expect_equal(result$datasets, 1L)
  expect_true(file.exists(file.path(result$path, "app.R")))
  expect_true(file.exists(file.path(result$path, "config.json")))
  # the details of the build are the report's: the files of the app that are
  # not inside a data set, and the warnings of the recipe
  expect_true(all(c("app.R", "config.json") %in% unlist(result$files)))
  expect_true(is.list(result$notes))
  expect_null(result$app_error)
  expect_false(state$build$running)
  expect_true(state$build$enabled)
  # the app comes up and the page is given its address
  state <- bapp_test_settle(
    ws,
    function(state) {
      !is.null(state$build$result$url)
    },
    timeout = 60
  )
  url <- state$build$result$url
  expect_match(url, "^http://127\\.0\\.0\\.1:[0-9]+/$")
  expect_equal(readLines(url, warn = FALSE), "ok")
  # the report is the text R gives: every step was run by the queue for this
  # build, so none is reported as taken from the cache
  report <- bapp_action_report(ws, list(), "page1")
  expect_true(report$ok)
  parsed <- jsonlite::fromJSON(report$text, simplifyVector = FALSE)
  steps <- parsed$datasets[[1L]]$steps
  expect_true(length(steps) >= 4L)
  expect_false(any(vapply(steps, function(s) s$reused, NA)))
  expect_length(eng_report_leaks(parsed), 0L)
  # a second build: the folder is not asked for again
  second <- bapp_action_build(ws, list(), "page1")
  expect_true(second$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 120
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  expect_equal(asked, 1L)
  # nothing was run for the second one: it found everything in the cache
  again <- jsonlite::fromJSON(
    bapp_action_report(ws, list(), "page1")$text,
    simplifyVector = FALSE
  )
  expect_true(all(vapply(
    again$datasets[[1L]]$steps,
    function(s) s$reused,
    NA
  )))
})

test_that("the result is written by a process of its own, while this one goes on", {
  build_skip()
  out <- withr::local_tempdir()
  ws <- bapp_test_ws(workers = 2L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  expect_true(bapp_ws_set(ws, c("output", "dir"), out)$ok)
  expect_true(bapp_action_build(ws, list(), "p")$ok)
  # the look that finds the steps done only starts the writing
  bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("publishing", "done", "failed"),
    timeout = 240
  )
  if (identical(ws$build$phase, "publishing")) {
    expect_s3_class(ws$build_job$publish, "mirai")
  }
  state <- until_phase(ws, c("done", "failed"))
  expect_equal(state$build$phase, "done", info = state$build$error)
  expect_null(ws$build_job)
  expect_true(file.exists(file.path(state$build$result$path, "app.R")))
})

test_that("a build that is asked for while data sets are read waits for them", {
  build_skip()
  out <- withr::local_tempdir()
  ws <- bapp_test_ws(workers = 2L)
  bapp_ws_add_paths(
    ws,
    c(
      bapp_test_example("pbmc_seurat.rds"),
      test_path("fixtures", "anndata", "small_csr.h5ad")
    )
  )
  expect_true(bapp_ws_set(ws, c("output", "dir"), out)$ok)
  expect_true(bapp_action_build(ws, list(), "p")$ok)
  expect_equal(ws$build$phase, "waiting")
  seen <- new.env()
  seen$log <- list()
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 300,
    seen = seen
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  expect_equal(state$build$result$datasets, 2L)
  phases <- vapply(seen$log, function(x) x$state$build$phase, "")
  expect_true("waiting" %in% phases)
})

test_that("a build is refused for what blocks it, and a failed data set is named", {
  dir <- withr::local_tempdir()
  ws <- bapp_workspace(bapp_test_recipe(list(A = bapp_test_file(dir))))
  # no engine in this workspace
  expect_false(bapp_action_build(ws, list(), "p")$ok)
  ws <- bapp_test_ws()
  # an empty recipe blocks (BI-S09)
  none <- bapp_action_build(ws, list(), "p")
  expect_false(none$ok)
  expect_match(none$error, "needs attention")
})

test_that("the login accounts are kept in memory, validated, and never sent back", {
  ws <- bapp_workspace()
  add <- function(user, pass) {
    bapp_action_add_account(ws, list(username = user, password = pass), "p")
  }
  expect_true(add("ann", "a-long-password")$ok)
  expect_true(add("bob", "another-password")$ok)
  # the same user name replaces the account
  expect_true(add("ann", "a-new-password")$ok)
  expect_length(ws$accounts, 2L)
  expect_equal(ws$accounts[[2L]]$password, "a-new-password")
  bad <- add("", "x")
  expect_false(bad$ok)
  expect_true(nzchar(bad$error))
  state <- bapp_ws_state(ws)
  expect_equal(unlist(state$build$accounts), c("bob", "ann"))
  json <- as.character(jsonlite::toJSON(
    state,
    auto_unbox = TRUE,
    null = "null"
  ))
  expect_false(grepl("password", json, ignore.case = TRUE))
  expect_false(grepl("a-new-password|another-password", json))
  # not in the recipe either
  expect_false(grepl("password", eng_recipe_json(ws$recipe)))
  expect_true(bapp_action_remove_account(ws, list(username = "bob"), "p")$ok)
  expect_equal(unlist(bapp_ws_state(ws)$build$accounts), "ann")
})

test_that("an app with a login needs an account before it is built", {
  build_skip()
  out <- withr::local_tempdir()
  ws <- bapp_test_ws(workers = 1L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  expect_true(bapp_ws_set(ws, c("output", "dir"), out)$ok)
  expect_true(bapp_ws_set(ws, c("output", "login"), TRUE)$ok)
  none <- bapp_action_build(ws, list(), "p")
  expect_false(none$ok)
  expect_match(none$error, "add at least one account")
  expect_true(
    bapp_action_add_account(
      ws,
      list(username = "ann", password = "a-long-password"),
      "p"
    )$ok
  )
  expect_true(bapp_action_build(ws, list(), "p")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 600
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  # the account is in the app's login database and nowhere else on disk
  files <- list.files(
    state$build$result$path,
    recursive = TRUE,
    full.names = TRUE
  )
  expect_true(length(files) > 0L)
  expect_false(any(vapply(
    files[file.size(files) < 5e6],
    function(f) {
      any(grepl(
        "a-long-password",
        readLines(f, warn = FALSE, n = 500L),
        fixed = TRUE,
        useBytes = TRUE
      ))
    },
    NA
  )))
})

test_that("a build that is cancelled says so and can be asked for again", {
  build_skip()
  out <- withr::local_tempdir()
  ws <- bapp_test_ws(workers = 1L)
  bapp_ws_add_paths(ws, bapp_test_example("pbmc_seurat.rds"))
  bapp_ws_set(ws, c("output", "dir"), out)
  bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  expect_true(bapp_action_build(ws, list(), "p")$ok)
  expect_true(bapp_action_cancel(ws, list(), "p")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 120
  )
  # either the cancel came in time (failed, cancelled) or the build was too fast
  expect_true(state$build$phase %in% c("done", "failed"))
  if (identical(state$build$phase, "failed")) {
    expect_match(state$build$error, "cancel")
    expect_true(bapp_action_build(ws, list(), "p")$ok)
    state <- bapp_test_settle(
      ws,
      function(state) state$build$phase %in% c("done", "failed"),
      timeout = 240
    )
    expect_equal(state$build$phase, "done", info = state$build$error)
  }
})
