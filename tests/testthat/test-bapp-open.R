# B-21: what a finished build offers: open the app (on the host and port the
# recipe gives, a free port when that one is taken), show the folder, the
# details of the report.

test_that("the command that shows a folder is the file manager's own on each system", {
  expect_equal(
    bapp_reveal_command("C:/out/my app", "windows"),
    list(command = "explorer.exe", args = "/select,C:\\out\\my app")
  )
  expect_equal(
    bapp_reveal_command("/Users/me/out", "macos"),
    list(command = "open", args = c("-R", "/Users/me/out"))
  )
  expect_equal(
    bapp_reveal_command("/home/me/out", "linux"),
    list(command = "xdg-open", args = "/home/me/out")
  )
  # in WSL the folder is shown by Windows' own manager, with the Windows path
  expect_equal(
    bapp_reveal_command(
      "/home/me/out",
      "wsl",
      wsl_path = "\\\\wsl$\\Ubuntu\\home\\me\\out"
    ),
    list(
      command = "explorer.exe",
      args = "/select,\\\\wsl$\\Ubuntu\\home\\me\\out"
    )
  )
})

test_that("a folder that is not there is not shown, and the answer says so", {
  expect_error(bapp_reveal(file.path(tempdir(), "no-such-folder")), "not there")
  expect_error(bapp_reveal(NULL), "not there")
  ws <- bapp_workspace(tasks = bapp_tasks_empty)
  ws$build <- list(
    phase = "done",
    result = list(path = tempdir(), kind = "app")
  )
  shown <- NULL
  withr::local_options(
    cerebro.builder.reveal = function(path) shown <<- path
  )
  done <- bapp_action_reveal(ws, list(), "page1")
  expect_true(done$ok)
  expect_equal(shown, tempdir())
  withr::local_options(
    cerebro.builder.reveal = function(path) stop("there is no file manager")
  )
  done <- bapp_action_reveal(ws, list(), "page1")
  expect_false(done$ok)
  expect_match(done$error, "no file manager")
  # nothing built: nothing to show
  ws$build <- list(phase = "idle", result = NULL)
  expect_false(bapp_action_reveal(ws, list(), "page1")$ok)
})

test_that("the port asked for is used when it is free, and another one when it is taken", {
  skip_if_not_installed("httpuv")
  host <- "127.0.0.1"
  port <- httpuv::randomPort()
  expect_true(bapp_port_free(host, port))
  expect_equal(bapp_free_port(host, port), port)
  server <- httpuv::startServer(host, port, list(), quiet = TRUE)
  withr::defer(httpuv::stopServer(server))
  expect_false(bapp_port_free(host, port))
  other <- bapp_free_port(host, port)
  expect_false(identical(other, port))
  expect_true(bapp_port_free(host, other))
})

test_that("an app that listens on every address is reached on this machine's own", {
  expect_equal(bapp_app_address(NULL), "127.0.0.1")
  expect_equal(bapp_app_address("0.0.0.0"), "127.0.0.1")
  expect_equal(bapp_app_address("::"), "127.0.0.1")
  expect_equal(bapp_app_address("192.168.1.5"), "192.168.1.5")
  expect_equal(bapp_url_host("::1"), "[::1]")
  expect_equal(bapp_url_host("127.0.0.1"), "127.0.0.1")
})

test_that("the app is opened on the host and port the recipe gives, and on a free port when that one is taken", {
  skip_if_not_installed("httpuv")
  ws <- bapp_workspace(tasks = bapp_tasks_empty)
  started <- list()
  withr::local_options(
    cerebro.builder.launcher = function(dir, port, log) {
      started[[length(started) + 1L]] <<- list(dir = dir, port = port)
      NULL
    }
  )
  port <- httpuv::randomPort()
  bapp_app_start(ws, "app-dir", "127.0.0.1", port)
  expect_equal(started[[1L]]$port, port)
  expect_equal(ws$app$host, "127.0.0.1")
  # the port is taken now: the app does not fail on it
  server <- httpuv::startServer("127.0.0.1", port, list(), quiet = TRUE)
  withr::defer(httpuv::stopServer(server))
  bapp_app_start(ws, "app-dir", "127.0.0.1", port)
  expect_false(identical(started[[2L]]$port, port))
  expect_equal(ws$app$port, started[[2L]]$port)
  # a launcher that fails says why
  withr::local_options(
    cerebro.builder.launcher = function(dir, port, log) stop("no R to start")
  )
  bapp_app_start(ws, "app-dir")
  expect_equal(ws$app$error, "no R to start")
  expect_equal(bapp_build_extra(ws)$result, NULL)
})

test_that("the app's address is the one it answers on, with the host it was given", {
  skip_if_not_installed("httpuv")
  server <- httpuv::startServer(
    "127.0.0.1",
    httpuv::randomPort(),
    list(call = function(req) {
      list(status = 200L, headers = list(), body = "ok")
    }),
    quiet = TRUE
  )
  withr::defer(httpuv::stopServer(server))
  port <- server$getPort()
  alive <- list(is_alive = function() TRUE, kill = function() NULL)
  ws <- bapp_workspace(tasks = bapp_tasks_empty)
  ws$app <- list(
    process = alive,
    port = port,
    host = "0.0.0.0",
    log = tempfile()
  )
  # a connection to the port is all the page's address waits for
  bapp_app_tick(ws)
  expect_equal(ws$app$url, sprintf("http://127.0.0.1:%d/", port))
})

test_that("the details of a report are its warnings and the files of the output", {
  report <- list(
    warnings = list(
      list(
        code = "BI-W01",
        dataset = "d01",
        field = "organism",
        message = "the species is a guess",
        acknowledged = FALSE
      ),
      list(
        code = "BI-W02",
        dataset = NULL,
        field = "x",
        message = "another",
        acknowledged = TRUE
      )
    ),
    output_members = list("app.R", "config.json", "datasets/PBMC.cnx")
  )
  details <- bapp_report_details(cnx_to_json(report))
  expect_length(details$warnings, 2L)
  expect_equal(details$warnings[[1L]]$message, "the species is a guess")
  expect_false(details$warnings[[1L]]$acknowledged)
  expect_true(details$warnings[[2L]]$acknowledged)
  expect_null(details$warnings[[2L]]$dataset)
  expect_equal(
    details$members,
    as.list(c("app.R", "config.json", "datasets/PBMC.cnx"))
  )
  # a report with nothing to say gives empty lists, which the page reads as none
  empty <- bapp_report_details(cnx_to_json(list(
    warnings = list(),
    output_members = list()
  )))
  expect_equal(empty$warnings, list())
  expect_equal(empty$members, list())
  expect_equal(
    jsonlite::toJSON(empty, auto_unbox = TRUE, null = "null"),
    jsonlite::toJSON(
      list(warnings = list(), members = list()),
      auto_unbox = TRUE
    )
  )
})
