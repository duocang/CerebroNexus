# The public demonstration (spec 6.13, `builder-trust.md` D1 to D11): a Builder
# that anyone who can reach it may use, with the bundled examples only. A
# visitor can add an example, set it up, build it and download the result; the
# page offers nothing else, and the server refuses everything else whatever the
# page sends:
#
#   - no upload (the page is given no address to upload to), no file dialog,
#     no typed path, no Project, no Open App, no Reveal Folder (D1, D2);
#   - a data set can only be an example of `eng_examples()`: an edit that puts
#     a path anywhere in the recipe is refused (`bapp_demo_vet()`);
#   - every write is in a folder of the visitor's own, below the run's folder
#     and made for this session (D5): the cache, the staged previews, the
#     build and the zip that is downloaded. Nothing is asked of the visitor
#     for where the build goes, and only the newest build is kept (D6);
#   - at most `max_sessions` visitors at a time (D7), and a session with no
#     click, key or scroll for `idle_minutes` is closed (D8);
#   - the data sets are checked at the `full` level before they are published.
#
# One workspace per visitor, not one per process: the recipe of a visitor is
# not another's. The access key of the run is still needed (spec 6.13: the key
# is kept in every scenario).

BAPP_DEMO_MAX_DATASETS <- 6L

# What a demonstration lets a page ask for, and what it refuses. Every action
# of a workspace is in one of the two lists: a test fails when an action is
# added without being put in either (D10).
BAPP_DEMO_ACTIONS <- c(
  "sync",
  "recheck_sources",
  "focus",
  "cancel",
  "retry",
  "build",
  "report",
  "add_example",
  "add_account",
  "remove_account",
  "activity"
)
BAPP_DEMO_REFUSED <- c(
  "add_sources",
  "attach_paths",
  "pick_picture",
  "set_picture",
  "pick",
  "reveal",
  "save_project",
  "open_project",
  "close_project",
  "forget_project",
  "take_lock",
  "cache_info",
  "clean_cache",
  "reread_source",
  "relink_source",
  "collect_sources"
)

BAPP_DEMO_MESSAGE <- paste(
  "This demonstration Builder works with the bundled examples only:",
  "uploads, server folders and Projects are turned off."
)

# -- the limits ---------------------------------------------------------------------

#' The limits of a demonstration, read once when it starts
#'
#' A value that is not valid is an error (D11), not a fall back to the default.
#' `Inf` turns a limit off.
#' @return `list(max_sessions, idle_seconds)`.
#' @noRd
bapp_demo_limits <- function(
  max_sessions = getOption(
    "CerebroNexus.builder.examples_only_max_sessions",
    4L
  ),
  idle_minutes = getOption(
    "CerebroNexus.builder.examples_only_idle_minutes",
    15
  )
) {
  if (
    !is.numeric(max_sessions) ||
      length(max_sessions) != 1L ||
      is.na(max_sessions) ||
      max_sessions < 1 ||
      (is.finite(max_sessions) && max_sessions != round(max_sessions))
  ) {
    stop(
      "The option CerebroNexus.builder.examples_only_max_sessions must be ",
      "a whole number of at least 1, or Inf.",
      call. = FALSE
    )
  }
  if (
    !is.numeric(idle_minutes) ||
      length(idle_minutes) != 1L ||
      is.na(idle_minutes) ||
      idle_minutes < 1
  ) {
    stop(
      "The option CerebroNexus.builder.examples_only_idle_minutes must be ",
      "a number of minutes of at least 1, or Inf.",
      call. = FALSE
    )
  }
  list(
    max_sessions = as.numeric(max_sessions),
    idle_seconds = as.numeric(idle_minutes) * 60
  )
}

# The visitors that are in, counted in an environment shared by the sessions of
# this process.
bapp_demo_seats <- function() {
  seats <- new.env(parent = emptyenv())
  seats$count <- 0L
  seats
}

bapp_demo_full <- function(seats, limits) {
  seats$count >= limits$max_sessions
}

#' Take a seat
#'
#' @return `NULL` when every seat is taken, else the function that gives the
#'   seat back (calling it again does nothing).
#' @noRd
bapp_demo_enter <- function(seats, limits) {
  if (bapp_demo_full(seats, limits)) {
    return(NULL)
  }
  seats$count <- seats$count + 1L
  gone <- new.env(parent = emptyenv())
  gone$yes <- FALSE
  function() {
    if (!gone$yes) {
      gone$yes <- TRUE
      seats$count <- seats$count - 1L
    }
    invisible(seats$count)
  }
}

BAPP_DEMO_BUSY <- paste(
  "This demonstration Builder is busy: all of its sessions are in use.",
  "Please try again in a few minutes."
)

bapp_demo_busy_response <- function() {
  shiny::httpResponse(
    status = 503L,
    content_type = "text/html; charset=UTF-8",
    content = paste0(
      "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">",
      "<title>Cerebro Builder</title></head><body><h1>Busy</h1><p>",
      BAPP_DEMO_BUSY,
      "</p></body></html>"
    ),
    headers = list(`Cache-Control` = "no-store", `Retry-After` = "60")
  )
}

bapp_demo_idle_text <- function(idle_seconds) {
  paste0(
    "This demonstration session was closed after ",
    format(idle_seconds / 60),
    " minutes without activity. Reload the page to start again."
  )
}

# -- where a visitor may write ----------------------------------------------------------

#' A path inside a folder, or a refusal
#'
#' For a name or a path that came from outside. The answer is the real path,
#' inside `root`, with nothing that leads out: a `..` anywhere is refused (even
#' one that would come back in), so is a path that is absolute and not inside
#' `root`, and so is a path that passes a link of any kind below `root`
#' (a link is not followed, even one that points to a place inside).
#'
#' @param root The folder; it must exist.
#' @param path Relative to `root`, or absolute and inside it.
#' @return The normalized path, with `/`.
#' @noRd
bapp_confine <- function(root, path) {
  if (
    !is.character(root) ||
      length(root) != 1L ||
      is.na(root) ||
      !dir.exists(root)
  ) {
    stop("the folder to keep the files in does not exist", call. = FALSE)
  }
  if (
    !is.character(path) || length(path) != 1L || is.na(path) || !nzchar(path)
  ) {
    bapp_refuse("a path is needed")
  }
  if (grepl("[[:cntrl:]]", path)) {
    bapp_refuse("the path has a control character in it")
  }
  parts <- strsplit(path, "[/\\\\]")[[1L]]
  if (any(parts == "..")) {
    bapp_refuse(sprintf("%s leads out of the folder", deparse(path)))
  }
  # a link in the place of the folder itself is not followed either
  if (bapp_is_link(root)) {
    bapp_refuse("the folder is a link")
  }
  here <- normalizePath(root, winslash = "/", mustWork = TRUE)
  absolute <- grepl("^([/\\\\]|[A-Za-z]:|~)", path)
  inside <- function(p) bapp_confine_under(p, here)
  if (absolute) {
    path <- normalizePath(path.expand(path), winslash = "/", mustWork = FALSE)
    if (!inside(path)) {
      bapp_refuse(sprintf("%s is outside the folder", deparse(path)))
    }
    parts <- strsplit(substring(path, nchar(here) + 2L), "/")[[1L]]
  }
  parts <- parts[nzchar(parts) & parts != "."]
  now <- here
  for (part in parts) {
    now <- paste0(now, "/", part)
    if (bapp_is_link(now)) {
      bapp_refuse(sprintf("%s passes a link", deparse(path)))
    }
  }
  # what exists is resolved once more, so that nothing the check for links did
  # not see (a junction, a mount) leads out
  real <- normalizePath(now, winslash = "/", mustWork = FALSE)
  if (!inside(real)) {
    bapp_refuse(sprintf("%s is outside the folder", deparse(path)))
  }
  now
}

# Whether `path` is a link. `Sys.readlink()` is NA for a path that does not
# exist (on Linux, not on Windows), and `nzchar(NA)` is TRUE.
bapp_is_link <- function(path) {
  isTRUE(nzchar(Sys.readlink(path), keepNA = TRUE))
}

# Whether `path` is `root` or below it. Case does not matter where the file
# system does not care (Windows).
bapp_confine_under <- function(path, root) {
  if (identical(.Platform$OS.type, "windows")) {
    path <- tolower(path)
    root <- tolower(root)
  }
  root <- sub("/+$", "", root)
  identical(path, root) || startsWith(path, paste0(root, "/"))
}

# The folder a demonstration builds into: inside the visitor's own.
bapp_demo_out <- function(ws) {
  file.path(ws$scratch, "out")
}

#' Make the folder of one visitor, inside the folder of the run
#' @noRd
bapp_demo_session_dir <- function(root, random = bapp_random_bytes) {
  dir <- file.path(root, paste0("session-", bapp_random_hex(8L, random)))
  if (!dir.create(dir, mode = "0700")) {
    stop("cannot make the folder of a session", call. = FALSE)
  }
  normalizePath(dir, winslash = "/")
}

# Only the newest build is kept (D6).
bapp_demo_clear <- function(ws) {
  for (name in c("out", "zip")) {
    dir <- file.path(ws$scratch, name)
    if (dir.exists(dir) && !bapp_is_link(dir)) {
      unlink(dir, recursive = TRUE)
    }
  }
  invisible(NULL)
}

# -- the recipe of a visitor --------------------------------------------------------------

# The names a recipe uses for a place on the machine. None of them may be in
# the recipe of a visitor: the examples have no path to give.
BAPP_DEMO_PLACES <- c("path", "dir", "link", "url", "file", "files", "folder")

bapp_demo_places <- function(x, trail = character()) {
  if (!is.list(x)) {
    return(NULL)
  }
  keys <- names(x)
  if (!is.null(keys)) {
    hit <- keys[keys %in% BAPP_DEMO_PLACES]
    if (length(hit)) {
      return(paste(c(trail, hit[[1L]]), collapse = "."))
    }
  }
  for (i in seq_along(x)) {
    found <- bapp_demo_places(
      x[[i]],
      c(trail, if (!is.null(keys) && nzchar(keys[[i]])) keys[[i]])
    )
    if (!is.null(found)) {
      return(found)
    }
  }
  NULL
}

#' Why a recipe may not be a visitor's, or `NULL`
#'
#' The whole recipe is looked at after an edit, whatever the edit was: a data
#' set is an example of the table or it is refused, and no place on the
#' machine (a path, a folder, a link, an address) may be named anywhere else.
#' @noRd
bapp_demo_vet <- function(recipe) {
  sets <- recipe$datasets
  if (length(sets) > BAPP_DEMO_MAX_DATASETS) {
    return(sprintf(
      "this demonstration takes at most %d data sets",
      BAPP_DEMO_MAX_DATASETS
    ))
  }
  known <- vapply(eng_examples(), function(e) e$id, "")
  for (d in sets) {
    s <- d$source
    ok <- identical(s$kind, "example") &&
      is.character(s$id) &&
      length(s$id) == 1L &&
      s$id %in% known &&
      identical(sort(names(s)), c("id", "kind"))
    if (!ok) {
      return(paste(
        "only the bundled examples can be used in this demonstration:",
        "a data set's source cannot be changed"
      ))
    }
  }
  rest <- recipe
  rest$datasets <- lapply(sets, function(d) {
    d$source <- NULL
    d
  })
  place <- bapp_demo_places(rest)
  if (!is.null(place)) {
    return(sprintf(
      "%s is not available in this demonstration: it names a place on the server",
      place
    ))
  }
  NULL
}

# What the workspace asks before it takes a changed recipe.
bapp_ws_vet <- function(ws, recipe) {
  if (is.function(ws$vet)) ws$vet(recipe)
}

# -- the workspace of a visitor --------------------------------------------------------------

#' What a workspace keeps of the demonstration it is in
#'
#' @param limits `bapp_demo_limits()`.
#' @param end `function()` that ends the visitor's session (after what was said
#'   to the page is on its way).
#' @noRd
bapp_demo_new <- function(limits, end = function() NULL, clock = NULL) {
  demo <- new.env(parent = emptyenv())
  demo$idle_seconds <- limits$idle_seconds
  demo$end <- end
  demo$closed <- NULL
  demo$last <- (clock %||% function() as.numeric(Sys.time()))()
  demo
}

bapp_action_demo_refused <- function(ws, message, origin) {
  list(ok = FALSE, error = BAPP_DEMO_MESSAGE, scope = "origin")
}

#' Turn a workspace into a demonstration's
#' @noRd
bapp_demo_init <- function(ws, demo) {
  ws$demo <- demo
  ws$vet <- bapp_demo_vet
  ws$pickers <- list()
  ws$max_upload_bytes <- 0
  allowed <- ws$actions[intersect(names(ws$actions), BAPP_DEMO_ACTIONS)]
  refused <- stats::setNames(
    rep(list(bapp_action_demo_refused), length(BAPP_DEMO_REFUSED)),
    BAPP_DEMO_REFUSED
  )
  ws$actions <- c(allowed, refused)
  invisible(ws)
}

#' `activity`: the page saw a click, a key or a scroll
#'
#' A page says so at most every 30 seconds; a session that stays quiet for
#' longer than the limit is closed.
#' @noRd
bapp_action_activity <- function(ws, message, origin) {
  if (!is.null(ws$demo)) {
    ws$demo$last <- ws$clock()
  }
  list(ok = TRUE, scope = "none")
}

# A build or a read is work somebody waits for: the session is not idle.
bapp_demo_busy <- function(ws) {
  tasks <- ws$tasks()
  bapp_build_running(ws) ||
    any(tasks$state %in% c("queued", "running", "cancelling"))
}

#' Close the session of a visitor that has done nothing for the limit
#'
#' Called by the timer of the workspace.
#' @noRd
bapp_demo_idle_tick <- function(ws) {
  demo <- ws$demo
  if (
    is.null(demo) ||
      !is.null(demo$closed) ||
      !is.finite(demo$idle_seconds) ||
      isTRUE(ws$closed)
  ) {
    return(invisible(FALSE))
  }
  if (bapp_demo_busy(ws)) {
    demo$last <- ws$clock()
    return(invisible(FALSE))
  }
  if (ws$clock() - demo$last < demo$idle_seconds) {
    return(invisible(FALSE))
  }
  demo$closed <- bapp_demo_idle_text(demo$idle_seconds)
  bapp_ws_publish(ws)
  demo$end()
  invisible(TRUE)
}

# -- the download -------------------------------------------------------------------------

# The name of the zip of the result of the last build, or `NULL`.
bapp_demo_zip_name <- function(ws) {
  result <- ws$build$result
  if (
    is.null(ws$demo) || !identical(ws$build$phase, "done") || is.null(result)
  ) {
    return(NULL)
  }
  paste0(basename(result$path), ".zip")
}

# What a page is told of the download of this visitor's result.
bapp_demo_download_info <- function(ws, page) {
  name <- bapp_demo_zip_name(ws)
  url <- ws$downloads[[page]]
  if (is.null(name) || is.null(url)) {
    return(NULL)
  }
  list(url = url, name = name)
}

# The answer to a request for the download: the result of this visitor's last
# build, zipped, with the folder at the top of the archive (spec 6.7). Nothing
# of the request says what to send.
bapp_demo_download_handler <- function(ws) {
  reply <- function(status, text) {
    shiny::httpResponse(
      status = status,
      content_type = "text/plain; charset=UTF-8",
      content = text,
      headers = list(`Cache-Control` = "no-store")
    )
  }
  function(data, req) {
    if (!identical(req$REQUEST_METHOD, "GET")) {
      return(reply(405L, "a download is a GET"))
    }
    name <- bapp_demo_zip_name(ws)
    if (is.null(name)) {
      return(reply(404L, "nothing has been built"))
    }
    made <- tryCatch(
      {
        out <- bapp_demo_out(ws)
        from <- bapp_confine(out, ws$build$result$path)
        dir.create(file.path(ws$scratch, "zip"), showWarnings = FALSE)
        zipfile <- bapp_confine(ws$scratch, file.path("zip", name))
        unlink(zipfile)
        bapp_zip_folder(from, zipfile)
        zipfile
      },
      error = function(e) e
    )
    if (inherits(made, "error")) {
      return(reply(500L, conditionMessage(made)))
    }
    shiny::httpResponse(
      status = 200L,
      content_type = "application/zip",
      content = list(file = made, owned = FALSE),
      headers = list(
        `Cache-Control` = "no-store",
        `Content-Disposition` = sprintf(
          "attachment; filename=\"%s\"",
          gsub("[^A-Za-z0-9._ -]", "_", name)
        )
      )
    )
  }
}

#' Zip a folder, with the folder itself at the top of the archive
#' @noRd
bapp_zip_folder <- function(dir, zipfile) {
  rlang::check_installed("zip", "to make the download of a demonstration")
  zip::zip(
    zipfile,
    files = basename(dir),
    root = dirname(dir),
    recurse = TRUE,
    include_directories = TRUE
  )
  invisible(zipfile)
}

# The address this page downloads its result from: one per session, handed out
# by Shiny, so only a page that was let in knows it.
bapp_ws_register_download <- function(ws, id, session) {
  if (!is.function(session$registerDataObj)) {
    return(invisible(NULL))
  }
  url <- tryCatch(
    session$registerDataObj(
      "bld_download",
      NULL,
      bapp_demo_download_handler(ws)
    ),
    error = function(e) NULL
  )
  if (!is.null(url)) {
    ws$downloads[[id]] <- url
  }
  invisible(NULL)
}

# -- the app -----------------------------------------------------------------------------------

bapp_demo_server <- function(access_key, demo) {
  function(input, output, session) {
    if (!bapp_session_allowed(session, access_key)) {
      session$close()
      return(invisible(NULL))
    }
    leave <- bapp_demo_enter(demo$seats, demo$limits)
    if (is.null(leave)) {
      session$close()
      return(invisible(NULL))
    }
    dir <- tryCatch(bapp_demo_session_dir(demo$root), error = function(e) NULL)
    if (is.null(dir)) {
      leave()
      session$close()
      return(invisible(NULL))
    }
    end <- function() {
      session$onFlushed(function() session$close(), once = TRUE)
      if (is.function(session$requestFlush)) {
        session$requestFlush()
      }
    }
    ws <- bapp_workspace(
      NULL,
      dir,
      demo = bapp_demo_new(demo$limits, end),
      queue = list(workers = max(1L, min(2L, eng_workers_default())))
    )
    dir.create(bapp_preview_root(ws), recursive = TRUE, showWarnings = FALSE)
    shiny::addResourcePath(ws$preview_prefix, bapp_preview_root(ws))
    bapp_ws_start_ticker(ws)
    me <- bapp_sync_session(ws, input, session)
    session$onSessionEnded(function() {
      bapp_ws_close(ws)
      shiny::removeResourcePath(ws$preview_prefix)
      bapp_scratch_remove(dir)
      leave()
    })
    invisible(me)
  }
}

#' The Builder as a public demonstration
#'
#' @param access_key The key of this run (`bapp_access_key()`).
#' @param root The folder of this run; every visitor gets a folder of their own
#'   in it, and it is removed when the app stops.
#' @param limits `bapp_demo_limits()`.
#' @noRd
bapp_demo_app_object <- function(
  access_key,
  root,
  host = "127.0.0.1",
  port = NULL,
  limits = bapp_demo_limits(),
  seats = bapp_demo_seats()
) {
  if (!bapp_valid_access_key(access_key)) {
    stop("the Builder needs an access key", call. = FALSE)
  }
  web <- bapp_web_dir()
  demo <- list(root = root, limits = limits, seats = seats)
  shiny::shinyApp(
    ui = bapp_ui(access_key, busy = function() bapp_demo_full(seats, limits)),
    server = bapp_demo_server(access_key, demo),
    onStart = function() {
      shiny::addResourcePath("cnx-web", web)
      shiny::onStop(function() {
        shiny::removeResourcePath("cnx-web")
        bapp_scratch_remove(root)
      })
    },
    options = list(host = host, port = port)
  )
}
