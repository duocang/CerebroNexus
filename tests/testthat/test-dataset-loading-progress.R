test_that("dataset loading reports progress and acknowledges the loaded dataset", {
  shiny::testServer(
    function(input, output, session) {
      scope <- environment()
      viewer_runtime_env(scope)
      sent <- list()
      session$sendCustomMessage <- function(type, message) {
        sent[[length(sent) + 1L]] <<- list(type = type, message = message)
      }
      reads <- 0L
      dataset_load_requested <- reactiveVal(FALSE)
      context <- list(epoch = "session", dataset_key = "tiny", generation = 1L)
      ## The load boundary resolves the loader's label through the data set
      ## selector, so the harness has to provide its store.
      available_crb_files <- reactiveValues(
        files = c(tiny = "tiny.crb"),
        selected = "tiny",
        names = "tiny",
        labels = NULL
      )
      viewer_dataset_request <- reactive({
        list(target = input$path, dataset_context = context)
      })
      .crb_process_cache <- new.env()
      crb_prefetch_tasks <- list()
      get_or_load_crb <- function(...) {
        reads <<- reads + 1L
        if (identical(input$path, "broken.crb")) {
          stop("Unreadable dataset")
        }
        list(print = function() "tiny dataset", expression = matrix(1:6, 2))
      }
      viewerDatasetIdentity <- function() {
        data_set()
        list(
          cell_count = 3L,
          fingerprint = "tiny-values",
          order_fingerprint = "abc"
        )
      }
      viewer_server_load(
        viewer_server_statements("shiny_server.R", server = TRUE),
        scope,
        names = c("datasetLoadProgress", "viewer_dataset_snapshot", "data_set"),
        events = "cerebro_benchmark_dataset_load_request"
      )
    },
    {
      session$setInputs(path = "tiny.crb")
      expect_identical(scope$reads, 0L)
      expect_length(scope$sent, 0L)
      session$setInputs(cerebro_benchmark_dataset_load_request = "request-1")
      expect_identical(scope$reads, 1L)
      progress <- lapply(
        Filter(function(x) x$type == "cerebro_dataset_load", scope$sent),
        `[[`,
        "message"
      )
      expect_gt(length(progress), 1L)
      percentages <- vapply(progress, `[[`, numeric(1), "percent")
      expect_true(all(diff(percentages) >= 0))
      expect_true(all(percentages >= 0 & percentages <= 100))
      expect_lt(percentages[1], 100)
      expect_equal(tail(percentages, 1), 100)
      expect_true(all(vapply(
        progress,
        function(x) identical(x$label, "tiny") && nzchar(x$detail),
        logical(1)
      )))
      expect_false(any(vapply(head(progress, -1), `[[`, logical(1), "done")))
      expect_true(tail(progress, 1)[[1]]$done)
      expect_identical(
        tail(scope$sent, 1)[[1]],
        list(
          type = "cerebro_benchmark_dataset_ready",
          message = list(
            request = "request-1",
            cell_count = 3L,
            dataset_fingerprint = "tiny-values",
            order_fingerprint = "abc"
          )
        )
      )
      # A new acknowledgement uses the cached dataset, not a second disk read.
      session$setInputs(cerebro_benchmark_dataset_load_request = "request-2")
      expect_identical(scope$reads, 1L)
      expect_identical(tail(scope$sent, 1)[[1]]$message$request, "request-2")
      scope$sent <- list()
      session$setInputs(path = "broken.crb")
      ## A failed load is recoverable: the page reports a generic message and the
      ## selector can switch data sets, while the original error stays available
      ## on the snapshot instead of closing the session.
      expect_error(data_set(), "could not be loaded")
      expect_false(viewer_dataset_snapshot()$ok)
      expect_match(
        conditionMessage(viewer_dataset_snapshot()$error),
        "Unreadable dataset"
      )
      expect_false(any(vapply(
        scope$sent,
        function(x) isTRUE(x$message$done),
        logical(1)
      )))
      expect_false(any(vapply(
        scope$sent,
        function(x) x$type == "cerebro_benchmark_dataset_ready",
        logical(1)
      )))
    }
  )
})


test_that("loading labels match selector labels without changing dataset identity", {
  runtime <- viewer_runtime_env()
  files <- c(ds1 = "/private/one.crb", ds2 = "/private/two.crb")
  labels <- c(ds2 = "Tissue atlas", ds1 = "All nuclei")
  expect_identical(
    runtime$viewerDatasetLabel(files, "ds1", labels),
    "All nuclei"
  )
  expect_identical(
    runtime$viewerDatasetLabel(files, "ds2", labels),
    "Tissue atlas"
  )
  expect_identical(
    runtime$viewerDatasetLabel(files, "ds2", c("First", "Second")),
    "Second"
  )
  repeated <- c(ds1 = "Repeated", ds2 = "Repeated")
  expect_identical(
    runtime$viewerDatasetLabel(files, "ds2", repeated),
    "Repeated"
  )
  expect_identical(
    unname(runtime$viewerDatasetChoices(files, repeated)),
    c("ds1", "ds2")
  )
  expect_identical(runtime$viewerDatasetPath(files, "ds2"), "/private/two.crb")
  expect_identical(
    runtime$viewerDatasetLabel(c(Atlas = "/private/data.crb"), "Atlas"),
    "Atlas"
  )
  for (selected in list(NULL, NA_character_, "missing", "__upload_1__")) {
    expect_identical(
      runtime$viewerDatasetLabel(files, selected, labels),
      "Dataset"
    )
  }
  expect_identical(runtime$viewerDatasetLabel(NULL, "__single__"), "Dataset")
  expect_identical(
    runtime$viewerDatasetLabel(unname(files), files[[1]]),
    "Dataset"
  )
  expect_identical(
    runtime$viewerDatasetLabel(files, "ds1", c(" ", "Second")),
    "Dataset"
  )
})


test_that("loading transitions avoid flashes and survive consecutive switches", {
  expect_node_fixture(
    "dataset-loading-transition.js",
    viewer_test_path("www", "viewer-shell.js")
  )
})

test_that("catalog Data info decides loading with the request and loads once", {
  shiny::testServer(
    function(input, output, session) {
      scope <- environment()
      viewer_runtime_env(scope)
      sys.source(viewer_test_path("core", "dataset_overview.R"), scope)
      session$sendCustomMessage <- function(type, message) NULL
      removeNotification <- function(...) NULL
      reads <- 0L
      Cerebro.options <- list(
        .dataset_catalog = list(
          a.crb = list(path = "a.crb", cells = 3),
          b.crb = list(path = "b.crb", cells = 4)
        )
      )
      .cerebro_cell_view_aux_pending <- new.env()
      initial_tab <- NULL
      initial_page_applied <- reactiveVal(TRUE)
      dataset_load_requested <- reactiveVal(FALSE)
      viewer_dataset_request <- reactiveVal(NULL)
      viewer_dataset_epoch <- "session"
      viewer_dataset_generation <- 0
      available_crb_files <- reactiveValues(
        files = c(a = "a.crb", b = "b.crb"),
        selected = NULL,
        names = c("a", "b"),
        labels = NULL
      )
      .crb_process_cache <- new.env()
      crb_prefetch_tasks <- list()
      get_or_load_crb <- function(...) {
        reads <<- reads + 1L
        list(print = function() "", expression = NULL)
      }
      viewer_server_load(
        viewer_server_statements("shiny_server.R", server = TRUE),
        scope,
        names = c(
          "viewer_send_dataset_phase",
          "viewer_clear_cell_view_aux",
          "viewer_catalog_info",
          "viewer_dataset_load_required",
          "viewer_request_dataset",
          "datasetLoadProgress",
          "viewer_dataset_snapshot"
        )
      )
      ## Mirrors the priority-1000 ready observer, which used to run before the
      ## loading decision and read the previous request's flag.
      observe(try(viewer_dataset_snapshot(), silent = TRUE), priority = 1000)
      observeEvent(input$pick, {
        viewer_request_dataset(
          input$pick,
          paste0(input$pick, ".crb"),
          input$pick,
          "configured"
        )
      })
    },
    {
      session$setInputs(sidebar = "loadData", pick = "a")
      expect_false(dataset_load_requested())
      expect_identical(scope$reads, 0L)
      session$setInputs(pick = "b")
      expect_identical(scope$reads, 0L)
      ## Opening an analysis page loads the current request exactly once.
      dataset_load_requested(TRUE)
      session$flushReact()
      expect_identical(scope$reads, 1L)
      session$setInputs(sidebar = "overview", pick = "a")
      expect_true(dataset_load_requested())
      expect_identical(scope$reads, 2L)
    }
  )
})

test_that("Data info copies the published CRB a second later, without progress", {
  shiny::testServer(
    function(input, output, session) {
      scope <- environment()
      viewer_runtime_env(scope)
      sent <- character()
      session$sendCustomMessage <- function(type, message) {
        sent <<- c(sent, type)
      }
      crb <- tempfile(fileext = ".crb")
      writeLines("crb", crb)
      key <- normalizePath(crb, winslash = "/", mustWork = FALSE)
      context <- list(epoch = "session", dataset_key = "a", generation = 1L)
      viewer_dataset_request <- reactiveVal(
        list(target = crb, dataset_context = context)
      )
      dataset_load_requested <- reactiveVal(FALSE)
      .crb_process_cache <- new.env()
      crb_prefetch_tasks <- new.env()
      crb_prefetch_tasks[[key]] <- "running"
      viewer_server_load(
        viewer_server_statements("shiny_server.R", server = TRUE),
        scope,
        names = c("datasetLoadProgress", "viewer_quiet_load_armed"),
        events = "viewer_quiet_load_armed"
      )
    },
    {
      session$setInputs(sidebar = "loadData")
      session$elapse(1000)
      ## The background read has not published the CRB yet.
      expect_false(dataset_load_requested())
      .crb_process_cache[[key]] <- list()
      session$elapse(1000)
      expect_true(dataset_load_requested())
      datasetLoadProgress("a", 50, "Opening")
      expect_false("cerebro_dataset_load" %in% sent)
    }
  )
})

test_that("cell fingerprints are computed once per CRB file version", {
  scope <- new.env()
  sys.source(viewer_test_path("core", "viewer_pack.R"), envir = scope)
  viewer_server_load(
    viewer_server_statements("shiny_server.R"),
    scope,
    names = c(
      ".viewer_cell_fingerprint_cache",
      ".viewerCellFingerprintCached"
    )
  )
  path <- withr::local_tempfile(fileext = ".crb")
  writeLines("a", path)
  calls <- 0L
  compute <- function() {
    calls <<- calls + 1L
    list(fingerprint = calls)
  }
  cached <- scope$.viewerCellFingerprintCached
  expect_identical(cached(path, compute)$fingerprint, 1L)
  expect_identical(cached(path, compute)$fingerprint, 1L)
  writeLines("a changed file", path)
  expect_identical(cached(path, compute)$fingerprint, 2L)
  expect_identical(cached(NULL, compute)$fingerprint, 3L)
})

test_that("a background read that never finishes does not stall the dataset switch", {
  shiny::testServer(
    function(input, output, session) {
      scope <- environment()
      viewer_runtime_env(scope)
      session$sendCustomMessage <- function(type, message) NULL
      reads <- 0L
      dataset_load_requested <- reactiveVal(TRUE)
      context <- list(epoch = "session", dataset_key = "tiny", generation = 1L)
      available_crb_files <- reactiveValues(
        files = c(tiny = "tiny.crb"),
        selected = "tiny",
        names = "tiny",
        labels = NULL
      )
      viewer_dataset_request <- reactive(
        list(target = "tiny.crb", dataset_context = context)
      )
      get_or_load_crb <- function(...) {
        reads <<- reads + 1L
        list(print = function() "tiny dataset", expression = matrix(1:6, 2))
      }
      viewerDatasetIdentity <- function() {
        list(cell_count = 3L, fingerprint = "f", order_fingerprint = "o")
      }
      ## A daemon that never starts leaves the task running forever.
      key <- normalizePath("tiny.crb", winslash = "/", mustWork = FALSE)
      crb_prefetch_tasks[[key]] <- list(
        status = function() "running",
        result = function() shiny::req(FALSE)
      )
      crb_prefetch_started[[key]] <- as.numeric(Sys.time()) -
        crb_prefetch_timeout_seconds -
        1
      viewer_server_load(
        viewer_server_statements("shiny_server.R", server = TRUE),
        scope,
        names = c("datasetLoadProgress", "viewer_dataset_snapshot", "data_set")
      )
    },
    {
      expect_warning(
        snapshot <- viewer_dataset_snapshot(),
        "did not finish within 30 s"
      )
      expect_true(snapshot$ok)
      expect_identical(scope$reads, 1L)
      expect_false(exists(
        normalizePath("tiny.crb", winslash = "/", mustWork = FALSE),
        envir = scope$crb_prefetch_tasks,
        inherits = FALSE
      ))
    }
  )
})

test_that("the prefetch time limit counts from when a switch starts to wait", {
  cache <- new.env(parent = globalenv())
  sys.source(viewer_test_path("crb_cache.R"), cache)
  key <- "a.crb"

  ## a read that began earlier has not been waited for yet
  expect_identical(cache$crb_prefetch_waited(key), 0)
  cache$crb_prefetch_begin_wait(key)
  expect_lt(cache$crb_prefetch_waited(key), 5)

  ## the clock is not restarted by a second look
  cache$crb_prefetch_started[[key]] <- as.numeric(Sys.time()) - 40
  cache$crb_prefetch_begin_wait(key)
  expect_gte(cache$crb_prefetch_waited(key), 40)
  expect_gte(cache$crb_prefetch_waited(key), cache$crb_prefetch_timeout_seconds)

  cache$crb_prefetch_abandon(key)
  expect_identical(cache$crb_prefetch_waited(key), 0)
})

test_that("a background task sees the Viewer's run-time library paths", {
  skip_on_cran()
  skip_if_not_installed("mirai")
  cache <- new.env(parent = globalenv())
  sys.source(viewer_test_path("crb_cache.R"), cache)
  runtime_lib <- normalizePath(withr::local_tempdir(), winslash = "/")
  withr::local_libpaths(runtime_lib, action = "prefix")
  seen_by_child <- function() {
    task <- cache$.viewerMirai(
      list(paths = .libPaths(), value = value),
      value = 7L,
      .timeout = 60000L
    )
    mirai::call_mirai(task)$data
  }

  ## A child that cannot load mirai resolves to an errorValue, not a list.
  for (previous in c(NA_character_, "kept-by-the-user")) {
    withr::with_envvar(c(R_LIBS = previous), {
      child <- seen_by_child()
      expect_true(runtime_lib %in% normalizePath(child$paths, winslash = "/"))
      expect_identical(child$value, 7L)
      expect_identical(Sys.getenv("R_LIBS", unset = NA_character_), previous)
    })
  }

  ## A job given as a quoted expression through do.call() runs the same way.
  task <- do.call(
    cache$.viewerMirai,
    list(.expr = quote(list(paths = .libPaths(), value = value)), value = 8L)
  )
  child <- mirai::call_mirai(task)$data
  expect_true(runtime_lib %in% normalizePath(child$paths, winslash = "/"))
  expect_identical(child$value, 8L)
})

test_that("every Viewer background task starts through .viewerMirai()", {
  files <- list.files(
    viewer_test_path(),
    pattern = "[.]R$",
    recursive = TRUE,
    full.names = TRUE
  )
  direct <- unlist(lapply(files, function(file) {
    lines <- readLines(file, warn = FALSE)
    hits <- grep("mirai::mirai\\b", lines)
    hits <- hits[!grepl("^\\s*#", lines[hits])]
    if (length(hits)) paste0(basename(file), ": ", trimws(lines[hits]))
  }))
  ## The one direct call is the one inside .viewerMirai() itself.
  expect_identical(direct, "crb_cache.R: mirai::mirai(expr, ...)")
})

test_that("a user who left and came back starts a new wait", {
  cache <- new.env(parent = globalenv())
  sys.source(viewer_test_path("crb_cache.R"), cache)
  key <- "b.crb"
  now <- as.numeric(Sys.time())

  ## waiting without a break keeps the clock
  cache$crb_prefetch_started[[key]] <- now - 20
  cache$crb_prefetch_seen[[key]] <- now - 1
  cache$crb_prefetch_begin_wait(key)
  expect_gte(cache$crb_prefetch_waited(key), 20)

  ## an hour away is not an hour of waiting
  cache$crb_prefetch_started[[key]] <- now - 3600
  cache$crb_prefetch_seen[[key]] <- now - 3590
  cache$crb_prefetch_begin_wait(key)
  expect_lt(cache$crb_prefetch_waited(key), 5)
})

test_that("read_crb_after_flush fills the process cache with the given reader", {
  cache <- new.env(parent = globalenv())
  sys.source(viewer_test_path("crb_cache.R"), cache)
  path <- tempfile(fileext = ".crb")
  file.create(path)
  key <- normalizePath(path, winslash = "/", mustWork = FALSE)
  reads <- 0L
  reader <- function(file) {
    reads <<- reads + 1L
    list(marker = file)
  }
  identity <- list(source = "fallback")

  cache$read_crb_after_flush(path, identity, reader, delay = 0)
  expect_true(cache$crb_read_pending(key))
  ## a second request while the first is pending schedules nothing
  cache$read_crb_after_flush(path, identity, reader, delay = 0)
  later::run_now(timeoutSecs = 1)
  expect_false(cache$crb_read_pending(key))
  expect_identical(reads, 1L)
  expect_identical(cache$.crb_process_cache[[key]]$object$marker, path)

  ## a cached data set is not read again
  cache$read_crb_after_flush(path, identity, reader, delay = 0)
  expect_false(cache$crb_read_pending(key))
  expect_identical(reads, 1L)
})

test_that("read_crb_after_flush warns and leaves the data set to the loader when the read fails", {
  cache <- new.env(parent = globalenv())
  sys.source(viewer_test_path("crb_cache.R"), cache)
  path <- tempfile(fileext = ".crb")
  file.create(path)
  key <- normalizePath(path, winslash = "/", mustWork = FALSE)
  cache$read_crb_after_flush(
    path,
    list(source = "fallback"),
    function(file) stop("broken"),
    delay = 0
  )
  expect_warning(later::run_now(timeoutSecs = 1), "loading on demand")
  expect_false(cache$crb_read_pending(key))
  expect_null(cache$.crb_process_cache[[key]])
})
