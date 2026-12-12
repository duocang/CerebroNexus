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
