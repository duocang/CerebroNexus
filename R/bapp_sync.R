# The recipe of the Builder, kept in step with the page (spec 6.12). The server
# holds the one authoritative copy: the page sends each change as a message
# (`bld_edit`) or asks for an action (`bld_action`), the server applies it
# with `eng_recipe_edit()`, works out the problems again, and tells every page
# the new state (`bld_state`). A change the recipe does not allow is refused and
# changes nothing. This is the only file of the Builder that sends messages.
#
# The workspace is one per Builder process, not one per session: a page that is
# reloaded, or a second one, gets the same recipe from it.
#
# Messages from the page are JSON text in one input each, so that nothing is
# decided by how Shiny turns arrays and `null` into R values:
#   bld_edit    {"rid": 3, "path": ["datasets", "d01", "name"], "value": "PBMC"}
#               `value: null` removes the key (the default applies again).
#   bld_action  {"rid": 4, "action": "sync"}, with the keys the action takes.

#' The workspace of a Builder run
#'
#' @param recipe `NULL` for an empty one, a recipe (a list), or the path of a
#'   recipe file.
#' @param scratch The folder of the run.
#' @param tasks `function()` that gives the tasks of the queue as
#'   `eng_jobs_status()` does; none until the queue is connected (B-05).
#' @param read_before The ids of data sets that were read once, so a source
#'   that is gone has been moved.
#' @noRd
bapp_workspace <- function(
  recipe = NULL,
  scratch = NULL,
  tasks = NULL,
  read_before = character(),
  name = "CerebroNexus"
) {
  recipe <- if (is.null(recipe)) {
    eng_recipe_empty(name)
  } else if (is.character(recipe)) {
    eng_recipe_read(recipe)
  } else {
    recipe <- eng_recipe_canon(recipe)
    eng_recipe_stop_on_problems(recipe)
    recipe
  }
  ws <- new.env(parent = emptyenv())
  ws$recipe <- recipe
  ws$version <- 0L
  ws$scratch <- scratch
  ws$tasks <- tasks %||% bapp_tasks_empty
  ws$read_before <- read_before
  ws$source_state <- list()
  ws$running <- FALSE
  ws$listeners <- new.env(parent = emptyenv())
  ws$listener_count <- 0L
  ws$actions <- list(
    sync = bapp_action_sync,
    recheck_sources = bapp_action_recheck_sources
  )
  bapp_ws_sources(ws)
  ws
}

# -- the state ------------------------------------------------------------------------

bapp_sources_of <- function(recipe) {
  sets <- recipe$datasets
  stats::setNames(
    lapply(sets, function(d) d$source),
    vapply(sets, function(d) d$id, "")
  )
}

# What the file system says about the source of each data set (not the
# content: that is the queue's). A source is looked at when its data set is new
# or its source was edited, and again on `recheck_sources`.
bapp_ws_sources <- function(ws, before = list(), all = FALSE) {
  now <- bapp_sources_of(ws$recipe)
  for (id in names(now)) {
    fresh <- all ||
      is.null(ws$source_state[[id]]) ||
      !identical(before[[id]], now[[id]])
    if (fresh) {
      ws$source_state[[id]] <- eng_source_state(
        now[[id]],
        read_before = id %in% ws$read_before
      )
    }
  }
  ws$source_state <- ws$source_state[intersect(
    names(ws$source_state),
    names(now)
  )]
  invisible(ws)
}

# What is known of each data set: for now its source, from the file system.
bapp_ws_staged <- function(ws) {
  lapply(ws$source_state, function(state) list(source = state))
}

bapp_ws_issues <- function(ws) {
  eng_issues(ws$recipe, bapp_ws_staged(ws))
}

#' The state of the workspace as the `bld_state` message
#' @noRd
bapp_ws_state <- function(ws) {
  bapp_state_message(
    ws$recipe,
    ws$version,
    bapp_ws_issues(ws),
    ws$tasks(),
    ws$running
  )
}

# -- the pages ---------------------------------------------------------------------------

# A page that listens: `send(type, message)` reaches it. Returns its id.
bapp_ws_listen <- function(ws, send) {
  ws$listener_count <- ws$listener_count + 1L
  id <- sprintf("page%d", ws$listener_count)
  ws$listeners[[id]] <- send
  id
}

bapp_ws_unlisten <- function(ws, id) {
  if (exists(id, envir = ws$listeners, inherits = FALSE)) {
    rm(list = id, envir = ws$listeners)
  }
  invisible(NULL)
}

#' Tell the pages the state
#'
#' @param to The page that asked, and `reply` what it is told about its
#'   request; the others get the state alone.
#' @param scope `"all"` for every page, `"origin"` for `to` only (a request that
#'   changed nothing).
#' @noRd
bapp_ws_publish <- function(ws, to = NULL, reply = NULL, scope = "all") {
  state <- bapp_ws_state(ws)
  ids <- if (identical(scope, "origin")) {
    intersect(to, ls(ws$listeners))
  } else {
    ls(ws$listeners)
  }
  for (id in ids) {
    payload <- state
    if (identical(id, to) && !is.null(reply)) {
      payload$reply <- reply
    }
    ws$listeners[[id]]("bld_state", payload)
  }
  invisible(NULL)
}

#' Tell a page the tasks of the queue (the page keeps none of its own)
#' @noRd
bapp_ws_publish_jobs <- function(ws, to = NULL) {
  payload <- bapp_jobs_message(ws$tasks())
  ids <- if (is.null(to)) ls(ws$listeners) else intersect(to, ls(ws$listeners))
  for (id in ids) {
    ws$listeners[[id]]("bld_jobs", payload)
  }
  invisible(NULL)
}

# -- what the page sends ------------------------------------------------------------------

# The message as a list, or why it is not one.
bapp_parse_message <- function(text) {
  refuse <- function(why) list(ok = FALSE, rid = NULL, error = why)
  if (!is.character(text) || length(text) != 1L || is.na(text)) {
    return(refuse("the message is not text"))
  }
  parsed <- tryCatch(
    jsonlite::fromJSON(text, simplifyVector = FALSE),
    error = function(e) NULL
  )
  if (!is.list(parsed) || is.null(names(parsed))) {
    return(refuse("the message is not a JSON object"))
  }
  rid <- parsed$rid
  if (!is.numeric(rid) || length(rid) != 1L || is.na(rid)) {
    rid <- NULL
  }
  list(ok = TRUE, rid = rid, message = parsed)
}

bapp_reply <- function(rid, ok, error = NULL) {
  list(rid = rid, ok = ok, error = error)
}

# The path of an edit: a list of non-empty texts, as a character vector.
bapp_edit_path <- function(path) {
  one <- function(p) {
    is.character(p) && length(p) == 1L && !is.na(p) && nzchar(p)
  }
  if (!is.list(path) || !length(path) || !all(vapply(path, one, NA))) {
    return(NULL)
  }
  vapply(path, identity, "")
}

#' Apply one edit
#'
#' The recipe changes only when `eng_recipe_edit()` accepts the edit; whatever
#' goes wrong, the recipe and the version stay as they were.
#' @return `list(rid, ok, error)`; the page is not told here.
#' @noRd
bapp_ws_edit <- function(ws, text) {
  parsed <- bapp_parse_message(text)
  if (!parsed$ok) {
    return(bapp_reply(NULL, FALSE, parsed$error))
  }
  message <- parsed$message
  rid <- parsed$rid
  path <- bapp_edit_path(message$path)
  if (is.null(path)) {
    return(bapp_reply(
      rid,
      FALSE,
      "the path of an edit is a list of keys (texts)"
    ))
  }
  if (!"value" %in% names(message)) {
    return(bapp_reply(rid, FALSE, "the edit has no value (null removes a key)"))
  }
  edited <- tryCatch(
    eng_recipe_edit(ws$recipe, path, message$value),
    error = function(e) e
  )
  if (inherits(edited, "error")) {
    return(bapp_reply(rid, FALSE, conditionMessage(edited)))
  }
  if (!identical(edited, ws$recipe)) {
    before <- bapp_sources_of(ws$recipe)
    ws$recipe <- edited
    ws$version <- ws$version + 1L
    bapp_ws_sources(ws, before)
  }
  bapp_reply(rid, TRUE)
}

# Handle `bld_edit` of one page: a change goes to every page, a refusal only
# to the page that sent it.
bapp_ws_handle_edit <- function(ws, text, origin) {
  version <- ws$version
  reply <- bapp_ws_edit(ws, text)
  bapp_ws_publish(
    ws,
    to = origin,
    reply = reply,
    scope = if (reply$ok && ws$version != version) "all" else "origin"
  )
}

#' Do what an action asks
#'
#' Actions are functions in `ws$actions`, by name: `function(ws, message,
#' origin)` returning `list(ok, error, scope)`. The ones that follow in the
#' task list (adding files, building, cancelling) register theirs there.
#' @noRd
bapp_ws_action <- function(ws, text, origin) {
  parsed <- bapp_parse_message(text)
  if (!parsed$ok) {
    return(list(
      reply = bapp_reply(NULL, FALSE, parsed$error),
      scope = "origin"
    ))
  }
  name <- parsed$message$action
  handler <- if (is.character(name) && length(name) == 1L && !is.na(name)) {
    ws$actions[[name]]
  }
  if (is.null(handler)) {
    return(list(
      reply = bapp_reply(
        parsed$rid,
        FALSE,
        sprintf(
          "there is no action %s",
          if (is.character(name)) deparse(name[[1L]]) else "(none)"
        )
      ),
      scope = "origin"
    ))
  }
  done <- tryCatch(
    handler(ws, parsed$message, origin),
    error = function(e) list(ok = FALSE, error = conditionMessage(e))
  )
  list(
    reply = bapp_reply(parsed$rid, isTRUE(done$ok), done$error),
    scope = done$scope %||% "all",
    name = name
  )
}

bapp_ws_handle_action <- function(ws, text, origin) {
  done <- bapp_ws_action(ws, text, origin)
  bapp_ws_publish(ws, to = origin, reply = done$reply, scope = done$scope)
  if (identical(done$name, "sync")) {
    bapp_ws_publish_jobs(ws, to = origin)
  }
  invisible(NULL)
}

# A page that has just opened, or has reconnected, asks for the state.
bapp_action_sync <- function(ws, message, origin) {
  list(ok = TRUE, scope = "origin")
}

# Look at the source files again (one may have been put back, or changed).
bapp_action_recheck_sources <- function(ws, message, origin) {
  bapp_ws_sources(ws, all = TRUE)
  list(ok = TRUE, scope = "all")
}

#' Connect a session to the workspace
#'
#' The page sends `bld_edit` and `bld_action`; the session answers with
#' `bld_state` (and `bld_jobs`). A session that ends stops listening.
#' @noRd
bapp_sync_session <- function(ws, input, session) {
  me <- bapp_ws_listen(ws, function(type, message) {
    session$sendCustomMessage(type, message)
  })
  session$onSessionEnded(function() bapp_ws_unlisten(ws, me))
  shiny::observeEvent(
    input$bld_edit,
    bapp_ws_handle_edit(ws, input$bld_edit, me),
    ignoreNULL = TRUE
  )
  shiny::observeEvent(
    input$bld_action,
    bapp_ws_handle_action(ws, input$bld_action, me),
    ignoreNULL = TRUE
  )
  invisible(me)
}
