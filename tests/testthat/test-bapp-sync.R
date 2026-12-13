# B-02: the recipe is kept on the server; the page's changes are applied with
# eng_recipe_edit(), the problems are worked out again after each, and a page
# that opens later gets the same state.

two_files <- function(envir = parent.frame()) {
  dir <- withr::local_tempdir(.local_envir = envir)
  c(
    PBMC = bapp_test_file(dir, "a.rds"),
    Brain = bapp_test_file(dir, "b.rds")
  )
}

test_that("a workspace with no data set says there is nothing to build", {
  ws <- bapp_workspace()
  state <- bapp_ws_state(ws)
  expect_equal(state$version, 0L)
  expect_equal(state$datasets, list())
  expect_equal(vapply(state$issues, function(i) i$code, ""), "BI-S09")
  expect_false(state$build$enabled)
  expect_equal(state$build$blocking, 1L)
  expect_equal(state$recipe, eng_recipe_json(ws$recipe))
})

test_that("a series of edits gives the recipe that eng_recipe_edit gives", {
  recipe <- bapp_test_recipe(two_files())
  ws <- bapp_workspace(recipe)
  edits <- list(
    list(c("datasets", "d01", "name"), "PBMC 3k"),
    list(
      c("datasets", "d01", "meta", "groups"),
      list("seurat_clusters", "sample")
    ),
    list(c("datasets", "d02", "organism"), "mm"),
    list(c("output", "kind"), "datasets"),
    list(c("output", "name"), "out"),
    list(c("datasets", "d01", "meta", "main_group"), "sample"),
    list(c("datasets", "d01", "meta", "colors", "sample", "A"), "#00FF00"),
    list(c("datasets", "d02", "organism"), NULL),
    list(c("datasets", "d02"), NULL)
  )
  expected <- recipe
  for (e in edits) {
    expected <- eng_recipe_edit(expected, e[[1L]], e[[2L]])
  }
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    for (i in seq_along(edits)) {
      e <- edits[[i]]
      session$setInputs(
        bld_edit = if (is.null(e[[2L]])) {
          bapp_test_remove(e[[1L]], rid = i)
        } else {
          bapp_test_edit(e[[1L]], e[[2L]], rid = i)
        }
      )
    }
    sent <- bapp_test_sent(log)
    expect_length(sent, length(edits))
    expect_equal(vapply(sent, function(m) m$version, 0L), seq_along(edits))
    expect_true(all(vapply(sent, function(m) m$reply$ok, NA)))
    expect_equal(
      vapply(sent, function(m) m$reply$rid, 0),
      as.numeric(seq_along(edits))
    )
    # every message carries the recipe as it is after that edit
    expect_equal(sent[[length(sent)]]$recipe, eng_recipe_json(expected))
  })
  expect_identical(ws$recipe, expected)
  expect_equal(ws$version, length(edits))
})

# the tasks of two data sets whose values are written (the build is offered
# only then, spec 6.11)
two_written <- function() {
  rows <- bapp_tasks_empty()
  for (d in c("d01", "d02")) {
    rows[nrow(rows) + 1L, ] <- list(
      paste(d, "ingest"),
      paste(d, "ingest"),
      "ingest",
      d,
      "done",
      NA_real_,
      NA_real_,
      NA_character_,
      FALSE,
      ""
    )
  }
  rows
}

test_that("each edit works the problems out again and sends them", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()), tasks = two_written)
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    # a name that is only blanks: the recipe allows it, the problems do not
    session$setInputs(
      bld_edit = bapp_test_edit(c("datasets", "d02", "name"), "  ", rid = 1L)
    )
    first <- bapp_test_sent(log)[[1L]]
    codes <- vapply(first$issues, function(i) i$code, "")
    expect_true("BI-S08" %in% codes)
    expect_equal(first$issues[[match("BI-S08", codes)]]$dataset, "d02")
    expect_false(first$build$enabled)
    session$setInputs(
      bld_edit = bapp_test_edit(c("datasets", "d02", "name"), "Brain", rid = 2L)
    )
    second <- bapp_test_sent(log)[[2L]]
    expect_false("BI-S08" %in% vapply(second$issues, function(i) i$code, ""))
    expect_true(second$build$enabled)
  })
})

test_that("an edit the recipe does not allow is refused and changes nothing", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  before <- ws$recipe
  heard <- list()
  bapp_ws_listen(ws, function(type, message) {
    heard[[length(heard) + 1L]] <<- message
  })
  refused <- c(
    bapp_test_edit("recipe", 2L),
    bapp_test_edit(c("datasets", "d01", "organism"), "cat"),
    bapp_test_edit(c("datasets", "d01", "nope"), 1L),
    bapp_test_edit(c("datasets", "d99", "name"), "x"),
    bapp_test_edit(c("datasets", "d01", "name"), "brain "),
    bapp_test_edit(c("output", "initial_dataset"), "d77"),
    bapp_test_edit(c("output", "port"), 70000L),
    bapp_test_edit(c("output", "kind"), "tables"),
    bapp_test_edit("datasets", list()),
    '{"rid": 9, "path": [], "value": 1}',
    '{"rid": 9, "path": [1, 2], "value": 1}',
    '{"rid": 9, "path": ["name"]}',
    "not json",
    "[1, 2]",
    "{}",
    "null"
  )
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    for (text in refused) {
      session$setInputs(bld_edit = text)
    }
    sent <- bapp_test_sent(log)
    # the page that asked is told, every time, and told no
    expect_length(sent, length(refused))
    for (m in sent) {
      expect_false(m$reply$ok)
      expect_true(nzchar(m$reply$error))
      expect_equal(m$version, 0L)
    }
  })
  expect_identical(ws$recipe, before)
  expect_equal(ws$version, 0L)
  # a refusal is for the page that sent it alone
  expect_length(heard, 0L)
})

test_that("an edit that changes nothing does not count as a change", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(
      bld_edit = bapp_test_edit(c("datasets", "d01", "name"), "PBMC", rid = 1L)
    )
    sent <- bapp_test_sent(log)
    expect_true(sent[[1L]]$reply$ok)
    expect_equal(sent[[1L]]$version, 0L)
  })
})

test_that("a page that is reloaded gets the state the server holds", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  shiny::testServer(bapp_test_server(ws), {
    session$setInputs(
      bld_edit = bapp_test_edit(
        c("datasets", "d01", "name"),
        "Renamed",
        rid = 1L
      )
    )
    session$setInputs(
      bld_edit = bapp_test_edit(c("output", "name"), "mine", rid = 2L)
    )
  })
  expected <- bapp_ws_state(ws)
  expect_equal(expected$version, 2L)
  # the first page is gone; a new one asks
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(bld_action = bapp_test_action("sync", rid = 5L))
    sent <- bapp_test_sent(log)
    expect_length(sent, 1L)
    reply <- sent[[1L]]$reply
    expect_true(reply$ok)
    expect_equal(reply$rid, 5)
    sent[[1L]]$reply <- NULL
    expect_equal(sent[[1L]], expected)
    expect_equal(sent[[1L]]$datasets[[1L]]$name, "Renamed")
    expect_length(bapp_test_sent(log, "bld_jobs"), 1L)
  })
})

test_that("every page hears of a change, and only the one that made it hears the reply", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  other <- list()
  bapp_ws_listen(ws, function(type, message) {
    other[[length(other) + 1L]] <<- message
  })
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(
      bld_edit = bapp_test_edit(c("output", "name"), "shared", rid = 1L)
    )
    mine <- bapp_test_sent(log)[[1L]]
    expect_true(mine$reply$ok)
  })
  expect_length(other, 1L)
  expect_null(other[[1L]]$reply)
  expect_equal(other[[1L]]$version, 1L)
  expect_match(other[[1L]]$recipe, "\"name\": \"shared\"")
})

test_that("a session that ends stops listening", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  shiny::testServer(bapp_test_server(ws), {
    expect_length(ls(ws$listeners), 1L)
  })
  # testServer closes the session when it is done
  expect_length(ls(ws$listeners), 0L)
})

test_that("an action that does not exist is refused", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(bld_action = bapp_test_action("explode", rid = 3L))
    session$setInputs(bld_action = "nonsense")
    session$setInputs(bld_action = '{"rid": 4}')
    sent <- bapp_test_sent(log)
    expect_length(sent, 3L)
    for (m in sent) {
      expect_false(m$reply$ok)
    }
    expect_match(sent[[1L]]$reply$error, "explode")
  })
  expect_equal(ws$version, 0L)
})

test_that("the source files are looked at again on request", {
  dir <- withr::local_tempdir()
  a <- bapp_test_file(dir, "a.rds")
  ws <- bapp_workspace(bapp_test_recipe(c(PBMC = a)))
  status <- function(state) state$datasets[[1L]]$status
  expect_equal(bapp_ws_state(ws)$issues, list())
  file.remove(a)
  # nothing is looked at until something asks
  expect_equal(bapp_ws_state(ws)$issues, list())
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(
      bld_action = bapp_test_action("recheck_sources", rid = 1L)
    )
    state <- bapp_test_sent(log)[[1L]]
    expect_equal(vapply(state$issues, function(i) i$code, ""), "BI-S02")
    expect_equal(status(state), "blocked")
    expect_false(state$build$enabled)
  })
})

test_that("a data set whose source is edited is looked at again at once", {
  dir <- withr::local_tempdir()
  a <- bapp_test_file(dir, "a.rds")
  b <- bapp_test_file(dir, "b.rds")
  ws <- bapp_workspace(bapp_test_recipe(c(PBMC = a)))
  moved <- bapp_test_dataset("d01", "PBMC", b)$source
  moved$path <- file.path(dir, "gone.rds")
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(
      bld_edit = bapp_test_edit(c("datasets", "d01", "source"), moved, rid = 1L)
    )
    state <- bapp_test_sent(log)[[1L]]
    expect_true(state$reply$ok)
    expect_equal(vapply(state$issues, function(i) i$code, ""), "BI-S02")
    expect_equal(state$datasets[[1L]]$status, "blocked")
  })
})

test_that("a data set that was read and is gone has been moved", {
  dir <- withr::local_tempdir()
  a <- bapp_test_file(dir, "a.rds")
  recipe <- bapp_test_recipe(c(PBMC = a))
  file.remove(a)
  ws <- bapp_workspace(recipe, read_before = "d01")
  state <- bapp_ws_state(ws)
  expect_equal(vapply(state$issues, function(i) i$code, ""), "BI-S07")
  expect_equal(state$datasets[[1L]]$status, "relink")
})

test_that("acknowledging a warning is an edit of the recipe", {
  dir <- withr::local_tempdir()
  a <- bapp_test_file(dir, "a.rds")
  recipe <- bapp_test_recipe(c(PBMC = a))
  # the file was changed after the recipe was made
  writeBin(as.raw(1:40), a)
  tasks <- function() {
    t <- bapp_tasks_empty()
    t[1:2, ] <- NA
    t$dataset <- "d01"
    t$step <- c("ingest", "expression")
    t$state <- "done"
    t$error <- ""
    t
  }
  ws <- bapp_workspace(recipe, tasks = tasks)
  state <- bapp_ws_state(ws)
  expect_equal(vapply(state$issues, function(i) i$code, ""), "BI-S06")
  expect_false(state$issues[[1L]]$acknowledged)
  expect_equal(state$datasets[[1L]]$status, "changed")
  expect_equal(state$build$warnings, 1L)
  expect_true(state$build$enabled)
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(
      bld_edit = bapp_test_edit(
        c("datasets", "d01", "acknowledged"),
        list(list(code = "BI-S06", fact = state$issues[[1L]]$fact)),
        rid = 1L
      )
    )
    after <- bapp_test_sent(log)[[1L]]
    expect_true(after$issues[[1L]]$acknowledged)
    expect_equal(after$build$warnings, 0L)
    expect_equal(after$datasets[[1L]]$status, "ready")
  })
})

test_that("a workspace starts from a recipe file", {
  dir <- withr::local_tempdir()
  recipe <- bapp_test_recipe(c(PBMC = bapp_test_file(dir, "a.rds")))
  file <- file.path(dir, "recipe.json")
  eng_recipe_write(recipe, file)
  expect_equal(bapp_workspace(file)$recipe, recipe)
  expect_error(bapp_workspace(list(recipe = 2L)))
})

# FP-08: the connection settings of the app, and the report of a build

test_that("host, port and the upload limit are edits of the output", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  set <- function(key, value, rid = 1L) {
    bapp_ws_edit(ws, bapp_test_edit(c("output", key), value, rid))
  }
  expect_true(set("host", "0.0.0.0")$ok)
  expect_equal(ws$recipe$output$host, "0.0.0.0")
  expect_true(set("port", 8123L)$ok)
  expect_equal(ws$recipe$output$port, 8123L)
  expect_true(set("max_upload_mb", 500L)$ok)
  expect_equal(ws$recipe$output$max_upload_mb, 500L)
  # the name of this machine is its address (the server binds addresses only)
  expect_true(set("host", " Localhost ")$ok)
  expect_equal(ws$recipe$output$host, "127.0.0.1")
  # a port that is not one, or an upload limit of nothing, is refused
  version <- ws$version
  expect_false(set("port", 70000L)$ok)
  expect_false(set("port", 0L)$ok)
  expect_false(set("max_upload_mb", 0L)$ok)
  expect_equal(ws$version, version)
  # emptied boxes remove the keys: the app's defaults apply again (the recipe
  # keeps its `output`, so one key stays)
  expect_true(set("name", "kept")$ok)
  for (key in c("host", "port", "max_upload_mb")) {
    removed <- bapp_ws_edit(ws, bapp_test_remove(c("output", key)))
    expect_true(removed$ok, info = removed$error)
    expect_null(ws$recipe$output[[key]])
  }
})

test_that("the report is asked for by an action, and comes back as the text of the answer", {
  ws <- bapp_workspace(bapp_test_recipe(two_files()))
  none <- bapp_ws_action(ws, bapp_test_action("report"), "page1")
  expect_false(none$reply$ok)
  expect_match(none$reply$error, "nothing has been built")
  expect_null(none$reply$text)
  ws$build <- list(
    phase = "done",
    error = NULL,
    result = list(path = "x", kind = "app", datasets = 2L),
    report = "{\"schema_version\": 1}\n"
  )
  got <- bapp_ws_action(ws, bapp_test_action("report"), "page1")
  expect_true(got$reply$ok)
  expect_equal(got$reply$text, "{\"schema_version\": 1}\n")
  # it goes to the page that asked, and the state the others get is the same as before
  expect_equal(got$scope, "origin")
  sent <- bapp_ws_state(ws)
  expect_null(sent$build$report)
  expect_false(grepl(
    "schema_version",
    jsonlite::toJSON(sent, auto_unbox = TRUE)
  ))
  # and through a session
  shiny::testServer(bapp_test_server(ws), {
    log <- bapp_test_log(session)
    session$setInputs(bld_action = bapp_test_action("report", rid = 5L))
    reply <- bapp_test_sent(log)[[1L]]$reply
    expect_equal(reply$rid, 5L)
    expect_equal(reply$text, "{\"schema_version\": 1}\n")
  })
})
