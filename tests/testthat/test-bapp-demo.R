# B-20: the public demonstration. What a visitor can reach, where a visitor's
# files go, and the limits (builder-trust.md D1 to D11).

demo_limits <- function() bapp_demo_limits(4L, 15)

# A visitor's workspace with a folder of its own and no queue (nothing runs).
demo_ws <- function(env = parent.frame(), limits = demo_limits()) {
  root <- withr::local_tempdir(.local_envir = env)
  scratch <- bapp_demo_session_dir(root)
  ws <- bapp_workspace(
    NULL,
    scratch = scratch,
    tasks = bapp_tasks_empty,
    demo = bapp_demo_new(limits)
  )
  ws
}

edit_reply <- function(ws, path, value) {
  bapp_ws_edit(ws, bapp_test_edit(path, value))
}

# -- the limits: D7, D8, D11 --------------------------------------------------------

test_that("the limits have the defaults of the old demonstration, and a wrong value is an error", {
  limits <- bapp_demo_limits()
  expect_equal(limits$max_sessions, 4)
  expect_equal(limits$idle_seconds, 15 * 60)
  expect_equal(bapp_demo_limits(Inf, Inf)$max_sessions, Inf)
  expect_equal(bapp_demo_limits(Inf, Inf)$idle_seconds, Inf)
  # not a fall back to the default
  expect_error(bapp_demo_limits(0, 15), "max_sessions")
  expect_error(bapp_demo_limits(2.5, 15), "max_sessions")
  expect_error(bapp_demo_limits("4", 15), "max_sessions")
  expect_error(bapp_demo_limits(NA, 15), "max_sessions")
  expect_error(bapp_demo_limits(c(1, 2), 15), "max_sessions")
  expect_error(bapp_demo_limits(4, 0.5), "idle_minutes")
  expect_error(bapp_demo_limits(4, NA), "idle_minutes")
  expect_error(bapp_demo_limits(4, "15"), "idle_minutes")
})

test_that("the options are read when the limits are made", {
  withr::local_options(
    CerebroNexus.builder.examples_only_max_sessions = 2L,
    CerebroNexus.builder.examples_only_idle_minutes = 3
  )
  limits <- bapp_demo_limits()
  expect_equal(limits$max_sessions, 2)
  expect_equal(limits$idle_seconds, 180)
  withr::local_options(CerebroNexus.builder.examples_only_max_sessions = 0)
  expect_error(bapp_demo_limits(), "at least 1")
})

test_that("only as many visitors as there are seats are let in, and a seat is given back once", {
  limits <- bapp_demo_limits(2L, 15)
  seats <- bapp_demo_seats()
  a <- bapp_demo_enter(seats, limits)
  b <- bapp_demo_enter(seats, limits)
  expect_true(is.function(a) && is.function(b))
  expect_true(bapp_demo_full(seats, limits))
  expect_null(bapp_demo_enter(seats, limits))
  a()
  a() # a second call does not free another seat
  expect_equal(seats$count, 1L)
  c <- bapp_demo_enter(seats, limits)
  expect_true(is.function(c))
  expect_null(bapp_demo_enter(seats, limits))
})

test_that("a visitor beyond the seats is told the demonstration is busy and gets no page", {
  key <- bapp_access_key()
  full <- FALSE
  ui <- bapp_ui(key, busy = function() full)
  req <- list(QUERY_STRING = paste0("?access_key=", key))
  expect_s3_class(ui(req), "shiny.tag.list")
  full <- TRUE
  busy <- ui(req)
  expect_equal(busy$status, 503L)
  expect_match(as.character(busy$content), "busy")
  expect_false(grepl("bld-app", as.character(busy$content), fixed = TRUE))
  # the key is still asked for first
  expect_equal(ui(list(QUERY_STRING = ""))$status, 403L)
})

test_that("a session that has been quiet for the limit is closed, one that works is not", {
  now <- 1000
  ended <- 0L
  limits <- bapp_demo_limits(4L, 1)
  demo <- bapp_demo_new(
    limits,
    end = function() ended <<- ended + 1L,
    clock = function() now
  )
  root <- withr::local_tempdir()
  ws <- bapp_workspace(
    NULL,
    scratch = bapp_demo_session_dir(root),
    tasks = bapp_tasks_empty,
    demo = demo
  )
  ws$clock <- function() now
  sent <- list()
  bapp_ws_listen(ws, function(type, message) {
    sent[[length(sent) + 1L]] <<- list(type = type, message = message)
  })
  now <- 1030
  expect_false(bapp_demo_idle_tick(ws))
  # activity of the page starts the count again
  expect_true(bapp_action_activity(ws, list(), "page1")$ok)
  now <- 1085
  expect_false(bapp_demo_idle_tick(ws))
  now <- 1091
  expect_true(bapp_demo_idle_tick(ws))
  expect_equal(ended, 1L)
  # the page is told why, in the state it gets before the session ends
  state <- sent[[length(sent)]]$message
  expect_match(state$demo$closed, "closed after 1 minutes without activity")
  # said once
  now <- 5000
  expect_false(bapp_demo_idle_tick(ws))
  expect_equal(ended, 1L)
})

test_that("a build in progress is not idle", {
  now <- 0
  limits <- bapp_demo_limits(4L, 1)
  root <- withr::local_tempdir()
  tasks <- function() {
    data.frame(
      key = "k",
      step = "probe",
      dataset = "d01",
      state = "running",
      stringsAsFactors = FALSE
    )
  }
  ws <- bapp_workspace(
    NULL,
    scratch = bapp_demo_session_dir(root),
    tasks = tasks,
    demo = bapp_demo_new(limits, clock = function() now)
  )
  ws$clock <- function() now
  now <- 600
  expect_false(bapp_demo_idle_tick(ws))
  expect_equal(ws$demo$last, 600)
  expect_null(ws$demo$closed)
})

# -- what the page may ask for: D1, D2, D10 --------------------------------------------------

test_that("every action of a workspace is either let through or refused in a demonstration", {
  local <- bapp_workspace()
  names_all <- names(local$actions)
  expect_equal(
    sort(setdiff(names_all, c(BAPP_DEMO_ACTIONS, BAPP_DEMO_REFUSED))),
    character(),
    info = "an action was added that the demonstration has not classified"
  )
  expect_equal(intersect(BAPP_DEMO_ACTIONS, BAPP_DEMO_REFUSED), character())
  expect_true(all(c(BAPP_DEMO_ACTIONS, BAPP_DEMO_REFUSED) %in% names_all))
})

test_that("the actions that read or write a place of the server are refused, whatever the page sends", {
  ws <- demo_ws()
  for (name in BAPP_DEMO_REFUSED) {
    expect_true(is.function(ws$actions[[name]]), info = name)
    done <- bapp_ws_action(
      ws,
      bapp_test_action(
        name,
        paths = list("C:/Windows"),
        kind = "dataset_files"
      ),
      "page1"
    )
    expect_false(done$reply$ok, info = name)
    expect_match(done$reply$error, "bundled examples only", info = name)
  }
  expect_length(ws$recipe$datasets, 0L)
  expect_length(ws$picks, 0L)
  expect_equal(ws$pickers, list())
  # the ones that are let through are there
  for (name in BAPP_DEMO_ACTIONS) {
    expect_true(is.function(ws$actions[[name]]), info = name)
  }
})

test_that("a typed path is not read, and no Project is opened or saved", {
  ws <- demo_ws()
  outside <- withr::local_tempdir()
  file <- bapp_test_file(outside)
  done <- bapp_ws_action(
    ws,
    bapp_test_action("add_sources", paths = list(file)),
    "page1"
  )
  expect_false(done$reply$ok)
  expect_length(ws$recipe$datasets, 0L)
  for (name in c("open_project", "save_project")) {
    done <- bapp_ws_action(
      ws,
      bapp_test_action(name, path = outside),
      "page1"
    )
    expect_false(done$reply$ok, info = name)
  }
  expect_null(ws$project)
  expect_false(file.exists(file.path(outside, "recipe.json")))
})

test_that("the page gets no address to upload to, and a request to it is refused and writes nothing", {
  ws <- demo_ws()
  log <- NULL
  shiny::testServer(bapp_test_server(ws), {
    log <<- bapp_test_log(session)
    session$setInputs(bld_action = bapp_test_action("sync"))
    states <- bapp_test_sent(log)
    expect_length(states, 1L)
    expect_null(states[[1L]]$upload)
    expect_null(states[[1L]]$project)
    expect_false(is.null(states[[1L]]$demo))
  })
  handler <- bapp_upload_handler(ws)
  req <- list(
    REQUEST_METHOD = "POST",
    QUERY_STRING = "id=abcdef&name=evil.rds&size=3&done=1",
    rook.input = list(read = function() as.raw(1:3))
  )
  answer <- handler(NULL, req)
  expect_equal(answer$status, 403L)
  expect_false(dir.exists(file.path(ws$scratch, "uploads")))
  expect_false(dir.exists(file.path(ws$scratch, "sources")))
  expect_false(file.exists(file.path(
    ws$scratch,
    "uploads",
    "abcdef",
    "evil.rds"
  )))
})

# -- the examples: D1 -------------------------------------------------------------------------

test_that("an example becomes a data set; an id that is not in the table is refused whatever it looks like", {
  ws <- demo_ws()
  done <- bapp_ws_action(
    ws,
    bapp_test_action("add_example", id = "pbmc_seurat"),
    "page1"
  )
  expect_true(done$reply$ok)
  expect_equal(
    ws$recipe$datasets[[1L]]$source,
    list(kind = "example", id = "pbmc_seurat")
  )
  expect_equal(ws$recipe$datasets[[1L]]$name, "pbmc_seurat")
  # the same example again gets a name of its own
  bapp_ws_action(ws, bapp_test_action("add_example", id = "pbmc_seurat"), "p")
  expect_equal(ws$recipe$datasets[[2L]]$name, "pbmc_seurat (2)")
  for (bad in c(
    "../../etc/passwd",
    "..\\..\\Windows\\win.ini",
    "C:/Windows/win.ini",
    "/etc/passwd",
    "pbmc_seurat/../../x",
    "pbmc_seurat.rds",
    "",
    "nope"
  )) {
    done <- bapp_ws_action(
      ws,
      bapp_test_action("add_example", id = bad),
      "page1"
    )
    expect_false(done$reply$ok, info = bad)
  }
  expect_length(ws$recipe$datasets, 2L)
  no_id <- bapp_ws_action(ws, bapp_test_action("add_example"), "page1")
  expect_false(no_id$reply$ok)
})

test_that("a visitor can have only a few data sets", {
  ws <- demo_ws()
  for (i in seq_len(BAPP_DEMO_MAX_DATASETS)) {
    expect_true(
      bapp_ws_add_example(ws, "pbmc_seurat")$added == sprintf("d%02d", i)
    )
  }
  more <- bapp_ws_add_example(ws, "pbmc_seurat")
  expect_length(more$added, 0L)
  expect_match(more$refused, "at most")
  expect_length(ws$recipe$datasets, BAPP_DEMO_MAX_DATASETS)
})

test_that("an edit that changes what a data set reads, or names a place of the server, is refused", {
  ws <- demo_ws()
  bapp_ws_add_example(ws, "pbmc_seurat")
  version <- ws$version
  outside <- withr::local_tempdir()
  file <- bapp_test_file(outside)
  refused <- list(
    list(
      c("datasets", "d01", "source"),
      list(
        kind = "file",
        path = file,
        format = "seurat_rds",
        identity = eng_identity(file)
      )
    ),
    list(c("datasets", "d01", "source"), list(kind = "example", id = "../x")),
    list(c("datasets", "d01", "source", "id"), "visium_breast_cancer_2"),
    list(c("datasets", "d01", "source", "path"), file),
    list(c("output", "dir"), outside),
    list(
      c("datasets", "d01", "attachments", "tables"),
      list(list(file = list(path = file, identity = eng_identity(file))))
    ),
    list(
      c("datasets", "d01", "spatial"),
      list(
        images = list(list(
          file = list(path = file, identity = eng_identity(file))
        ))
      )
    ),
    list(
      c("datasets", "d02"),
      list(
        id = "d02",
        name = "x",
        source = list(
          kind = "file",
          path = file,
          format = "h5ad",
          identity = eng_identity(file)
        )
      )
    )
  )
  for (r in refused) {
    reply <- edit_reply(ws, r[[1L]], r[[2L]])
    expect_false(reply$ok, info = paste(r[[1L]], collapse = "/"))
  }
  expect_equal(ws$version, version)
  expect_length(ws$recipe$datasets, 1L)
  expect_null(ws$recipe$output$dir)
  # what a visitor is meant to choose is let through
  expect_true(edit_reply(ws, c("datasets", "d01", "name"), "My PBMC")$ok)
  expect_true(edit_reply(ws, c("output", "name"), "mine")$ok)
  expect_true(edit_reply(ws, c("output", "welcome"), "hello")$ok)
  expect_equal(ws$recipe$datasets[[1L]]$name, "My PBMC")
})

test_that("the recipe the page is sent names no folder of the server", {
  ws <- demo_ws()
  bapp_ws_add_example(ws, "pbmc_seurat")
  state <- bapp_ws_state(ws)
  expect_false(grepl(ws$scratch, state$recipe, fixed = TRUE))
  expect_false(grepl(
    dirname(ws$scratch),
    jsonlite::toJSON(state),
    fixed = TRUE
  ))
  expect_null(state$project)
  expect_equal(
    vapply(state$examples, function(e) e$id, ""),
    vapply(eng_examples(), function(e) e$id, "")
  )
  expect_null(state$demo$closed)
})

# -- where a visitor writes: the path check ----------------------------------------------------

test_that("a path is inside the folder of a visitor or it is refused: traversal, absolute paths, control characters", {
  root <- withr::local_tempdir()
  dir.create(file.path(root, "out"))
  here <- normalizePath(root, winslash = "/")
  ok <- bapp_confine(root, "out/app")
  expect_equal(ok, paste0(here, "/out/app"))
  expect_equal(bapp_confine(root, "out"), paste0(here, "/out"))
  expect_equal(bapp_confine(root, "./out//app/"), paste0(here, "/out/app"))
  # an absolute path that is inside is the same path
  expect_equal(bapp_confine(root, paste0(here, "/out/app")), ok)
  expect_equal(bapp_confine(root, here), here)
  bad <- c(
    "..",
    "../x",
    "out/../../x",
    "out/../..",
    "..\\x",
    "out\\..\\..\\x",
    "out/..",
    "a/b/../../..",
    # a way out that comes back in is refused as well
    paste0("../", basename(root), "/out"),
    "/etc/passwd",
    "/",
    "C:/Windows/win.ini",
    "C:\\Windows",
    "\\\\server\\share\\x",
    "//server/share/x",
    "~/x",
    paste0(dirname(here), "/other"),
    paste0(here, "-sibling/x"),
    "out/a\nb",
    "out/a\001b",
    "",
    NA_character_
  )
  for (path in bad) {
    expect_error(
      bapp_confine(root, path),
      class = "bapp_refused",
      info = deparse(path)
    )
  }
  expect_error(bapp_confine(root, c("a", "b")), class = "bapp_refused")
  expect_error(bapp_confine(root, NULL), class = "bapp_refused")
  expect_error(bapp_confine(file.path(root, "nope"), "x"), "does not exist")
})

test_that("a path through a link is refused, a link that leads out and a link that stays inside alike", {
  root <- withr::local_tempdir()
  outside <- withr::local_tempdir()
  writeLines("secret", file.path(outside, "secret.txt"))
  dir.create(file.path(root, "real"))
  made <- suppressWarnings(file.symlink(outside, file.path(root, "out_link")))
  skip_if_not(isTRUE(made), "links cannot be made here")
  suppressWarnings(file.symlink(
    file.path(root, "real"),
    file.path(root, "in_link")
  ))
  suppressWarnings(file.symlink(
    file.path(outside, "secret.txt"),
    file.path(root, "file_link")
  ))
  for (path in c(
    "out_link",
    "out_link/secret.txt",
    "out_link/new/file",
    "in_link",
    "in_link/x",
    "file_link"
  )) {
    expect_error(
      bapp_confine(root, path),
      class = "bapp_refused",
      info = path
    )
  }
  # the same by its absolute path
  here <- normalizePath(root, winslash = "/")
  expect_error(
    bapp_confine(root, paste0(here, "/out_link/secret.txt")),
    class = "bapp_refused"
  )
  # a path that does not pass a link is fine
  expect_equal(basename(bapp_confine(root, "real/x")), "x")
  # a folder that is itself a link is not a place to keep files
  linked <- file.path(withr::local_tempdir(), "linked")
  suppressWarnings(file.symlink(root, linked))
  expect_error(bapp_confine(linked, "x"), class = "bapp_refused")
})

test_that("the folder of a visitor is private, inside the run's, and gone when the session ends", {
  root <- withr::local_tempdir()
  a <- bapp_demo_session_dir(root)
  b <- bapp_demo_session_dir(root)
  expect_false(identical(a, b))
  expect_equal(dirname(a), normalizePath(root, winslash = "/"))
  if (.Platform$OS.type != "windows") {
    expect_equal(as.character(file.info(a)$mode), "700")
  }
  bapp_scratch_remove(a)
  expect_false(dir.exists(a))
  expect_true(dir.exists(b))
})

test_that("the folder of the result is the visitor's, and the recipe says nothing of it", {
  ws <- demo_ws()
  bapp_ws_add_example(ws, "pbmc_seurat")
  recipe <- bapp_build_recipe(ws)
  expect_equal(recipe$output$dir, file.path(ws$scratch, "out"))
  expect_null(ws$recipe$output$dir)
  expect_true(bapp_confine_under(recipe$output$dir, ws$scratch))
  # the name of the result becomes a file name: a way out of the folder is
  # not one then, and what is left is inside the folder
  dir.create(recipe$output$dir)
  for (name in c(
    "../../escape",
    "..\\..\\escape",
    "/tmp/escape",
    "C:/escape",
    "a/b",
    "..",
    "."
  )) {
    expect_true(edit_reply(ws, c("output", "name"), name)$ok, info = name)
    safe <- eng_safe_name(name)
    # a name that is nothing but dots is no name: the build refuses it
    if (nzchar(safe)) {
      expect_true(
        bapp_confine_under(
          bapp_confine(recipe$output$dir, safe),
          normalizePath(recipe$output$dir, winslash = "/")
        ),
        info = name
      )
    }
  }
})

# -- the download: D5, D6 ------------------------------------------------------------------

test_that("the download is the zip of the visitor's own result; a request for another path is not a thing it takes", {
  skip_if_not_installed("zip")
  ws <- demo_ws()
  out <- bapp_demo_out(ws)
  app <- file.path(out, "mine")
  dir.create(file.path(app, "datasets"), recursive = TRUE)
  writeLines("hello", file.path(app, "app.R"))
  writeLines("{}", file.path(app, "config.json"))
  handler <- bapp_demo_download_handler(ws)
  get <- list(
    REQUEST_METHOD = "GET",
    QUERY_STRING = "path=../../../../etc/passwd"
  )
  # nothing has been built
  expect_equal(handler(NULL, get)$status, 404L)
  ws$build <- list(
    phase = "done",
    result = list(path = app, kind = "app", datasets = 1L)
  )
  expect_equal(bapp_demo_zip_name(ws), "mine.zip")
  expect_equal(handler(NULL, list(REQUEST_METHOD = "POST"))$status, 405L)
  answer <- handler(NULL, get)
  expect_equal(answer$status, 200L)
  expect_equal(answer$content_type, "application/zip")
  expect_match(
    answer$headers[["Content-Disposition"]],
    "attachment; filename=\"mine.zip\""
  )
  zipfile <- answer$content$file
  expect_true(bapp_confine_under(
    zipfile,
    normalizePath(ws$scratch, winslash = "/")
  ))
  listed <- zip::zip_list(zipfile)$filename
  expect_true("mine/app.R" %in% listed)
  expect_true("mine/config.json" %in% listed)
  expect_false(any(grepl("passwd", listed)))
  # a result that is not in the visitor's folder is not sent
  other <- withr::local_tempdir()
  ws$build$result$path <- other
  expect_equal(handler(NULL, get)$status, 500L)
  # the page is given the name and the address only when there is a result
  ws$downloads[["page1"]] <- "session/x/dataobj/bld_download"
  ws$build$result$path <- app
  expect_equal(
    bapp_demo_download_info(ws, "page1"),
    list(url = "session/x/dataobj/bld_download", name = "mine.zip")
  )
  expect_null(bapp_demo_download_info(ws, "page2"))
  ws$build$phase <- "running"
  expect_null(bapp_demo_download_info(ws, "page1"))
})

test_that("only the newest build is kept", {
  ws <- demo_ws()
  for (name in c("out", "zip")) {
    dir.create(file.path(ws$scratch, name, "old"), recursive = TRUE)
    writeLines("x", file.path(ws$scratch, name, "old", "f"))
  }
  bapp_demo_clear(ws)
  expect_false(dir.exists(file.path(ws$scratch, "out")))
  expect_false(dir.exists(file.path(ws$scratch, "zip")))
  expect_true(dir.exists(ws$scratch))
})

# -- a build, start to finish ---------------------------------------------------------------------

test_that("a visitor builds an example: everything written is inside the visitor's folder, the result is checked in full, and the page is told no path", {
  skip_if_not_installed("mirai")
  skip_if_not_installed("Seurat")
  skip_if_not_installed("zip")
  root <- withr::local_tempdir()
  run <- bapp_scratch_create(root)
  session <- bapp_demo_session_dir(run)
  watched <- list.files(
    dirname(run),
    recursive = TRUE,
    all.files = TRUE,
    include.dirs = TRUE
  )
  limits <- demo_limits()
  ws <- bapp_workspace(
    NULL,
    scratch = session,
    queue = list(
      workers = 2L,
      init = bapp_test_init(),
      estimate = function(task, cache) 0
    ),
    demo = bapp_demo_new(limits)
  )
  withr::defer(bapp_ws_close(ws))
  # a name that tries to leave the folder
  expect_true(edit_reply(ws, c("output", "name"), "../../escape")$ok)
  expect_true(bapp_ws_add_example(ws, "pbmc_seurat")$added == "d01")
  state <- bapp_test_settle(ws, function(state) {
    bapp_test_statuses(state)[["d01"]] %in% c("ready", "failed")
  })
  expect_equal(bapp_test_statuses(state)[["d01"]], "ready")
  # no folder is asked for
  withr::local_options(
    cerebro.builder.picker = function(kind) stop("a dialog was opened"),
    cerebro.builder.launcher = function(dir, port, log) {
      stop("an app was started")
    }
  )
  expect_true(bapp_action_build(ws, list(), "page1")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 300
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  expect_null(ws$app)
  # the page is told the name of the result, not where it is
  expect_false(grepl(session, jsonlite::toJSON(state$build), fixed = TRUE))
  expect_null(state$build$result$url)
  built <- ws$build$result$path
  expect_true(bapp_confine_under(built, normalizePath(session, winslash = "/")))
  expect_true(file.exists(file.path(built, "app.R")))
  # nothing was made outside the visitor's folder, in this run's or beside it
  after <- list.files(
    dirname(run),
    recursive = TRUE,
    all.files = TRUE,
    include.dirs = TRUE
  )
  made <- setdiff(after, watched)
  inside <- paste0(basename(run), "/", basename(session))
  expect_true(
    all(startsWith(made, inside) | made == basename(run)),
    info = paste(
      utils::head(made[!startsWith(made, inside)], 5L),
      collapse = ", "
    )
  )
  expect_false(file.exists(file.path(dirname(run), "escape")))
  expect_false(file.exists(file.path(dirname(dirname(run)), "escape")))
  # the whole result passes the check at the `full` level
  for (d in list.files(file.path(built, "datasets"), full.names = TRUE)) {
    expect_true(validateCerebro(d, level = "full")$ok)
  }
  # a second build replaces the first: one result is kept
  expect_true(bapp_action_build(ws, list(), "page1")$ok)
  state <- bapp_test_settle(
    ws,
    function(state) state$build$phase %in% c("done", "failed"),
    timeout = 300
  )
  expect_equal(state$build$phase, "done", info = state$build$error)
  # (the name of the result starts with a dot here: show it)
  expect_equal(
    length(list.files(
      file.path(session, "out"),
      all.files = TRUE,
      no.. = TRUE
    )),
    1L
  )
  # and the session's end removes it all
  bapp_ws_close(ws)
  bapp_scratch_remove(session)
  expect_false(dir.exists(session))
})

test_that("each visitor gets a seat and a folder of their own; a visitor with no seat or no key is closed out; leaving gives both back", {
  key <- bapp_access_key()
  root <- withr::local_tempdir()
  limits <- bapp_demo_limits(max_sessions = 1, idle_minutes = 5)
  seats <- bapp_demo_seats()
  demo <- list(root = root, limits = limits, seats = seats)
  with_key <- function(server) {
    function(input, output, session) {
      session$clientData <- list(url_search = paste0("?access_key=", key))
      server(input, output, session)
    }
  }
  server <- bapp_demo_server(key, demo)

  # no key: no seat, no folder
  shiny::testServer(server, {
    expect_true(session$isClosed())
  })
  expect_equal(seats$count, 0L)
  expect_length(list.files(root), 0L)

  # every seat taken: the visitor is closed out, and has no folder
  taken <- bapp_demo_enter(seats, limits)
  shiny::testServer(with_key(server), {
    expect_true(session$isClosed())
  })
  expect_equal(seats$count, 1L)
  expect_length(list.files(root), 0L)
  taken()

  # a seat: one folder, and both are given back when the session ends
  shiny::testServer(with_key(server), {
    expect_false(session$isClosed())
    expect_equal(seats$count, 1L)
    expect_length(list.files(root), 1L)
  })
  expect_equal(seats$count, 0L)
  expect_length(list.files(root), 0L)
})
