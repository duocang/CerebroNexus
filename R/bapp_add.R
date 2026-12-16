# Adding data sets (spec 6.11; `features/builder-input.md` BI-F10 to BI-F14):
# files chosen in the system dialog, a path typed in, a file uploaded from the
# browser. Whichever way a file arrives, it becomes a data set of the recipe at
# once, and the queue reads it (`bapp_ws_refresh()`): the page sees the data set
# in its bar before anything has been read.
#
# A file the Builder does not read is refused with the reason (see
# `bapp_sniff_format()`), the others of the same call are added.

#' Make data sets of paths
#'
#' @param paths The files (or SpatialData folders).
#' @param typed Whether the paths were typed in: they must then be under one of
#'   `bapp_read_roots()`. A path from the system dialog is the user's own choice
#'   on their own machine.
#' @return `list(added, refused)`: the ids of the new data sets and one text a
#'   refused path.
#' @noRd
bapp_ws_add_paths <- function(ws, paths, typed = FALSE, upload = NULL) {
  held <- bapp_project_guard(ws)
  if (!is.null(held)) {
    return(list(added = character(), refused = held))
  }
  recipe <- ws$recipe
  before <- bapp_sources_of(recipe)
  roots <- bapp_read_roots(recipe)
  added <- character()
  refused <- character()
  for (path in paths) {
    made <- tryCatch(
      {
        if (
          typed && !any(vapply(roots, function(r) bapp_path_under(path, r), NA))
        ) {
          bapp_refuse(sprintf(
            "%s is outside the folders the Builder may read from (%s)",
            path,
            paste(roots, collapse = ", ")
          ))
        }
        source <- if (is.null(upload)) {
          bapp_source_from_path(path)
        } else {
          upload(path)
        }
        id <- bapp_next_id(recipe)
        name <- eng_default_name(
          source,
          taken = vapply(recipe$datasets, function(d) d$name, "")
        )
        recipe <- eng_recipe_edit(
          recipe,
          c("datasets", id),
          list(id = id, name = name, source = source)
        )
        id
      },
      bapp_refused = function(e) e
    )
    if (inherits(made, "bapp_refused")) {
      refused <- c(refused, conditionMessage(made))
    } else {
      added <- c(added, made)
    }
  }
  if (length(added)) {
    ws$recipe <- recipe
    ws$version <- ws$version + 1L
    if (
      is.null(ws$current) || !ws$current %in% names(bapp_sources_of(recipe))
    ) {
      ws$current <- added[[1L]]
    }
    bapp_ws_sources(ws, before)
    # Let the page receive the queued entry before planning the first read.
    # Workspaces without a running timer still need the plan synchronously.
    if (typed && isTRUE(ws$ticking)) {
      ws$refresh_pending <- TRUE
    } else {
      bapp_ws_refresh(ws)
    }
  }
  list(added = added, refused = refused)
}

# The answer to a request that added data sets: it worked when one was added;
# what was refused is said either way.
bapp_add_reply <- function(done) {
  list(
    ok = length(done$added) > 0L,
    error = if (length(done$refused)) paste(done$refused, collapse = "\n"),
    scope = "all"
  )
}

#' `add_sources`: paths typed in
#' @noRd
bapp_action_add_sources <- function(ws, message, origin) {
  paths <- unlist(message$paths)
  if (!is.character(paths) || !length(paths)) {
    return(list(ok = FALSE, error = "`paths` is a list of file paths"))
  }
  bapp_add_reply(bapp_ws_add_paths(ws, paths, typed = TRUE))
}

# -- the bundled examples ----------------------------------------------------------------------

# What the page is told of the examples it can add (spec 6.11, BI-F15). The
# files are not named: an example is its id.
bapp_examples_message <- function() {
  unname(lapply(eng_examples(), function(e) {
    list(id = e$id, label = e$label, detail = e$detail)
  }))
}

#' Add a bundled example as a data set
#'
#' The data set's source is `list(kind = "example", id)`: the engine finds the
#' file (and downloads it when it is one that is fetched on first use). The id
#' must be one of `eng_examples()`, whatever the request says.
#' @return `list(added, refused)`, like `bapp_ws_add_paths()`.
#' @noRd
bapp_ws_add_example <- function(ws, id) {
  held <- bapp_project_guard(ws)
  if (!is.null(held)) {
    return(list(added = character(), refused = held))
  }
  made <- tryCatch(
    {
      eng_example_get(id)
      recipe <- ws$recipe
      source <- list(kind = "example", id = id)
      new <- bapp_next_id(recipe)
      name <- eng_default_name(
        source,
        taken = vapply(recipe$datasets, function(d) d$name, "")
      )
      list(
        recipe = eng_recipe_edit(
          recipe,
          c("datasets", new),
          list(id = new, name = name, source = source)
        ),
        id = new
      )
    },
    error = function(e) e
  )
  if (inherits(made, "error")) {
    return(list(added = character(), refused = conditionMessage(made)))
  }
  refused <- bapp_ws_vet(ws, made$recipe)
  if (!is.null(refused)) {
    return(list(added = character(), refused = refused))
  }
  before <- bapp_sources_of(ws$recipe)
  ws$recipe <- made$recipe
  ws$version <- ws$version + 1L
  if (
    is.null(ws$current) || !ws$current %in% names(bapp_sources_of(ws$recipe))
  ) {
    ws$current <- made$id
  }
  bapp_ws_sources(ws, before)
  bapp_ws_refresh(ws)
  list(added = made$id, refused = character())
}

#' `add_example`: one of the bundled examples becomes a data set
#' @noRd
bapp_action_add_example <- function(ws, message, origin) {
  id <- message$id
  if (!is.character(id) || length(id) != 1L || is.na(id)) {
    return(list(ok = FALSE, error = "`id` is the id of an example"))
  }
  bapp_add_reply(bapp_ws_add_example(ws, id))
}

#' `focus`: the data set the user is looking at is the one read first
#' @noRd
bapp_action_focus <- function(ws, message, origin) {
  id <- message$dataset
  ids <- vapply(ws$recipe$datasets, function(d) d$id, "")
  if (!is.character(id) || length(id) != 1L || !id %in% ids) {
    return(list(
      ok = FALSE,
      error = "there is no such data set",
      scope = "origin"
    ))
  }
  if (!identical(ws$current, id)) {
    ws$current <- id
    bapp_ws_refresh(ws)
  }
  list(ok = TRUE, scope = "none")
}

# -- the system dialog ---------------------------------------------------------------------------

#' `pick`: open the system dialog
#'
#' The answer comes later, from the timer, as a new state. One dialog at a time.
#' @noRd
bapp_action_pick <- function(ws, message, origin) {
  kind <- message$kind
  if (
    !is.character(kind) || length(kind) != 1L || !kind %in% names(ws$pickers)
  ) {
    return(list(ok = FALSE, error = "that is not something to choose"))
  }
  if (length(ws$picks)) {
    return(list(ok = FALSE, error = "a dialog is open already"))
  }
  pick <- bapp_pick_start(kind)
  pick$origin <- origin
  # what else the request said (the data set the files are for, a level...)
  pick$params <- message[setdiff(names(message), c("rid", "action", "kind"))]
  ws$picks[["current"]] <- pick
  if (is.null(pick$process)) {
    bapp_ws_picks_tick(ws)
  }
  list(ok = TRUE, scope = "origin")
}

# Look at the dialog that is open: when it has been answered, act on it.
bapp_ws_picks_tick <- function(ws) {
  for (name in names(ws$picks)) {
    pick <- ws$picks[[name]]
    if (bapp_pick_alive(pick)) {
      next
    }
    ws$picks[[name]] <- NULL
    chosen <- bapp_pick_collect(pick)
    # the one who asked is told what came of it, also when nothing was chosen
    reply <- ws$pickers[[pick$kind]](
      ws,
      chosen$paths %||% character(),
      chosen$error,
      pick
    )
    if (is.null(reply) && !is.null(chosen$error)) {
      reply <- bapp_reply(NULL, FALSE, chosen$error)
    }
    bapp_ws_publish(ws, to = pick$origin, reply = reply, scope = "all")
  }
  invisible(NULL)
}

# What a dialog's answer does, by what was chosen.
bapp_picked_datasets <- function(ws, paths, error = NULL, pick = list()) {
  if (!length(paths)) {
    return(NULL)
  }
  said <- bapp_add_reply(bapp_ws_add_paths(ws, paths))
  bapp_reply(NULL, said$ok, said$error)
}

# -- the browser's upload ---------------------------------------------------------------------------

bapp_upload_name <- function(name) {
  name <- basename(gsub("\\\\", "/", as.character(name)[[1L]]))
  name <- gsub("[[:cntrl:]\"*:<>?|/]", "_", name)
  name <- sub("^[. ]+", "", name)
  if (!nzchar(name)) "upload" else name
}

# A name not yet used in `dir`.
bapp_unique_name <- function(dir, name) {
  if (!file.exists(file.path(dir, name))) {
    return(name)
  }
  stem <- tools::file_path_sans_ext(name)
  ext <- tools::file_ext(name)
  n <- 2L
  repeat {
    candidate <- sprintf(
      "%s-%d%s",
      stem,
      n,
      if (nzchar(ext)) paste0(".", ext) else ""
    )
    if (!file.exists(file.path(dir, candidate))) {
      return(candidate)
    }
    n <- n + 1L
  }
}

bapp_upload_reply <- function(
  ok,
  error = NULL,
  status = 200L,
  bytes = NULL,
  path = NULL
) {
  shiny::httpResponse(
    status = status,
    content_type = "application/json",
    content = as.character(jsonlite::toJSON(
      list(ok = ok, error = error, bytes = bytes, path = path),
      auto_unbox = TRUE,
      null = "null"
    )),
    headers = list(`Cache-Control` = "no-store")
  )
}

#' The upload's request handler
#'
#' A file arrives in pieces, one request each (`?id=<upload>&name=<file>&offset=<n>`,
#' the piece as the body, `&size=<bytes>` on the first, `&done=1` on the last).
#' The pieces are written to the run's folder as they come, so nothing but a
#' piece is ever in memory. When the last has come the file is moved to
#' `sources/` and becomes a data set. The address belongs to one session: it
#' is only given to the page that has the access key.
#' @noRd
bapp_upload_handler <- function(ws) {
  function(data, req) {
    if (!identical(req$REQUEST_METHOD, "POST")) {
      return(bapp_upload_reply(FALSE, "an upload is a POST", 405L))
    }
    # a demonstration takes nothing from a visitor (D1, D3, D4)
    if (!is.null(ws$demo)) {
      return(bapp_upload_reply(FALSE, BAPP_DEMO_MESSAGE, 403L))
    }
    q <- shiny::parseQueryString(req$QUERY_STRING %||% "")
    id <- q$id
    if (!is.character(id) || !grepl("^[A-Za-z0-9_-]{6,64}$", id)) {
      return(bapp_upload_reply(FALSE, "the upload has no usable id", 400L))
    }
    name <- bapp_upload_name(q$name %||% "")
    offset <- suppressWarnings(as.numeric(q$offset %||% "0"))
    if (is.na(offset) || offset < 0) {
      return(bapp_upload_reply(FALSE, "the offset is not a number", 400L))
    }
    limit <- ws$max_upload_bytes
    size <- suppressWarnings(as.numeric(q$size %||% NA))
    if (offset == 0 && !is.na(size) && size > limit) {
      return(bapp_upload_reply(
        FALSE,
        sprintf(
          "%s is %s MB, over the %s MB the Builder was started to take; give the file's path instead",
          name,
          format(round(size / 2^20, 1), big.mark = ","),
          format(round(limit / 2^20, 1), big.mark = ",")
        ),
        413L
      ))
    }
    dir <- file.path(ws$scratch, "uploads", id)
    file <- file.path(dir, name)
    if (offset == 0) {
      dir.create(dir, recursive = TRUE, showWarnings = FALSE)
      file.create(file)
    } else if (!file.exists(file) || file.size(file) != offset) {
      return(bapp_upload_reply(FALSE, "a piece of the file is missing", 409L))
    }
    body <- req$rook.input$read()
    if (length(body)) {
      con <- file(file, "ab")
      writeBin(body, con)
      close(con)
    }
    if (!identical(q$done, "1")) {
      return(bapp_upload_reply(TRUE, bytes = offset + length(body)))
    }
    # `purpose=picture`: a picture of a section, not a data set
    if (identical(q$purpose, "picture")) {
      return(bapp_picture_upload_finish(ws, file, name))
    }
    bapp_upload_finish(ws, file, name)
  }
}

# The file is whole: it moves to `sources/` and becomes a data set.
bapp_upload_finish <- function(ws, file, name) {
  sources <- file.path(bapp_ws_home(ws), "sources")
  dir.create(sources, recursive = TRUE, showWarnings = FALSE)
  name <- bapp_unique_name(sources, name)
  target <- file.path(sources, name)
  if (!file.rename(file, target)) {
    file.copy(file, target)
    unlink(file)
  }
  unlink(dirname(file), recursive = TRUE)
  done <- bapp_ws_add_paths(
    ws,
    target,
    upload = function(path) {
      format <- bapp_sniff_format(path)
      list(
        kind = "upload",
        path = paste0("sources/", name),
        format = format,
        identity = eng_identity(path)
      )
    }
  )
  if (!length(done$added)) {
    unlink(target)
    return(bapp_upload_reply(FALSE, paste(done$refused, collapse = "\n"), 422L))
  }
  bapp_ws_publish(ws)
  bapp_upload_reply(TRUE, bytes = file.size(target))
}
