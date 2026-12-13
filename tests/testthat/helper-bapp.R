# Recipes and files for the tests of the Builder's Shiny side.

# A file of a few bytes: a source the file system can look at (nothing reads
# its content).
bapp_test_file <- function(dir, name = "a.rds", bytes = 12L) {
  path <- file.path(dir, name)
  writeBin(as.raw(seq_len(bytes) %% 256L), path)
  normalizePath(path, winslash = "/")
}

bapp_test_dataset <- function(id, name, path, format = "seurat_rds") {
  list(
    id = id,
    name = name,
    source = list(
      kind = "file",
      path = path,
      format = format,
      identity = eng_identity(path)
    )
  )
}

# A recipe with a data set for each file given (named by data set name).
bapp_test_recipe <- function(files, output = list()) {
  recipe <- eng_recipe_empty("test")
  recipe$output <- output
  ids <- sprintf("d%02d", seq_along(files))
  for (i in seq_along(files)) {
    recipe <- eng_recipe_edit(
      recipe,
      c("datasets", ids[[i]]),
      bapp_test_dataset(ids[[i]], names(files)[[i]], files[[i]])
    )
  }
  recipe
}

# Record what a session sends from here on; the log is an environment with
# `messages`, a list of `list(type, message)`.
bapp_test_log <- function(session) {
  log <- new.env(parent = emptyenv())
  log$messages <- list()
  session$sendCustomMessage <- function(type, message) {
    log$messages[[length(log$messages) + 1L]] <- list(
      type = type,
      message = message
    )
  }
  log
}

bapp_test_sent <- function(log, type = "bld_state") {
  lapply(
    Filter(function(m) identical(m$type, type), log$messages),
    function(m) m$message
  )
}

bapp_test_edit <- function(path, value, rid = 1L) {
  as.character(jsonlite::toJSON(
    list(rid = rid, path = as.list(path), value = value),
    auto_unbox = TRUE,
    null = "null"
  ))
}

# An edit that removes the key: JSON `"value": null`.
bapp_test_remove <- function(path, rid = 1L) {
  sprintf(
    '{"rid": %d, "path": %s, "value": null}',
    rid,
    as.character(jsonlite::toJSON(as.list(path), auto_unbox = TRUE))
  )
}

bapp_test_action <- function(action, rid = 1L, ...) {
  as.character(jsonlite::toJSON(
    c(list(rid = rid, action = action), list(...)),
    auto_unbox = TRUE
  ))
}

# A session of the sync, without the key check (the mock session's address is
# fixed).
bapp_test_server <- function(ws) {
  function(input, output, session) {
    bapp_sync_session(ws, input, session)
  }
}

# -- a workspace with a queue of workers (B-05 on) -----------------------------

# What a worker runs first: the package from its source, as the tests do.
bapp_test_init <- function() {
  root <- normalizePath(test_path("..", ".."), winslash = "/")
  init <- function() NULL
  body(init) <- bquote(
    suppressMessages(pkgload::load_all(.(root), quiet = TRUE))
  )
  environment(init) <- baseenv()
  init
}

# A workspace with a folder of its own and workers; both go when the test ends.
bapp_test_ws <- function(recipe = NULL, workers = 2L, env = parent.frame()) {
  root <- withr::local_tempdir(.local_envir = env)
  scratch <- bapp_scratch_create(root)
  ws <- bapp_workspace(
    recipe,
    scratch = scratch,
    queue = list(
      workers = workers,
      init = bapp_test_init(),
      estimate = function(task, cache) 0
    )
  )
  withr::defer(bapp_ws_close(ws), envir = env)
  ws
}

# Look at the queue until `done(state)` is true, or give up. Returns the last
# state; `seen` collects what each look showed, for the tests that ask what
# happened on the way.
bapp_test_settle <- function(ws, done, timeout = 180, seen = NULL) {
  start <- Sys.time()
  repeat {
    bapp_ws_tick(ws)
    state <- bapp_ws_state(ws)
    if (!is.null(seen)) {
      seen$log[[length(seen$log) + 1L]] <- list(
        state = state,
        tasks = ws$tasks()
      )
    }
    if (isTRUE(done(state))) {
      return(state)
    }
    if (as.numeric(difftime(Sys.time(), start, units = "secs")) > timeout) {
      return(state)
    }
    Sys.sleep(0.1)
  }
}

bapp_test_statuses <- function(state) {
  stats::setNames(
    vapply(state$datasets, function(d) d$status, ""),
    vapply(state$datasets, function(d) d$id, "")
  )
}

bapp_test_example <- function(name = "pbmc_seurat.rds") {
  normalizePath(
    system.file("extdata", "examples", name, package = "CerebroNexus"),
    winslash = "/"
  )
}
