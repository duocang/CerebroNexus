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
#'   `eng_jobs_status()` does. Without it a workspace that has a `scratch`
#'   folder runs the engine's queue (`bapp_queue.R`); one that is given tasks
#'   shows them and runs nothing (tests, and the pages' fixtures).
#' @param heads Only for fixtures, like `tasks`: what `probe` found of each data
#'   set, as `bapp_ws_heads()` gives it (a list by data set id of
#'   `list(columns, reductions)`), for a workspace that runs no queue.
#' @param facts Only for fixtures, like `tasks`: what the source of each data
#'   set brought and what its attachments came to, by data set id, as
#'   `list(content, attached)` (see `bapp_content_facts()`).
#' @param read_before The ids of data sets that were read once, so a source
#'   that is gone has been moved.
#' @param queue Options of the queue: `workers`, `init`, `tries`, `budget`,
#'   `estimate` (see `eng_jobs_start()`).
#' @param demo `NULL`, or what a public demonstration keeps of a visitor
#'   (`bapp_demo_new()`): the workspace then reads the bundled examples only
#'   and writes only below `scratch` (`bapp_demo.R`).
#' @noRd
bapp_workspace <- function(
  recipe = NULL,
  scratch = NULL,
  tasks = NULL,
  heads = NULL,
  facts = NULL,
  read_before = character(),
  name = "CerebroNexus",
  queue = list(),
  demo = NULL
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
  ws$listeners <- new.env(parent = emptyenv())
  ws$listener_count <- 0L
  # the queue and what it has told us
  ws$engine <- FALSE
  ws$jobs <- NULL
  ws$current <- NULL
  ws$facts <- list()
  ws$heads <- list()
  ws$given_heads <- heads
  ws$given_facts <- facts
  ws$ended <- list()
  ws$plan_nodes <- bapp_plan_nodes(NULL)
  ws$plan <- NULL
  ws$previews <- list()
  ws$preview_jobs <- list()
  ws$preview_dirty <- FALSE
  ws$preview_prefix <- bapp_preview_prefix()
  ws$signature <- NULL
  ws$closed <- FALSE
  ws$ticking <- FALSE
  # what the page is told of the tasks, and when
  ws$clock <- function() as.numeric(Sys.time())
  ws$jobs_interval <- BAPP_JOBS_INTERVAL
  ws$jobs_sent <- NULL
  ws$jobs_sent_at <- -Inf
  # adding data sets
  ws$picks <- list()
  ws$pickers <- list(
    dataset_files = bapp_picked_datasets,
    dataset_folder = bapp_picked_datasets
  )
  ws$uploads <- list()
  ws$tile_urls <- list()
  ws$downloads <- list()
  ws$vet <- NULL
  ws$max_upload_bytes <- getOption("cerebro.builder.max_upload_bytes", Inf)
  ws$actions <- list(
    sync = bapp_action_sync,
    recheck_sources = bapp_action_recheck_sources,
    add_sources = bapp_action_add_sources,
    pick = bapp_action_pick,
    focus = bapp_action_focus,
    cancel = bapp_action_cancel,
    retry = bapp_action_retry,
    build = bapp_action_build,
    add_account = bapp_action_add_account,
    remove_account = bapp_action_remove_account,
    reveal = bapp_action_reveal,
    report = bapp_action_report,
    add_example = bapp_action_add_example,
    activity = bapp_action_activity
  )
  bapp_build_init(ws)
  bapp_attach_init(ws)
  bapp_project_init(ws)
  bapp_pictures_init(ws)
  ws$demo <- NULL
  if (!is.null(demo)) {
    bapp_demo_init(ws, demo)
  }
  if (is.null(tasks) && !is.null(scratch)) {
    bapp_ws_attach_queue(ws, queue)
  }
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
  now <- bapp_sources_of(bapp_engine_recipe(
    ws$recipe,
    bapp_ws_home(ws) %||% ""
  ))
  mine <- bapp_sources_of(ws$recipe)
  for (id in names(now)) {
    fresh <- all ||
      is.null(ws$source_state[[id]]) ||
      !identical(before[[id]], mine[[id]])
    if (fresh) {
      ws$source_state[[id]] <- bapp_source_state(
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

# The problems of the recipe, and a blocking one for each data set that failed
# to be read.
bapp_ws_issues <- function(
  ws,
  tasks = bapp_ws_tasks_by_dataset(ws, ws$tasks())
) {
  bapp_picture_issues(
    ws,
    bapp_issues_with_failed(
      eng_issues(
        ws$recipe,
        bapp_staged_with_pictures(
          ws,
          bapp_staged_with_files(ws, bapp_ws_staged(ws))
        )
      ),
      ws$recipe,
      tasks
    )
  )
}

#' The state of the workspace as the `bld_state` message
#' @noRd
bapp_ws_state <- function(ws) {
  tasks <- bapp_ws_tasks_by_dataset(ws, ws$tasks())
  # the problems first: working them out reads what the staging holds, which
  # the heads then report on (what the gene names say)
  issues <- bapp_ws_issues(ws, tasks)
  state <- bapp_state_message(
    ws$recipe,
    ws$version,
    issues,
    tasks,
    running = bapp_build_running(ws),
    build = bapp_build_extra(ws),
    previews = lapply(
      stats::setNames(nm = vapply(ws$recipe$datasets, function(d) d$id, "")),
      function(id) bapp_preview_entry(ws, id)
    ),
    preview_errors = lapply(
      stats::setNames(nm = vapply(ws$recipe$datasets, function(d) d$id, "")),
      function(id) bapp_preview_error(ws, id)
    ),
    heads = bapp_ws_heads(ws),
    pictures = lapply(bapp_ws_pictures(ws), bapp_pictures_message),
    contents = bapp_ws_contents(ws),
    attached = bapp_ws_attached(ws),
    files = bapp_ws_files(ws),
    metas = lapply(
      stats::setNames(nm = vapply(ws$recipe$datasets, function(d) d$id, "")),
      function(id) bapp_meta_entry(ws, id)
    )
  )
  # a demonstration has no Project, and shows no folder of the server
  state$project <- if (is.null(ws$demo)) bapp_project_state(ws)
  state$examples <- bapp_examples_message()
  state$demo <- if (!is.null(ws$demo)) list(closed = ws$demo$closed)
  state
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
  ws$uploads[[id]] <- NULL
  ws$tile_urls[[id]] <- NULL
  ws$downloads[[id]] <- NULL
  invisible(NULL)
}

# The address this page uploads files to (spec 6.8): one per session, handed
# out by Shiny, so it is only known to a page that was let in.
bapp_ws_register_upload <- function(ws, id, session) {
  if (!is.function(session$registerDataObj)) {
    return(invisible(NULL))
  }
  url <- tryCatch(
    session$registerDataObj("bld_upload", NULL, bapp_upload_handler(ws)),
    error = function(e) NULL
  )
  if (!is.null(url)) {
    ws$uploads[[id]] <- list(
      url = url,
      max_bytes = if (is.finite(ws$max_upload_bytes)) ws$max_upload_bytes
    )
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
  if (identical(scope, "none")) {
    return(invisible(NULL))
  }
  state <- bapp_ws_state(ws)
  ids <- if (identical(scope, "origin")) {
    intersect(to, ls(ws$listeners))
  } else {
    ls(ws$listeners)
  }
  for (id in ids) {
    payload <- state
    payload$upload <- ws$uploads[[id]]
    payload$tile_url <- ws$tile_urls[[id]]
    payload$download <- bapp_demo_download_info(ws, id)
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

bapp_reply <- function(rid, ok, error = NULL, text = NULL) {
  list(rid = rid, ok = ok, error = error, text = text)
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
  held <- bapp_project_guard(ws)
  if (!is.null(held)) {
    return(bapp_reply(rid, FALSE, held))
  }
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
    eng_recipe_edit(ws$recipe, path, bapp_edit_value(path, message$value)),
    error = function(e) e
  )
  if (inherits(edited, "error")) {
    return(bapp_reply(rid, FALSE, conditionMessage(edited)))
  }
  refused <- bapp_ws_vet(ws, edited)
  if (!is.null(refused)) {
    return(bapp_reply(rid, FALSE, refused))
  }
  bapp_ws_replace(ws, edited)
  bapp_reply(rid, TRUE)
}

# What an edit puts in the recipe where it is not what the page typed: the
# server the app listens on takes an address, not the name "localhost" (httpuv
# binds addresses only), so that name means this machine's own address.
bapp_edit_value <- function(path, value) {
  if (
    identical(path, c("output", "host")) &&
      is.character(value) &&
      length(value) == 1L
  ) {
    value <- trimws(value)
    if (identical(tolower(value), "localhost")) {
      value <- "127.0.0.1"
    }
  }
  value
}

# The recipe is now `edited`. Nothing happens when it is the same recipe.
bapp_ws_replace <- function(ws, edited) {
  if (!identical(edited, ws$recipe)) {
    before <- bapp_sources_of(ws$recipe)
    ws$preview_dirty <- TRUE
    ws$recipe <- edited
    ws$version <- ws$version + 1L
    bapp_ws_sources(ws, before)
    # the queue is told what the new recipe needs; what it can now fill in is
    # written into the recipe
    bapp_ws_refresh(ws)
  }
  invisible(ws)
}

# A change the server itself makes (the folder the user chose): the same path
# as an edit of the page, so the rules of the recipe apply to it too.
bapp_ws_set <- function(ws, path, value) {
  held <- bapp_project_guard(ws)
  if (!is.null(held)) {
    return(bapp_reply(NULL, FALSE, held))
  }
  edited <- tryCatch(
    eng_recipe_edit(ws$recipe, path, value),
    error = function(e) e
  )
  if (inherits(edited, "error")) {
    return(bapp_reply(NULL, FALSE, conditionMessage(edited)))
  }
  refused <- bapp_ws_vet(ws, edited)
  if (!is.null(refused)) {
    return(bapp_reply(NULL, FALSE, refused))
  }
  bapp_ws_replace(ws, edited)
  bapp_reply(NULL, TRUE)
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
    reply = bapp_reply(parsed$rid, isTRUE(done$ok), done$error, done$text),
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
  before <- ws$source_state
  bapp_ws_sources(ws, all = TRUE)
  if (identical(before, ws$source_state)) {
    return(list(ok = TRUE, scope = "none"))
  }
  # what the queue is asked for depends on which sources can be read
  bapp_ws_refresh(ws)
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
  # a demonstration takes no upload; it gives the result to download
  if (is.null(ws$demo)) {
    bapp_ws_register_upload(ws, me, session)
    if (is.function(session$registerDataObj)) {
      ws$tile_urls[[me]] <- session$registerDataObj(
        "bld_tile", NULL, bapp_tile_handler(ws)
      )
    }
  } else {
    bapp_ws_register_download(ws, me, session)
  }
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
