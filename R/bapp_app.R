# The Builder as a Shiny app (spec 6.11 to 6.13). The page is a shell with a
# mount point and the Builder's script; the recipe, the problems and the state
# of the data sets live in the workspace (`bapp_sync.R`) and reach the page as
# messages. This file holds what is around that: who may open the page, the
# folder a Builder run keeps its files in, and the way to start it.
#
# Nothing here is exported yet. `bapp_launch()` is the entry for development;
# the release connects `launchCerebroBuilder()` to it (spec 12.1).

BAPP_ACCESS_PARAM <- "access_key"
BAPP_SCRATCH_PREFIX <- "cerebro-builder-"

# -- who may open the page ---------------------------------------------------------

# Shiny checks neither the Origin nor the Host of a connection. Without an
# access key, any web page the user visits (a cross-site WebSocket, DNS
# rebinding) or another user of a shared machine could open a session on the
# port and drive the Builder: browse the home folder, open files, run the code
# inside an `.rds` (spec 6.13, `builder-trust.md`). So the page and every
# session need the key of this run.

bapp_random_bytes <- function(n) {
  rlang::check_installed("openssl", "to make the access key of the Builder")
  as.integer(openssl::rand_bytes(n))
}

bapp_random_hex <- function(n, random = bapp_random_bytes) {
  paste(sprintf("%02x", random(n)), collapse = "")
}

#' A fresh access key for one Builder run: 32 random bytes as 64 hex digits.
#' @noRd
bapp_access_key <- function(random = bapp_random_bytes) {
  bapp_random_hex(32L, random)
}

bapp_valid_access_key <- function(x) {
  is.character(x) && length(x) == 1L && !is.na(x) && nzchar(x)
}

#' Whether a query string carries the key
#'
#' @param query The query string of the address (`?access_key=...`).
#' @param access_key The key of this run. A run without a key lets nobody in.
#' @noRd
bapp_access_allowed <- function(query, access_key) {
  if (!bapp_valid_access_key(access_key)) {
    return(FALSE)
  }
  query <- as.character(query %||% "")
  if (length(query) != 1L || is.na(query)) {
    return(FALSE)
  }
  # a key given twice is ambiguous
  given <- gregexpr(
    paste0("(^|[?&])", BAPP_ACCESS_PARAM, "="),
    query,
    perl = TRUE
  )[[1L]]
  if (length(given) != 1L || given[[1L]] == -1L) {
    return(FALSE)
  }
  supplied <- shiny::parseQueryString(query)[[BAPP_ACCESS_PARAM]]
  if (!is.character(supplied) || length(supplied) != 1L || is.na(supplied)) {
    return(FALSE)
  }
  supplied <- charToRaw(enc2utf8(supplied))
  expected <- charToRaw(enc2utf8(access_key))
  # every byte is compared, so the time taken does not tell how much matched
  length(supplied) == length(expected) &&
    sum(as.integer(xor(supplied, expected))) == 0L
}

bapp_access_denied_response <- function() {
  shiny::httpResponse(
    status = 403L,
    content_type = "text/html; charset=UTF-8",
    content = paste0(
      "<!DOCTYPE html><html lang=\"en\"><head><meta charset=\"utf-8\">",
      "<title>Cerebro Builder</title></head><body>",
      "<h1>Access key required</h1>",
      "<p>Open the Builder with the address that was printed in the R ",
      "console; it ends in <code>?",
      BAPP_ACCESS_PARAM,
      "=...</code>.</p></body></html>"
    ),
    headers = list(`Cache-Control` = "no-store")
  )
}

# TRUE for addresses that only this machine can reach.
bapp_host_is_loopback <- function(host) {
  is.character(host) &&
    length(host) == 1L &&
    !is.na(host) &&
    grepl("^(localhost|127([.][0-9]{1,3}){3}|::1|[[]::1[]])$", tolower(host))
}

# -- the folder of a run -------------------------------------------------------------

# Each run keeps its files (the cache the workers write into, later the
# uploads) in a folder of its own, named with the process id. A run that was
# killed leaves its folder behind; the next run removes the folders whose
# process is gone (spec 6.13).

bapp_scratch_root <- function() {
  getOption("cerebro.builder.scratch_root", dirname(tempdir()))
}

# On WSL, two R sessions may disagree on the wall-clock time of the
# same boot. ps adds this estimate to a process's time since boot.
bapp_boot_time <- function() {
  if (!requireNamespace("ps", quietly = TRUE)) return(NA_real_)
  tryCatch(as.numeric(ps::ps_boot_time()), error = function(e) NA_real_)
}

bapp_process_started <- function(pid = Sys.getpid()) {
  if (!requireNamespace("ps", quietly = TRUE)) {
    return(NA_real_)
  }
  tryCatch(
    as.numeric(ps::ps_create_time(ps::ps_handle(pid))),
    error = function(e) NA_real_
  )
}

#' Make the folder of this run
#'
#' Removes the folders of runs that ended without cleaning up first.
#' @return The path of the new folder.
#' @noRd
bapp_scratch_create <- function(
  root = bapp_scratch_root(),
  random = bapp_random_bytes
) {
  dir.create(root, recursive = TRUE, showWarnings = FALSE)
  bapp_scratch_sweep(root)
  dir <- file.path(
    root,
    sprintf(
      "%s%d-%s",
      BAPP_SCRATCH_PREFIX,
      Sys.getpid(),
      bapp_random_hex(4L, random)
    )
  )
  if (!dir.create(dir, mode = "0700")) {
    stop("cannot make the folder of this run: ", dir, call. = FALSE)
  }
  jsonlite::write_json(
    list(pid = Sys.getpid(), started = bapp_process_started(), boot = bapp_boot_time()),
    file.path(dir, "owner.json"),
    auto_unbox = TRUE,
    na = "null"
  )
  normalizePath(dir, winslash = "/")
}

# Whether the process that made a folder still runs. What cannot be told is
# taken as alive: a folder is removed only when its owner is known to be gone.
bapp_scratch_alive <- function(dir) {
  file <- file.path(dir, "owner.json")
  owner <- if (file.exists(file)) {
    tryCatch(
      jsonlite::read_json(file, simplifyVector = TRUE),
      error = function(e) NULL
    )
  }
  if (is.null(owner) || !is.numeric(owner$pid)) {
    return(TRUE)
  }
  bapp_owner_alive(owner)
}

bapp_owner_alive <- function(owner) {
  if (!requireNamespace("ps", quietly = TRUE)) {
    return(TRUE)
  }
  handle <- tryCatch(ps::ps_handle(as.integer(owner$pid)), error = function(e) {
    NULL
  })
  if (is.null(handle)) {
    return(FALSE)
  }
  if (!isTRUE(tryCatch(ps::ps_is_running(handle), error = function(e) TRUE))) {
    return(FALSE)
  }
  # the same number can be given to another process later
  started <- owner$started
  now <- tryCatch(
    as.numeric(ps::ps_create_time(handle)),
    error = function(e) NA_real_
  )
  if (!is.numeric(started) || is.na(started) || is.na(now)) return(TRUE)
  if (abs(started - now) < 2) return(TRUE)
  # A clock correction moves the boot and start times together. A reused
  # PID has a different start offset, even if the wall clock moved.
  boot <- bapp_boot_time()
  is.numeric(owner$boot) && is.finite(owner$boot) && is.finite(boot) &&
    abs((started - owner$boot) - (now - boot)) < 0.01
}

#' Remove the folders of runs that are gone
#' @return The folders removed.
#' @noRd
bapp_scratch_sweep <- function(root = bapp_scratch_root()) {
  found <- list.files(
    root,
    pattern = paste0("^", BAPP_SCRATCH_PREFIX, "[0-9]+-"),
    full.names = TRUE
  )
  removed <- character()
  for (dir in found) {
    mine <- grepl(
      paste0("^", BAPP_SCRATCH_PREFIX, Sys.getpid(), "-"),
      basename(dir)
    )
    # a link is not followed and not removed
    plain <- dir.exists(dir) && !nzchar(Sys.readlink(dir))
    if (!mine && plain && !bapp_scratch_alive(dir)) {
      unlink(dir, recursive = TRUE)
      removed <- c(removed, dir)
    }
  }
  invisible(removed)
}

bapp_scratch_remove <- function(dir) {
  if (is.character(dir) && length(dir) == 1L && dir.exists(dir)) {
    if (!nzchar(Sys.readlink(dir))) {
      unlink(dir, recursive = TRUE)
    }
  }
  invisible(NULL)
}

# -- the page and the session --------------------------------------------------------

# The built front end: the folder `srcts/` builds into.
bapp_web_dir <- function() {
  dir <- system.file("web", "dist", package = "CerebroNexus")
  if (!nzchar(dir) || !file.exists(file.path(dir, "builder.js"))) {
    stop(
      "the Builder's front end is not built (inst/web/dist/builder.js is missing)",
      call. = FALSE
    )
  }
  dir
}

# JSON that can sit inside a <script> element: "<" cannot occur.
bapp_json_for_html <- function(x) {
  text <- as.character(jsonlite::toJSON(x, auto_unbox = TRUE, null = "null"))
  gsub("<", "\\u003c", text, fixed = TRUE)
}

# The page. `boot` is what the script needs before R has said anything.
bapp_page <- function(name, version) {
  boot <- list(name = name, version = version, app = "builder")
  htmltools::tagList(
    htmltools::tags$head(
      htmltools::tags$title(name),
      htmltools::tags$meta(charset = "utf-8"),
      htmltools::tags$meta(
        name = "viewport",
        content = "width=device-width, initial-scale=1"
      ),
      # no favicon request that ends in a 404
      htmltools::tags$link(rel = "icon", href = "data:,"),
      htmltools::tags$link(rel = "stylesheet", href = "cnx-web/builder.css"),
      htmltools::tags$script(
        type = "application/json",
        id = "bld-boot",
        htmltools::HTML(bapp_json_for_html(boot))
      )
    ),
    htmltools::tags$div(id = "bld-app"),
    htmltools::tags$script(type = "module", src = "cnx-web/builder.js")
  )
}

# Without the key of this run the page is not served. `busy` is for a public
# demonstration: `function()` that is TRUE while every seat is taken, and then
# the page is a note that says so.
bapp_ui <- function(
  access_key,
  name = "CerebroNexus Builder",
  busy = function() FALSE
) {
  version <- tryCatch(
    as.character(utils::packageVersion("CerebroNexus")),
    error = function(e) NA_character_
  )
  page <- bapp_page(name, version)
  function(req) {
    if (!bapp_access_allowed(req$QUERY_STRING, access_key)) {
      return(bapp_access_denied_response())
    }
    if (isTRUE(busy())) {
      return(bapp_demo_busy_response())
    }
    page
  }
}

# A session without the key gets no session (the page address of a connection
# is in `clientData`).
bapp_session_allowed <- function(session, access_key) {
  bapp_access_allowed(shiny::isolate(session$clientData$url_search), access_key)
}

bapp_server <- function(access_key, ws) {
  function(input, output, session) {
    if (!bapp_session_allowed(session, access_key)) {
      session$close()
      return(invisible(NULL))
    }
    bapp_sync_session(ws, input, session)
    invisible(NULL)
  }
}

#' The Builder app
#'
#' @param access_key The key of this run (`bapp_access_key()`).
#' @param scratch The folder of this run, removed when the app stops.
#' @param ws The workspace (`bapp_workspace()`); an empty one by default.
#' @noRd
bapp_app_object <- function(
  access_key,
  scratch = NULL,
  host = "127.0.0.1",
  port = NULL,
  ws = bapp_workspace(scratch = scratch)
) {
  if (!bapp_valid_access_key(access_key)) {
    stop("the Builder needs an access key", call. = FALSE)
  }
  # the work space is made before the app listens, not when the first page
  # connects
  force(ws)
  web <- bapp_web_dir()
  shiny::shinyApp(
    ui = bapp_ui(access_key),
    server = bapp_server(access_key, ws),
    onStart = function() {
      shiny::addResourcePath("cnx-web", web)
      # the staged data sets the preview draws, under a prefix of this run's own
      if (!is.null(ws$scratch)) {
        dir.create(
          bapp_preview_root(ws),
          recursive = TRUE,
          showWarnings = FALSE
        )
        shiny::addResourcePath(ws$preview_prefix, bapp_preview_root(ws))
      }
      # one timer for the workspace: the queue is looked at while the Builder
      # runs, whether a page is open or not
      bapp_ws_start_ticker(ws)
      shiny::onStop(function() {
        shiny::removeResourcePath("cnx-web")
        if (!is.null(ws$scratch)) {
          shiny::removeResourcePath(ws$preview_prefix)
        }
        bapp_ws_close(ws)
        bapp_scratch_remove(scratch)
      })
    },
    options = list(host = host, port = port)
  )
}

# The address of the page, with the key.
bapp_address <- function(url, access_key) {
  paste0(sub("/*$", "/", url), "?", BAPP_ACCESS_PARAM, "=", access_key)
}

#' Start the Builder (for development)
#'
#' @param recipe `NULL` to start from nothing, or a recipe (a list or the path
#'   of a recipe file).
#' @param host Where to listen. Anything but this machine's own address gives
#'   a warning: other machines could then reach the Builder.
#' @param port A free one by default.
#' @param launch.browser Open the page, with the key, in the browser. The
#'   address is printed either way.
#' @param examples_only Run as a public demonstration (`bapp_demo.R`): the
#'   bundled examples only, a folder of their own for each visitor, and limits
#'   on how many visitors there are at a time and how long one may be idle.
#'   `recipe` is not used then. Public demonstrations are meant to be reached
#'   from other machines, so there is no warning for `host`; put it behind a
#'   proxy that limits the size of a request.
#' @noRd
bapp_launch <- function(
  recipe = NULL,
  host = "127.0.0.1",
  port = NULL,
  launch.browser = interactive(),
  scratch_root = bapp_scratch_root(),
  examples_only = FALSE
) {
  if (!isTRUE(examples_only) && !bapp_host_is_loopback(host)) {
    warning(
      "The Builder is listening on '",
      host,
      "', so other machines may reach it. Its access key travels ",
      "unencrypted, and whoever has it can read files and run the code ",
      "inside `.rds` files; use host = \"127.0.0.1\" unless this network ",
      "is trusted.",
      call. = FALSE,
      immediate. = TRUE
    )
  }
  port <- port %||% httpuv::randomPort()
  access_key <- bapp_access_key()
  # the limits are read once, and a wrong value stops the start (D11)
  limits <- if (isTRUE(examples_only)) bapp_demo_limits()
  scratch <- bapp_scratch_create(scratch_root)
  on.exit(bapp_scratch_remove(scratch), add = TRUE)
  app <- if (isTRUE(examples_only)) {
    # nothing is uploaded to a demonstration; Shiny refuses a file of more than
    # a byte in its own inputs as well
    old <- options(shiny.maxRequestSize = 1)
    on.exit(options(old), add = TRUE)
    bapp_demo_app_object(access_key, scratch, host, port, limits)
  } else {
    bapp_app_object(
      access_key,
      scratch,
      host,
      port,
      bapp_workspace(recipe, scratch)
    )
  }
  shiny::runApp(
    app,
    host = host,
    port = port,
    launch.browser = function(url) {
      address <- bapp_address(url, access_key)
      message("Open the Builder at ", address)
      if (isTRUE(launch.browser)) {
        utils::browseURL(address)
      }
      invisible(address)
    }
  )
}
